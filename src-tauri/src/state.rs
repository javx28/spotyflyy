//! Gestor central del estado de Surco en el backend Rust, selección temática y sincronización con el frontend.

use crate::audio::AudioEngine;
use crate::library::{
    create_demo_library, decode_cover_bytes, group_albums, import_paths, CoverStore,
};
use crate::model::{
    AppearanceConfig, BootstrapPayload, CoverPayload, ImportResult, PersistedState,
    PlaybackSnapshot, Playlist, RepeatMode, ShuffleMode, Track, TrackCoverUpdate, VinylConfig,
    VisualPreset,
};
use crate::presets::builtin_presets;
use rand::Rng;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

/// Núcleo mutable de biblioteca, cola y configuración protegido por `Mutex`.
pub struct AppCore {
    pub state: PersistedState,
    pub covers: CoverStore,
    pub current_track_id: Option<u64>,
    pub queue: Vec<u64>,
    pub shuffle_mode: ShuffleMode,
    pub recent_history: Vec<u64>,
    pub repeat: RepeatMode,
    pub muted: bool,
    pub demo_mode: bool,
    pub saved_full_size: Option<(f64, f64)>,
}

/// Estado compartido gestionado por Tauri.
pub struct AppState {
    pub core: Arc<Mutex<AppCore>>,
    pub audio: Arc<AudioEngine>,
}

impl AppState {
    /// Inicializa la biblioteca local (o demo limpia si `SURCO_DEMO_MODE=1`) y el motor de audio.
    pub fn new() -> Self {
        let demo_mode = std::env::var("SURCO_DEMO_MODE").ok().as_deref() == Some("1");
        let mut state = if demo_mode {
            PersistedState::default()
        } else {
            PersistedState::load().unwrap_or_default()
        };

        if state.tracks.is_empty() && state.show_demos {
            let (demo_tracks, demo_playlists) = create_demo_library();
            state.tracks = demo_tracks;
            if state.playlists.is_empty() {
                state.playlists = demo_playlists;
            }
            state.next_id = state.next_id.max(100);
        } else if !state.tracks.is_empty()
            && state.tracks.iter().all(|t| t.is_demo())
            && state
                .tracks
                .first()
                .is_some_and(|t| t.sample_rate_hz.is_none() || t.cover_key == "demo::sesiones")
        {
            // Migra demos antiguas en state.json para añadir portadas individuales, specs Hi-Res y letras LRC.
            let fav_ids: Vec<u64> = state
                .tracks
                .iter()
                .filter(|t| t.favorite)
                .map(|t| t.id)
                .collect();
            let (mut demo_tracks, _) = create_demo_library();
            for t in &mut demo_tracks {
                if fav_ids.contains(&t.id) {
                    t.favorite = true;
                }
            }
            state.tracks = demo_tracks;
        }

        let mut covers = CoverStore::new();
        // Prioridad absoluta a carátulas personalizadas elegidas por el usuario.
        covers.warm_custom_covers(&state.custom_covers);
        covers.warm_from_disk(&state.tracks);
        let _ = covers.collect_all(&state.tracks, &state.playlists);

        let audio = Arc::new(AudioEngine::new(demo_mode));
        audio.set_volume(state.volume);

        let queue: Vec<u64> = state.tracks.iter().map(|t| t.id).collect();
        let first_id = queue.first().copied();

        let core = Arc::new(Mutex::new(AppCore {
            state,
            covers,
            current_track_id: first_id,
            queue,
            shuffle_mode: ShuffleMode::Off,
            recent_history: first_id.into_iter().collect(),
            repeat: RepeatMode::All,
            muted: false,
            demo_mode,
            saved_full_size: None,
        }));

        Self { core, audio }
    }

