//! Comandos IPC expuestos al frontend React mediante Tauri v2 (`#[tauri::command]`).

use crate::library::{
    create_demo_library, group_albums, SUPPORTED_EXTENSIONS, SUPPORTED_IMAGE_EXTENSIONS,
    SUPPORTED_LYRICS_EXTENSIONS, SUPPORTED_VIDEO_EXTENSIONS,
};
use crate::model::{
    AppearanceConfig, BootstrapPayload, CoverPayload, ExportVideoResult, ImportResult,
    PlaybackSnapshot, Playlist, ShuffleMode, Track, TrackCoverUpdate, VinylConfig, VisualPreset,
};
use crate::state::{default_vinyl, persist, AppState};
use crate::video::export_track_to_mp4;
use std::collections::HashMap;
use std::path::PathBuf;
use tauri::{LogicalSize, Size, State, WebviewWindow};

/// Carga toda la biblioteca, carátulas, playlists, presets y estado de reproducción inicial.
#[tauri::command]
pub fn get_bootstrap(state: State<'_, AppState>) -> BootstrapPayload {
    state.bootstrap()
}

/// Reproduce la pista indicada y opcionalmente actualiza la cola activa.
#[tauri::command]
pub fn play_track(
    state: State<'_, AppState>,
    track_id: u64,
    queue: Option<Vec<u64>>,
) -> PlaybackSnapshot {
    state.play_track(track_id, queue)
}

/// Alterna Play / Pause sobre la pista actual.
#[tauri::command]
pub fn toggle_play_pause(state: State<'_, AppState>) -> PlaybackSnapshot {
    state.toggle_play_pause()
}

/// Salta a la siguiente pista de la cola.
#[tauri::command]
pub fn play_next(state: State<'_, AppState>) -> PlaybackSnapshot {
    state.play_next()
}

/// Retrocede a la pista anterior o al segundo 0.
#[tauri::command]
pub fn play_prev(state: State<'_, AppState>) -> PlaybackSnapshot {
    state.play_prev()
}

/// Salta a una posición específica en segundos dentro de la pista actual.
#[tauri::command]
pub fn seek_to(state: State<'_, AppState>, seconds: f64) -> PlaybackSnapshot {
    state.audio.seek(seconds);
    let core = state.core.lock().expect("Mutex corrupto en seek_to");
    state.snapshot(&core)
}

/// Ajusta el volumen general (0.0 a 1.0) y lo persiste.
#[tauri::command]
pub fn set_volume(state: State<'_, AppState>, volume: f32) -> PlaybackSnapshot {
    let clamped = volume.clamp(0.0, 1.0);
    state.audio.set_volume(clamped);
    let mut core = state.core.lock().expect("Mutex corrupto en set_volume");
    core.state.volume = clamped;
    if clamped > 0.0 && core.muted {
        core.muted = false;
        state.audio.set_muted(false);
    }
    persist(&state, &core);
    state.snapshot(&core)
}

/// Silencia o activa la salida de audio.
#[tauri::command]
pub fn set_muted(state: State<'_, AppState>, muted: bool) -> PlaybackSnapshot {
    state.audio.set_muted(muted);
    let mut core = state.core.lock().expect("Mutex corrupto en set_muted");
    core.muted = muted;
    state.snapshot(&core)
}

/// Alterna aleatorio clásico (mantenido por compatibilidad): Off <-> Random.
#[tauri::command]
pub fn toggle_shuffle(state: State<'_, AppState>) -> PlaybackSnapshot {
    let mut core = state.core.lock().expect("Mutex corrupto en toggle_shuffle");
    core.shuffle_mode = if core.shuffle_mode == ShuffleMode::Off {
        ShuffleMode::Random
    } else {
        ShuffleMode::Off
    };
    state.snapshot(&core)
}

