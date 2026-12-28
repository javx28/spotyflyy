//! Gestor central del estado de Surco en el backend Rust, selección temática y sincronización con el frontend.

use crate::audio::AudioEngine;
use crate::library::{
    cover_from_bytes, create_demo_library, find_media, group_albums, read_media, CoverStore,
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
    /// Hay cambios sin guardar: los escribe el hilo del reloj, para no hacerlo en cada paso de un arrastre.
    pub unsaved: bool,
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

        // Quien nunca cambió los colores de fábrica antiguos, más vivos, recibe los nuevos.
        let colors = &mut state.vinyl;
        if (colors.disc_color, colors.secondary_color, colors.label_color)
            == ([214, 69, 80], [245, 200, 92], [226, 152, 72])
        {
            let new = VinylConfig::default();
            colors.disc_color = new.disc_color;
            colors.secondary_color = new.secondary_color;
            colors.label_color = new.label_color;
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
            unsaved: false,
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
        } else if self.audio.duration_secs() > 0.0
            && !self.audio.has_error()
            && core.current_track_id.is_some()
        {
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
        if core.shuffle_mode != ShuffleMode::Off && core.recent_history.len() > 1 {
            // En aleatorio, la anterior es la que sonó antes, no la de arriba en la lista.
            core.recent_history.pop();
            let prev_id = core.recent_history[core.recent_history.len() - 1];
            play_id_locked(&mut core, &self.audio, prev_id);
        } else if !core.queue.is_empty() {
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
        let lock = || self.core.lock().expect("Mutex corrupto en import_paths");

        // Los archivos se leen sin bloquear: la música y los botones siguen respondiendo.
        let mut files = find_media(paths);
        let found = files.len();
        let mut next_id = {
            let mut core = lock();
            files.retain(|f| {
                let known = |t: &Track| t.path.as_ref() == Some(f) || t.video_path.as_ref() == Some(f);
                !core.state.tracks.iter().any(known)
            });
            let first = core.state.next_id;
            core.state.next_id += files.len() as u64;
            first
        };
        let imported = read_media(files, &mut next_id);

        let mut core = lock();
        let added_count = imported.len();
        let mut covers = HashMap::new();
        if added_count > 0 {
            if !core.state.tracks.is_empty() && core.state.tracks.iter().all(|t| t.is_demo()) {
                core.state.tracks.clear();
                core.state.playlists.clear();
                core.state.show_demos = false;
                core.current_track_id = None;
                core.queue.clear();
                self.audio.stop();
            }

            // La cola solo crece si era la biblioteca entera: importar no cambia la lista que suena.
            let whole_library = core.queue.len() == core.state.tracks.len();
            for item in imported {
                let key = item.track.cover_key.clone();
                if let Some(cover) = item.cover {
                    if !core.state.custom_covers.contains_key(&key) {
                        core.covers.insert(key.clone(), cover);
                    }
                }
                covers.insert(key.clone(), core.covers.ensure_cover(&key));
                if whole_library {
                    core.queue.push(item.track.id);
                }
                core.state.tracks.push(item.track);
            }
            if core.current_track_id.is_none() {
                core.current_track_id = core.queue.first().copied();
            }
            core.unsaved = true;
        }

        let message = match added_count {
            0 if found > 0 => "Esos archivos ya estaban en tu biblioteca".to_string(),
            0 => "No encontré música ni videos ahí".to_string(),
            1 => "1 canción añadida a tu biblioteca".to_string(),
            n => format!("{n} canciones añadidas a tu biblioteca"),
        };
        ImportResult {
            added_count,
            message,
            tracks: core.state.tracks.clone(),
            playlists: core.state.playlists.clone(),
            albums: group_albums(&core.state.tracks),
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
        let cover = cover_from_bytes(&bytes)
            .ok_or_else(|| "El archivo no es una imagen válida (PNG/JPG/WEBP/BMP).".to_string())?;

        let mut core = self.core.lock().expect("Mutex corrupto en set_custom_cover");
        core.covers.insert(cover_key.clone(), cover.clone());
        core.state.custom_covers.insert(cover_key.clone(), image_path);
        core.unsaved = true;
        Ok(HashMap::from([(cover_key, cover)]))
    }

    /// Asigna una imagen personalizada como portada individual de una canción sin alterar otras pistas.
    pub fn set_track_custom_cover(
        &self,
        track_id: u64,
        image_path: PathBuf,
    ) -> Result<TrackCoverUpdate, String> {
        let bytes = std::fs::read(&image_path)
            .map_err(|e| format!("No se pudo leer la imagen seleccionada: {e}"))?;
        let cover = cover_from_bytes(&bytes)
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

        core.covers.insert(cover_key.clone(), cover.clone());
        core.state.custom_covers.insert(cover_key.clone(), image_path);
        core.unsaved = true;
        Ok(TrackCoverUpdate {
            track: updated_track,
            covers: HashMap::from([(cover_key, cover)]),
        })
    }

    /// Elimina una portada personalizada y devuelve la original. Una playlist se queda sin portada
    /// propia (`None`) y vuelve a mostrar la de su primera canción.
    pub fn reset_custom_cover(&self, cover_key: &str) -> Option<CoverPayload> {
        let mut core = self
            .core
            .lock()
            .expect("Mutex corrupto en reset_custom_cover");
        core.state.custom_covers.remove(cover_key);
        core.covers.remove(cover_key);
        let tracks_snapshot = core.state.tracks.clone();
        core.covers.warm_from_disk(&tracks_snapshot);
        core.unsaved = true;
        (!cover_key.starts_with("playlist::")).then(|| core.covers.ensure_cover(cover_key))
    }

    /// Escribe lo pendiente al cerrar la app.
    pub fn save_now(&self) {
        save_pending(&self.core);
    }
}

/// Guarda en disco si hubo cambios, sin retener el bloqueo mientras escribe.
fn save_pending(core: &Mutex<AppCore>) {
    let pending = {
        let Ok(mut core) = core.lock() else { return };
        let pending = std::mem::take(&mut core.unsaved) && !core.demo_mode;
        pending.then(|| core.state.clone())
    };
    if let Some(state) = pending {
        state.save();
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
/// «Repetir una» solo cuenta cuando la canción termina sola: el botón Siguiente sí avanza.
fn advance_queue(core: &mut AppCore, audio: &AudioEngine, auto_finish: bool) {
    if core.queue.is_empty() {
        core.queue = core.state.tracks.iter().map(|t| t.id).collect();
    }
    if core.queue.is_empty() {
        return;
    }

    if auto_finish && core.repeat == RepeatMode::One {
        if let Some(id) = core.current_track_id {
            play_id_locked(core, audio, id);
            return;
        }
    }

    match core.shuffle_mode {
        ShuffleMode::Random if core.queue.len() > 1 => {
            let current = core.current_track_id;
            let others: Vec<u64> = core.queue.iter().copied().filter(|&id| Some(id) != current).collect();
            if !others.is_empty() {
                let pick = others[rand::thread_rng().gen_range(0..others.len())];
                play_id_locked(core, audio, pick);
            }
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
    } else if core.repeat != RepeatMode::Off {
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
                save_pending(&core);
                let finished = audio.take_finished();
                let failed = audio.take_failed();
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
                    || failed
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

/// Devuelve `VinylConfig::default()` para el comando de restauración del vinilo.
pub fn default_vinyl() -> VinylConfig {
    VinylConfig::default()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn core(repeat: RepeatMode, shuffle_mode: ShuffleMode) -> AppCore {
        let (tracks, _) = create_demo_library();
        let queue: Vec<u64> = tracks.iter().map(|t| t.id).take(3).collect();
        AppCore {
            state: PersistedState { tracks, ..Default::default() },
            covers: CoverStore::new(),
            current_track_id: Some(queue[0]),
            queue,
            shuffle_mode,
            recent_history: vec![],
            repeat,
            muted: false,
            demo_mode: true,
            saved_full_size: None,
            unsaved: false,
        }
    }

    #[test]
    fn repetir_una_no_atasca_el_boton_siguiente() {
        let audio = AudioEngine::new(true);
        let mut core = core(RepeatMode::One, ShuffleMode::Off);
        advance_queue(&mut core, &audio, true);
        assert_eq!(core.current_track_id, Some(core.queue[0]));
        advance_queue(&mut core, &audio, false);
        assert_eq!(core.current_track_id, Some(core.queue[1]));
    }

    #[test]
    fn el_aleatorio_nunca_repite_la_que_suena() {
        let audio = AudioEngine::new(true);
        let mut core = core(RepeatMode::All, ShuffleMode::Random);
        for _ in 0..40 {
            let before = core.current_track_id;
            advance_queue(&mut core, &audio, true);
            assert_ne!(core.current_track_id, before);
        }
    }

    #[test]
    fn importar_no_cambia_la_lista_que_suena() {
        let dir = std::env::temp_dir().join(format!("surco-importar-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("nueva.mp3"), b"").unwrap();
        let mut inner = core(RepeatMode::All, ShuffleMode::Off);
        inner.state.tracks[0].path = Some("/ya/estaba.mp3".into()); // así no es la biblioteca de ejemplo
        let app = AppState {
            core: Arc::new(Mutex::new(inner)),
            audio: Arc::new(AudioEngine::new(true)),
        };
        let first = app.import_paths(&[dir.clone()]);
        assert_eq!((first.added_count, first.playback.queue.len()), (1, 3));
        assert_eq!(app.import_paths(&[dir.clone()]).added_count, 0);

        app.core.lock().unwrap().queue = first.tracks.iter().map(|t| t.id).collect();
        std::fs::write(dir.join("otra.mp3"), b"").unwrap();
        let whole = app.import_paths(&[dir.clone()]);
        assert_eq!(whole.playback.queue.len(), whole.tracks.len());
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