    /// Genera la instantánea actual de reproducción combinando núcleo y reloj atómico del audio.
    pub fn snapshot(&self, core: &AppCore) -> PlaybackSnapshot {
        let current_track = core
            .current_track_id
            .and_then(|id| core.state.tracks.iter().find(|t| t.id == id));
        let current_dur = current_track.map(|t| t.duration_secs).unwrap_or(0.0);
        let active_theme = current_track.and_then(|t| {
            if !t.genre.trim().is_empty() {
                Some(t.genre.clone())
            } else if !t.mood.trim().is_empty() {
                Some(t.mood.clone())
            } else {
                None
            }
        });

        let engine_dur = self.audio.duration_secs();
        let duration_secs = if engine_dur > 0.0 {
            engine_dur
        } else {
            current_dur
        };

        PlaybackSnapshot {
            current_track_id: core.current_track_id,
            is_playing: self.audio.is_playing(),
            position_secs: self.audio.position_secs().min(duration_secs.max(0.0)),
            duration_secs,
            volume: core.state.volume,
            muted: core.muted,
            shuffle: core.shuffle_mode != ShuffleMode::Off,
            shuffle_mode: core.shuffle_mode,
            active_theme,
            repeat: core.repeat,
            queue: core.queue.clone(),
            has_error: self.audio.has_error(),
        }
    }

    /// Devuelve toda la información necesaria para hidratar el frontend al abrir la app.
    pub fn bootstrap(&self) -> BootstrapPayload {
        let mut core = self.core.lock().expect("Mutex corrupto en bootstrap");
        let tracks = core.state.tracks.clone();
        let playlists = core.state.playlists.clone();
        let covers = core.covers.collect_all(&tracks, &playlists);
        let albums = group_albums(&tracks);
        let playback = self.snapshot(&core);

        BootstrapPayload {
            tracks,
            playlists,
            albums,
            covers,
            vinyl: core.state.vinyl.clone(),
            appearance: core.state.appearance.clone(),
            builtin_presets: builtin_presets(),
            custom_presets: core.state.custom_presets.clone(),
            playback,
            show_demos: core.state.show_demos,
        }
    }

    /// Inicia la reproducción de una pista específica y opcionalmente reemplaza la cola activa.
    pub fn play_track(&self, track_id: u64, queue_override: Option<Vec<u64>>) -> PlaybackSnapshot {
        let mut core = self.core.lock().expect("Mutex corrupto en play_track");
        if let Some(q) = queue_override {
            if !q.is_empty() {
                core.queue = q;
            }
        }
        if !core.queue.contains(&track_id) {
            core.queue = core.state.tracks.iter().map(|t| t.id).collect();
        }
        play_id_locked(&mut core, &self.audio, track_id);
        self.snapshot(&core)
    }

    /// Alterna entre reproducción y pausa (o arranca la primera pista si aún no había cola activa).
    pub fn toggle_play_pause(&self) -> PlaybackSnapshot {
        let mut core = self.core.lock().expect("Mutex corrupto en toggle_play_pause");
        if self.audio.is_playing() {
            self.audio.pause();
        } else if self.audio.duration_secs() > 0.0 && core.current_track_id.is_some() {
            self.audio.resume();
        } else if let Some(id) = core
            .current_track_id
            .or_else(|| core.state.tracks.first().map(|t| t.id))
        {
            if !core.queue.contains(&id) {
                core.queue = core.state.tracks.iter().map(|t| t.id).collect();
            }
            play_id_locked(&mut core, &self.audio, id);
        }
        self.snapshot(&core)
    }

    /// Avanza a la siguiente pista respetando RepeatMode y ShuffleMode.
    pub fn play_next(&self) -> PlaybackSnapshot {
        let mut core = self.core.lock().expect("Mutex corrupto en play_next");
        advance_queue(&mut core, &self.audio, false);
        self.snapshot(&core)
    }

    /// Retrocede al inicio de la pista (>3.5s) o a la pista anterior de la cola.
    pub fn play_prev(&self) -> PlaybackSnapshot {
        let mut core = self.core.lock().expect("Mutex corrupto en play_prev");
        if self.audio.position_secs() > 3.5 {
            self.audio.seek(0.0);
            return self.snapshot(&core);
        }
        if core.queue.is_empty() {
            core.queue = core.state.tracks.iter().map(|t| t.id).collect();
        }
        if !core.queue.is_empty() {
            let pos = core
                .current_track_id
                .and_then(|id| core.queue.iter().position(|&q| q == id))
                .unwrap_or(0);
            let prev_idx = if pos > 0 { pos - 1 } else { core.queue.len() - 1 };
            let prev_id = core.queue[prev_idx];
            play_id_locked(&mut core, &self.audio, prev_id);
        }
        self.snapshot(&core)
    }