/// Cicla entre los 3 modos aleatorios: Apagado -> Aleatorio -> Aleatorio temático.
#[tauri::command]
pub fn cycle_shuffle_mode(state: State<'_, AppState>) -> PlaybackSnapshot {
    let mut core = state
        .core
        .lock()
        .expect("Mutex corrupto en cycle_shuffle_mode");
    core.shuffle_mode = core.shuffle_mode.next();
    state.snapshot(&core)
}

/// Rota el modo de repetición: Off -> All -> One -> Off.
#[tauri::command]
pub fn cycle_repeat(state: State<'_, AppState>) -> PlaybackSnapshot {
    let mut core = state.core.lock().expect("Mutex corrupto en cycle_repeat");
    core.repeat = core.repeat.next();
    state.snapshot(&core)
}

/// Marca o desmarca una pista como favorita ("Tus me gusta").
#[tauri::command]
pub fn toggle_favorite(state: State<'_, AppState>, track_id: u64) -> Option<Track> {
    let mut core = state.core.lock().expect("Mutex corrupto en toggle_favorite");
    let updated = core.toggle_favorite(track_id);
    if updated.is_some() {
        persist(&state, &core);
    }
    updated
}

/// Crea una nueva playlist manual y devuelve la lista actualizada.
#[tauri::command]
pub fn create_playlist(state: State<'_, AppState>, name: String) -> Vec<Playlist> {
    let mut core = state.core.lock().expect("Mutex corrupto en create_playlist");
    if core.create_playlist(&name).is_some() {
        persist(&state, &core);
    }
    core.state.playlists.clone()
}

/// Renombra una playlist existente.
#[tauri::command]
pub fn rename_playlist(
    state: State<'_, AppState>,
    playlist_id: u64,
    name: String,
) -> Vec<Playlist> {
    let mut core = state.core.lock().expect("Mutex corrupto en rename_playlist");
    let trimmed = name.trim();
    if !trimmed.is_empty() {
        if let Some(pl) = core
            .state
            .playlists
            .iter_mut()
            .find(|p| p.id == playlist_id)
        {
            pl.name = trimmed.to_string();
            persist(&state, &core);
        }
    }
    core.state.playlists.clone()
}

/// Elimina una playlist por ID.
#[tauri::command]
pub fn delete_playlist(state: State<'_, AppState>, playlist_id: u64) -> Vec<Playlist> {
    let mut core = state.core.lock().expect("Mutex corrupto en delete_playlist");
    core.state.playlists.retain(|p| p.id != playlist_id);
    persist(&state, &core);
    core.state.playlists.clone()
}

/// Añade una canción a una playlist evitando duplicados.
#[tauri::command]
pub fn add_track_to_playlist(
    state: State<'_, AppState>,
    playlist_id: u64,
    track_id: u64,
) -> Vec<Playlist> {
    let mut core = state
        .core
        .lock()
        .expect("Mutex corrupto en add_track_to_playlist");
    if let Some(pl) = core
        .state
        .playlists
        .iter_mut()
        .find(|p| p.id == playlist_id)
    {
        if !pl.track_ids.contains(&track_id) {
            pl.track_ids.push(track_id);
            persist(&state, &core);
        }
    }
    core.state.playlists.clone()
}

/// Quita una canción de una playlist sin borrarla de la biblioteca local.
#[tauri::command]
pub fn remove_track_from_playlist(
    state: State<'_, AppState>,
    playlist_id: u64,
    track_id: u64,
) -> Vec<Playlist> {
    let mut core = state
        .core
        .lock()
        .expect("Mutex corrupto en remove_track_from_playlist");
    if let Some(pl) = core
        .state
        .playlists
        .iter_mut()
        .find(|p| p.id == playlist_id)
    {
        pl.track_ids.retain(|&id| id != track_id);
        persist(&state, &core);
    }
    core.state.playlists.clone()
}