    /// Importa una lista de rutas de archivos o carpetas locales (audio o video) a la biblioteca.
    pub fn import_paths(&self, paths: &[PathBuf]) -> ImportResult {
        let mut core = self.core.lock().expect("Mutex corrupto en import_paths");
        if paths.is_empty() {
            let tracks = core.state.tracks.clone();
            let playlists = core.state.playlists.clone();
            let covers = core.covers.collect_all(&tracks, &playlists);
            return ImportResult {
                added_count: 0,
                message: "No se seleccionaron archivos.".to_string(),
                albums: group_albums(&tracks),
                tracks,
                playlists,
                covers,
                playback: self.snapshot(&core),
            };
        }

        let imported = import_paths(paths, &mut core.state.next_id);
        if imported.is_empty() {
            let tracks = core.state.tracks.clone();
            let playlists = core.state.playlists.clone();
            let covers = core.covers.collect_all(&tracks, &playlists);
            return ImportResult {
                added_count: 0,
                message: "No se encontraron archivos de audio o video soportados.".to_string(),
                albums: group_albums(&tracks),
                tracks,
                playlists,
                covers,
                playback: self.snapshot(&core),
            };
        }

        let only_demos_before =
            !core.state.tracks.is_empty() && core.state.tracks.iter().all(|t| t.is_demo());
        if only_demos_before {
            core.state.tracks.clear();
            core.state.playlists.clear();
            core.state.show_demos = false;
            core.current_track_id = None;
            self.audio.stop();
        }

        let mut added_count = 0usize;
        let mut first_new_id = None;
        for item in imported {
            if let Some(img) = item.cover_image {
                if !core.state.custom_covers.contains_key(&item.track.cover_key) {
                    core.covers.insert_image(item.track.cover_key.clone(), img);
                }
            }
            let already_exists = item.track.path.as_ref().is_some_and(|p| {
                core.state
                    .tracks
                    .iter()
                    .any(|existing| existing.path.as_ref() == Some(p))
            });
            if !already_exists {
                if first_new_id.is_none() {
                    first_new_id = Some(item.track.id);
                }
                core.state.tracks.push(item.track);
                added_count += 1;
            }
        }

        core.queue = core.state.tracks.iter().map(|t| t.id).collect();
        if core.current_track_id.is_none() {
            core.current_track_id = first_new_id.or_else(|| core.queue.first().copied());
        }

        if added_count > 0 && !core.demo_mode {
            core.state.save();
        }

        let tracks = core.state.tracks.clone();
        let playlists = core.state.playlists.clone();
        let covers = core.covers.collect_all(&tracks, &playlists);
        let albums = group_albums(&tracks);
        let message = if added_count > 0 {
            format!(
                "Importadas {added_count} {} a tu biblioteca local",
                if added_count == 1 {
                    "pista"
                } else {
                    "pistas"
                }
            )
        } else {
            "Esos archivos ya estaban en tu biblioteca.".to_string()
        };

        ImportResult {
            added_count,
            message,
            tracks,
            playlists,
            albums,
            covers,
            playback: self.snapshot(&core),
        }
    }

    /// Asigna una imagen personalizada como portada de un álbum o playlist.
    pub fn set_custom_cover(
        &self,
        cover_key: String,
        image_path: PathBuf,
    ) -> Result<HashMap<String, CoverPayload>, String> {
        let bytes = std::fs::read(&image_path)
            .map_err(|e| format!("No se pudo leer la imagen seleccionada: {e}"))?;
        let img = decode_cover_bytes(&bytes)
            .ok_or_else(|| "El archivo no es una imagen válida (PNG/JPG/WEBP/BMP).".to_string())?;

        let mut core = self.core.lock().expect("Mutex corrupto en set_custom_cover");
        core.covers.insert_image(cover_key.clone(), img);
        core.state.custom_covers.insert(cover_key, image_path);
        self.save_if_persistent(&core);
        let tracks = core.state.tracks.clone();
        let playlists = core.state.playlists.clone();
        Ok(core.covers.collect_all(&tracks, &playlists))
    }