/// Elimina una pista de la biblioteca local, de todas las playlists y de la cola activa.
#[tauri::command]
pub fn delete_track(state: State<'_, AppState>, track_id: u64) -> ImportResult {
    let mut core = state.core.lock().expect("Mutex corrupto en delete_track");
    core.state.tracks.retain(|t| t.id != track_id);
    for pl in &mut core.state.playlists {
        pl.track_ids.retain(|&id| id != track_id);
    }
    core.queue.retain(|&id| id != track_id);
    if core.current_track_id == Some(track_id) {
        state.audio.stop();
        core.current_track_id = core.queue.first().copied();
    }
    persist(&state, &core);

    let tracks = core.state.tracks.clone();
    let playlists = core.state.playlists.clone();
    let covers = core.covers.collect_all(&tracks, &playlists);
    let albums = group_albums(&tracks);
    ImportResult {
        added_count: 0,
        message: "Canción quitada de tu biblioteca.".to_string(),
        tracks,
        playlists,
        albums,
        covers,
        playback: state.snapshot(&core),
    }
}

/// Restaura la biblioteca de demostración local.
#[tauri::command]
pub fn restore_demo_library(state: State<'_, AppState>) -> BootstrapPayload {
    {
        let mut core = state
            .core
            .lock()
            .expect("Mutex corrupto en restore_demo_library");
        let (tracks, playlists) = create_demo_library();
        core.state.tracks = tracks;
        core.state.playlists = playlists;
        core.state.show_demos = true;
        core.queue = core.state.tracks.iter().map(|t| t.id).collect();
        core.current_track_id = core.queue.first().copied();
        state.audio.stop();
        persist(&state, &core);
    }
    state.bootstrap()
}

/// Abre un diálogo nativo para importar uno o varios archivos de audio o video locales.
#[tauri::command]
pub async fn import_files_dialog(state: State<'_, AppState>) -> Result<Option<ImportResult>, String> {
    let picked = tauri::async_runtime::spawn_blocking(|| {
        let mut all_exts = Vec::with_capacity(
            SUPPORTED_EXTENSIONS.len() + SUPPORTED_VIDEO_EXTENSIONS.len(),
        );
        all_exts.extend_from_slice(SUPPORTED_EXTENSIONS);
        all_exts.extend_from_slice(SUPPORTED_VIDEO_EXTENSIONS);

        rfd::FileDialog::new()
            .set_title("Importar música o videos locales")
            .add_filter("Audio y video local", &all_exts)
            .pick_files()
    })
    .await
    .map_err(|e| format!("Error al abrir el diálogo de archivos: {e}"))?;

    Ok(picked.map(|files| state.import_paths(&files)))
}

/// Abre un diálogo nativo para importar recursivamente una carpeta de música local.
#[tauri::command]
pub async fn import_folder_dialog(
    state: State<'_, AppState>,
) -> Result<Option<ImportResult>, String> {
    let picked = tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .set_title("Importar carpeta de música local")
            .pick_folder()
    })
    .await
    .map_err(|e| format!("Error al abrir el selector de carpeta: {e}"))?;

    Ok(picked.map(|folder| state.import_paths(&[folder])))
}

/// Importa rutas de archivos/carpetas enviadas directamente (p. ej. tras drag & drop).
#[tauri::command]
pub fn import_paths_cmd(state: State<'_, AppState>, paths: Vec<String>) -> ImportResult {
    let buf: Vec<PathBuf> = paths.into_iter().map(PathBuf::from).collect();
    state.import_paths(&buf)
}

/// Abre un selector de imagen para cambiar la portada de un álbum o playlist.
#[tauri::command]
pub async fn pick_cover_image(
    state: State<'_, AppState>,
    cover_key: String,
) -> Result<Option<HashMap<String, CoverPayload>>, String> {
    let picked = tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .set_title("Elegir imagen de portada")
            .add_filter("Imágenes", SUPPORTED_IMAGE_EXTENSIONS)
            .pick_file()
    })
    .await
    .map_err(|e| format!("No se pudo abrir el selector de imagen: {e}"))?;

    match picked {
        Some(path) => {
            let updated = state.set_custom_cover(cover_key, path)?;
            Ok(Some(updated))
        }
        None => Ok(None),
    }
}