    /// Asigna una imagen personalizada como portada individual de una canción sin alterar otras pistas.
    pub fn set_track_custom_cover(
        &self,
        track_id: u64,
        image_path: PathBuf,
    ) -> Result<TrackCoverUpdate, String> {
        let bytes = std::fs::read(&image_path)
            .map_err(|e| format!("No se pudo leer la imagen seleccionada: {e}"))?;
        let img = decode_cover_bytes(&bytes)
            .ok_or_else(|| "El archivo no es una imagen válida (PNG/JPG/WEBP/BMP).".to_string())?;

        let mut core = self
            .core
            .lock()
            .expect("Mutex corrupto en set_track_custom_cover");
        let cover_key = format!("track::{track_id}");
        let updated_track = {
            let track = core
                .state
                .tracks
                .iter_mut()
                .find(|t| t.id == track_id)
                .ok_or_else(|| "No se encontró la canción solicitada.".to_string())?;
            track.cover_key = cover_key.clone();
            track.clone()
        };

        core.covers.insert_image(cover_key.clone(), img);
        core.state.custom_covers.insert(cover_key, image_path);
        self.save_if_persistent(&core);
        let tracks = core.state.tracks.clone();
        let playlists = core.state.playlists.clone();
        let covers = core.covers.collect_all(&tracks, &playlists);
        Ok(TrackCoverUpdate {
            track: updated_track,
            covers,
        })
    }

    /// Elimina una portada personalizada y restaura la carátula original/procedural.
    pub fn reset_custom_cover(&self, cover_key: &str) -> HashMap<String, CoverPayload> {
        let mut core = self
            .core
            .lock()
            .expect("Mutex corrupto en reset_custom_cover");
        core.state.custom_covers.remove(cover_key);
        core.covers.remove(cover_key);
        let tracks_snapshot = core.state.tracks.clone();
        core.covers.warm_from_disk(&tracks_snapshot);
        self.save_if_persistent(&core);
        let playlists = core.state.playlists.clone();
        core.covers.collect_all(&tracks_snapshot, &playlists)
    }

    pub fn save_if_persistent(&self, core: &AppCore) {
        if !core.demo_mode {
            core.state.save();
        }
    }
}

/// Reproduce una pista por su ID dentro de un bloqueo ya adquirido de `AppCore`.
fn play_id_locked(core: &mut AppCore, audio: &AudioEngine, track_id: u64) {
    if let Some(track) = core.state.tracks.iter().find(|t| t.id == track_id).cloned() {
        core.current_track_id = Some(track.id);
        core.recent_history.retain(|&id| id != track.id);
        core.recent_history.push(track.id);
        if core.recent_history.len() > 16 {
            core.recent_history.remove(0);
        }
        audio.play_track(&track);
        audio.set_volume(core.state.volume);
        audio.set_muted(core.muted);
    }
}