/// Restaura la carátula original (incrustada o generada) de un álbum o playlist.
#[tauri::command]
pub fn reset_cover_image(
    state: State<'_, AppState>,
    cover_key: String,
) -> HashMap<String, CoverPayload> {
    state.reset_custom_cover(&cover_key)
}

/// Abre un selector para asociar un video local (Canvas / videoclip) a una canción.
#[tauri::command]
pub async fn pick_track_video(
    state: State<'_, AppState>,
    track_id: u64,
) -> Result<Option<Track>, String> {
    let picked = tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .set_title("Asociar video Canvas o videoclip local")
            .add_filter("Video local", SUPPORTED_VIDEO_EXTENSIONS)
            .pick_file()
    })
    .await
    .map_err(|e| format!("Error al abrir selector de video: {e}"))?;

    let Some(video_path) = picked else {
        return Ok(None);
    };

    let mut core = state
        .core
        .lock()
        .expect("Mutex corrupto en pick_track_video");
    let updated = if let Some(track) = core.state.tracks.iter_mut().find(|t| t.id == track_id) {
        track.video_path = Some(video_path);
        Some(track.clone())
    } else {
        None
    };
    if updated.is_some() {
        persist(&state, &core);
    }
    Ok(updated)
}

/// Desvincula el video asociado a una pista.
#[tauri::command]
pub fn clear_track_video(state: State<'_, AppState>, track_id: u64) -> Option<Track> {
    let mut core = state
        .core
        .lock()
        .expect("Mutex corrupto en clear_track_video");
    let updated = if let Some(track) = core.state.tracks.iter_mut().find(|t| t.id == track_id) {
        track.video_path = None;
        Some(track.clone())
    } else {
        None
    };
    if updated.is_some() {
        persist(&state, &core);
    }
    updated
}

/// Actualiza la temática/género y atmósfera de una canción para el Aleatorio Temático.
#[tauri::command]
pub fn update_track_theme(
    state: State<'_, AppState>,
    track_id: u64,
    genre: String,
    mood: String,
) -> Option<Track> {
    let mut core = state
        .core
        .lock()
        .expect("Mutex corrupto en update_track_theme");
    let updated = if let Some(track) = core.state.tracks.iter_mut().find(|t| t.id == track_id) {
        track.genre = genre.trim().to_string();
        track.mood = mood.trim().to_string();
        Some(track.clone())
    } else {
        None
    };
    if updated.is_some() {
        persist(&state, &core);
    }
    updated
}