/// Elige la siguiente pista en modo Aleatorio Temático priorizando afinidad de género, mood, artista y playlist.
pub fn pick_thematic_next(
    tracks: &[Track],
    playlists: &[Playlist],
    queue: &[u64],
    current_id: Option<u64>,
    recent: &[u64],
) -> Option<u64> {
    if queue.is_empty() {
        return None;
    }
    if queue.len() == 1 {
        return Some(queue[0]);
    }

    let current = current_id.and_then(|id| tracks.iter().find(|t| t.id == id));
    let Some(curr) = current else {
        let mut rng = rand::thread_rng();
        return Some(queue[rng.gen_range(0..queue.len())]);
    };

    let curr_genre = curr.genre.trim().to_ascii_lowercase();
    let curr_mood = curr.mood.trim().to_ascii_lowercase();
    let curr_artist = curr.artist.trim().to_ascii_lowercase();
    let recent_window = recent.len().min(queue.len().saturating_sub(1).min(4));
    let recent_tail = &recent[recent.len() - recent_window..];

    let mut scored: Vec<(u64, i32)> = Vec::new();
    for &id in queue {
        if Some(id) == current_id {
            continue;
        }
        let Some(cand) = tracks.iter().find(|t| t.id == id) else {
            continue;
        };

        let mut score: i32 = 0;
        let cand_genre = cand.genre.trim().to_ascii_lowercase();
        let cand_mood = cand.mood.trim().to_ascii_lowercase();
        let cand_artist = cand.artist.trim().to_ascii_lowercase();

        if !curr_genre.is_empty() && curr_genre != "local" && cand_genre == curr_genre {
            score += 6;
        }
        if !curr_mood.is_empty() && cand_mood == curr_mood {
            score += 4;
        }
        if !curr_artist.is_empty() && cand_artist == curr_artist {
            score += 2;
        }
        if playlists
            .iter()
            .any(|pl| pl.track_ids.contains(&curr.id) && pl.track_ids.contains(&cand.id))
        {
            score += 2;
        }
        if let (Some(y1), Some(y2)) = (curr.year, cand.year) {
            if y1.abs_diff(y2) <= 4 {
                score += 1;
            }
        }
        if recent_tail.contains(&id) {
            score -= 5;
        }

        scored.push((id, score));
    }

    if scored.is_empty() {
        return current_id;
    }

    let max_score = scored.iter().map(|(_, s)| *s).max().unwrap_or(0);
    // Seleccionamos al azar dentro del grupo temáticamente más afín (o todos si empate en 0).
    let pool: Vec<u64> = scored
        .iter()
        .filter(|(_, s)| *s >= max_score - 1)
        .map(|(id, _)| *id)
        .collect();
    let mut rng = rand::thread_rng();
    let chosen = pool
        .get(rng.gen_range(0..pool.len()))
        .copied()
        .unwrap_or(scored[0].0);
    Some(chosen)
}

/// Avanza la cola de reproducción respetando `RepeatMode` y `ShuffleMode`.
fn advance_queue(core: &mut AppCore, audio: &AudioEngine, _auto_finish: bool) {
    if core.queue.is_empty() {
        core.queue = core.state.tracks.iter().map(|t| t.id).collect();
    }
    if core.queue.is_empty() {
        return;
    }

    if core.repeat == RepeatMode::One {
        if let Some(id) = core.current_track_id {
            play_id_locked(core, audio, id);
            return;
        }
    }

    match core.shuffle_mode {
        ShuffleMode::Random if core.queue.len() > 1 => {
            let mut rng = rand::thread_rng();
            let mut candidate = core.queue[rng.gen_range(0..core.queue.len())];
            if Some(candidate) == core.current_track_id {
                candidate =
                    core.queue[(rng.gen_range(0..core.queue.len()) + 1) % core.queue.len()];
            }
            play_id_locked(core, audio, candidate);
            return;
        }
        ShuffleMode::Thematic if core.queue.len() > 1 => {
            if let Some(candidate) = pick_thematic_next(
                &core.state.tracks,
                &core.state.playlists,
                &core.queue,
                core.current_track_id,
                &core.recent_history,
            ) {
                play_id_locked(core, audio, candidate);
                return;
            }
        }
        _ => {}
    }

    let pos = core
        .current_track_id
        .and_then(|id| core.queue.iter().position(|&q| q == id))
        .unwrap_or(0);
    if pos + 1 < core.queue.len() {
        let next_id = core.queue[pos + 1];
        play_id_locked(core, audio, next_id);
    } else if core.repeat == RepeatMode::All {
        let first = core.queue[0];
        play_id_locked(core, audio, first);
    } else {
        audio.stop();
    }
}