/// Exporta una canción a MP4 con su video Canvas o generando un video animado con su vinilo girando.
#[tauri::command]
pub async fn export_track_video(
    state: State<'_, AppState>,
    track_id: u64,
    disc_png_base64: Option<String>,
    dominant_color: [u8; 3],
) -> Result<Option<ExportVideoResult>, String> {
    let track = {
        let core = state
            .core
            .lock()
            .expect("Mutex corrupto en export_track_video");
        core.state
            .tracks
            .iter()
            .find(|t| t.id == track_id)
            .cloned()
            .ok_or_else(|| "No se encontró la canción solicitada.".to_string())?
    };

    let safe_name: String = track
        .title
        .chars()
        .map(|c| if c.is_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .collect();
    let default_filename = format!("{safe_name}.mp4");

    let dest = tauri::async_runtime::spawn_blocking(move || {
        let mut dialog = rfd::FileDialog::new()
            .set_title("Exportar canción con video (MP4)")
            .set_file_name(&default_filename)
            .add_filter("Video MP4", &["mp4"]);
        if let Some(vdir) = dirs::video_dir().or_else(dirs::home_dir) {
            dialog = dialog.set_directory(vdir);
        }
        dialog.save_file()
    })
    .await
    .map_err(|e| format!("No se pudo abrir el diálogo de exportación: {e}"))?;

    let Some(mut out_path) = dest else {
        return Ok(None);
    };
    if out_path.extension().is_none() {
        out_path.set_extension("mp4");
    }

    let out_display = out_path.display().to_string();
    tauri::async_runtime::spawn_blocking(move || {
        export_track_to_mp4(&track, disc_png_base64.as_deref(), dominant_color, &out_path)
    })
    .await
    .map_err(|e| format!("Fallo en tarea de exportación: {e}"))??;

    Ok(Some(ExportVideoResult {
        output_path: out_display.clone(),
        message: format!("Video exportado en {out_display}"),
    }))
}

/// Actualiza y persiste la configuración del disco de vinilo en tiempo real.
#[tauri::command]
pub fn update_vinyl_config(state: State<'_, AppState>, config: VinylConfig) -> VinylConfig {
    let mut core = state
        .core
        .lock()
        .expect("Mutex corrupto en update_vinyl_config");
    core.state.vinyl = config.clone();
    persist(&state, &core);
    config
}

/// Restaura la configuración del disco de vinilo a los valores predeterminados.
#[tauri::command]
pub fn reset_vinyl_config(state: State<'_, AppState>) -> VinylConfig {
    let def = default_vinyl();
    let mut core = state
        .core
        .lock()
        .expect("Mutex corrupto en reset_vinyl_config");
    core.state.vinyl = def.clone();
    persist(&state, &core);
    def
}

/// Actualiza y persiste el estilo visual de la interfaz (Modo Translúcido / Oscuro Opaco).
#[tauri::command]
pub fn update_appearance_config(
    state: State<'_, AppState>,
    config: AppearanceConfig,
) -> AppearanceConfig {
    let mut core = state
        .core
        .lock()
        .expect("Mutex corrupto en update_appearance_config");
    core.state.appearance = config.clone();
    persist(&state, &core);
    config
}

/// Restaura la apariencia predeterminada estilo Spotify Desktop oscuro.
#[tauri::command]
pub fn reset_appearance_config(state: State<'_, AppState>) -> AppearanceConfig {
    let def = crate::presets::initial_appearance();
    let mut core = state
        .core
        .lock()
        .expect("Mutex corrupto en reset_appearance_config");
    core.state.appearance = def.clone();
    persist(&state, &core);
    def
}

/// Guarda un preset visual personalizado del usuario.
#[tauri::command]
pub fn save_custom_preset(
    state: State<'_, AppState>,
    name: String,
    appearance: AppearanceConfig,
) -> Vec<VisualPreset> {
    let mut core = state
        .core
        .lock()
        .expect("Mutex corrupto en save_custom_preset");
    if core.save_custom_preset(&name, appearance).is_some() {
        persist(&state, &core);
    }
    core.state.custom_presets.clone()
}

/// Abre un selector de imagen para cambiar la portada individual de una canción.
#[tauri::command]
pub async fn pick_track_cover(
    state: State<'_, AppState>,
    track_id: u64,
) -> Result<Option<TrackCoverUpdate>, String> {
    let picked = tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .set_title("Elegir portada para esta canción")
            .add_filter("Imágenes", SUPPORTED_IMAGE_EXTENSIONS)
            .pick_file()
    })
    .await
    .map_err(|e| format!("No se pudo abrir el selector de imagen: {e}"))?;

    match picked {
        Some(path) => {
            let updated = state.set_track_custom_cover(track_id, path)?;
            Ok(Some(updated))
        }
        None => Ok(None),
    }
}

/// Abre un archivo .lrc o .txt local y lo guarda como letra de la canción.
#[tauri::command]
pub async fn pick_track_lyrics(
    state: State<'_, AppState>,
    track_id: u64,
) -> Result<Option<Track>, String> {
    let picked = tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .set_title("Cargar archivo de letra (.lrc o .txt)")
            .add_filter("Letras", SUPPORTED_LYRICS_EXTENSIONS)
            .pick_file()
    })
    .await
    .map_err(|e| format!("Error al abrir selector de letra: {e}"))?;

    let Some(path) = picked else {
        return Ok(None);
    };
    let text = std::fs::read_to_string(&path)
        .map_err(|e| format!("No se pudo leer el archivo de letra: {e}"))?;
    let clean = text.trim();
    let lyrics_val = if clean.is_empty() {
        None
    } else {
        Some(clean.to_string())
    };

    let mut core = state
        .core
        .lock()
        .expect("Mutex corrupto en pick_track_lyrics");
    let updated = if let Some(track) = core.state.tracks.iter_mut().find(|t| t.id == track_id) {
        track.lyrics = lyrics_val;
        Some(track.clone())
    } else {
        None
    };
    if updated.is_some() {
        persist(&state, &core);
    }
    Ok(updated)
}

/// Guarda o limpia el texto de la letra (sincronizada LRC o texto plano) de una pista.
#[tauri::command]
pub fn update_track_lyrics(
    state: State<'_, AppState>,
    track_id: u64,
    lyrics: Option<String>,
) -> Option<Track> {
    let clean = lyrics.and_then(|s| {
        let t = s.trim().to_string();
        if t.is_empty() { None } else { Some(t) }
    });
    let mut core = state
        .core
        .lock()
        .expect("Mutex corrupto en update_track_lyrics");
    let updated = if let Some(track) = core.state.tracks.iter_mut().find(|t| t.id == track_id) {
        track.lyrics = clean;
        Some(track.clone())
    } else {
        None
    };
    if updated.is_some() {
        persist(&state, &core);
    }
    updated
}

/// Cambia la ventana entre modo completo (1200×730 o último tamaño) y tarjeta compacta vertical (380×640).
#[tauri::command]
pub fn set_compact_mode(
    window: WebviewWindow,
    state: State<'_, AppState>,
    compact: bool,
) -> Result<(), String> {
    let mut core = state
        .core
        .lock()
        .expect("Mutex corrupto en set_compact_mode");

    if compact {
        if let Ok(phys) = window.inner_size() {
            let scale = window.scale_factor().unwrap_or(1.0).max(0.5);
            let lw = (phys.width as f64 / scale).round();
            let lh = (phys.height as f64 / scale).round();
            if lw >= 760.0 && lh >= 520.0 {
                core.saved_full_size = Some((lw, lh));
            }
        }
        window
            .set_min_size(Some(Size::Logical(LogicalSize::new(340.0, 560.0))))
            .map_err(|e| e.to_string())?;
        window
            .set_size(Size::Logical(LogicalSize::new(380.0, 640.0)))
            .map_err(|e| e.to_string())?;
    } else {
        let (rw, rh) = core.saved_full_size.unwrap_or((1200.0, 730.0));
        window
            .set_min_size(Some(Size::Logical(LogicalSize::new(880.0, 560.0))))
            .map_err(|e| e.to_string())?;
        window
            .set_size(Size::Logical(LogicalSize::new(rw.max(880.0), rh.max(560.0))))
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Activa o desactiva la fijación de la ventana siempre encima del resto.
#[tauri::command]
pub fn set_always_on_top(window: WebviewWindow, pinned: bool) -> Result<bool, String> {
    window
        .set_always_on_top(pinned)
        .map_err(|e| format!("No se pudo cambiar siempre encima: {e}"))?;
    Ok(pinned)
}

/// Elimina un preset visual personalizado por nombre.
#[tauri::command]
pub fn delete_custom_preset(state: State<'_, AppState>, name: String) -> Vec<VisualPreset> {
    let mut core = state
        .core
        .lock()
        .expect("Mutex corrupto en delete_custom_preset");
    core.state.custom_presets.retain(|p| p.name != name);
    persist(&state, &core);
    core.state.custom_presets.clone()
}