/// Inicia un hilo en segundo plano que detecta fin de pista y emite actualizaciones al frontend.
pub fn spawn_playback_ticker(
    app_handle: AppHandle,
    core: Arc<Mutex<AppCore>>,
    audio: Arc<AudioEngine>,
) {
    thread::Builder::new()
        .name("surco-ticker".to_string())
        .spawn(move || {
            let mut was_playing = false;
            let mut last_track: Option<u64> = None;

            loop {
                thread::sleep(Duration::from_millis(140));
                let finished = audio.take_finished();
                let snapshot = {
                    let mut guard = match core.lock() {
                        Ok(g) => g,
                        Err(_) => continue,
                    };
                    if finished {
                        advance_queue(&mut guard, &audio, true);
                    }
                    let current_track = guard
                        .current_track_id
                        .and_then(|id| guard.state.tracks.iter().find(|t| t.id == id));
                    let current_dur = current_track.map(|t| t.duration_secs).unwrap_or(0.0);
                    let active_theme = current_track.and_then(|t| {
                        if !t.genre.trim().is_empty() {
                            Some(t.genre.clone())
                        } else if !t.mood.trim().is_empty() {
                            Some(t.mood.clone())
                        } else {
                            None
                        }
                    });
                    let engine_dur = audio.duration_secs();
                    let duration_secs = if engine_dur > 0.0 {
                        engine_dur
                    } else {
                        current_dur
                    };
                    PlaybackSnapshot {
                        current_track_id: guard.current_track_id,
                        is_playing: audio.is_playing(),
                        position_secs: audio.position_secs().min(duration_secs.max(0.0)),
                        duration_secs,
                        volume: guard.state.volume,
                        muted: guard.muted,
                        shuffle: guard.shuffle_mode != ShuffleMode::Off,
                        shuffle_mode: guard.shuffle_mode,
                        active_theme,
                        repeat: guard.repeat,
                        queue: guard.queue.clone(),
                        has_error: audio.has_error(),
                    }
                };

                if snapshot.is_playing
                    || was_playing != snapshot.is_playing
                    || last_track != snapshot.current_track_id
                    || finished
                {
                    was_playing = snapshot.is_playing;
                    last_track = snapshot.current_track_id;
                    let _ = app_handle.emit("surco://playback-tick", &snapshot);
                }
            }
        })
        .expect("No se pudo iniciar el hilo de eventos de reproducción");
}

impl AppCore {
    /// Alterna el estado de favorito de una pista existente.
    pub fn toggle_favorite(&mut self, track_id: u64) -> Option<Track> {
        let track = self.state.tracks.iter_mut().find(|t| t.id == track_id)?;
        track.favorite = !track.favorite;
        Some(track.clone())
    }

    /// Crea una playlist nueva con el nombre proporcionado.
    pub fn create_playlist(&mut self, name: &str) -> Option<Playlist> {
        let trimmed = name.trim();
        if trimmed.is_empty() {
            return None;
        }
        let id = self.state.next_id;
        self.state.next_id += 1;
        let playlist = Playlist {
            id,
            name: trimmed.to_string(),
            track_ids: Vec::new(),
        };
        self.state.playlists.push(playlist.clone());
        Some(playlist)
    }

    /// Crea una playlist con las canciones ya importadas de esas rutas, en el mismo orden.
    pub fn create_playlist_from_paths(&mut self, name: &str, paths: &[PathBuf]) -> Option<Playlist> {
        let tracks = &self.state.tracks;
        let track_ids: Vec<u64> = paths
            .iter()
            .filter_map(|p| tracks.iter().find(|t| t.path.as_ref() == Some(p)))
            .map(|t| t.id)
            .collect();
        if track_ids.is_empty() {
            return None;
        }
        self.create_playlist(name)?;
        let playlist = self.state.playlists.last_mut()?;
        playlist.track_ids = track_ids;
        Some(playlist.clone())
    }

    /// Guarda o actualiza un preset visual personalizado por nombre.
    pub fn save_custom_preset(
        &mut self,
        name: &str,
        appearance: AppearanceConfig,
    ) -> Option<Vec<VisualPreset>> {
        let trimmed = name.trim();
        if trimmed.is_empty() {
            return None;
        }
        self.state.custom_presets.retain(|p| p.name != trimmed);
        self.state.custom_presets.push(VisualPreset {
            name: trimmed.to_string(),
            builtin: false,
            appearance,
        });
        Some(self.state.custom_presets.clone())
    }
}

/// Helper rápido para guardar el estado si no estamos en modo demo efímero.
pub fn persist(app: &AppState, core: &AppCore) {
    app.save_if_persistent(core);
}

/// Devuelve `VinylConfig::default()` para el comando de restauración del vinilo.
pub fn default_vinyl() -> VinylConfig {
    VinylConfig::default()
}
