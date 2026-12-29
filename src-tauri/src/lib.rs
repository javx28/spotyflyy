//! Ensamblaje de la aplicación Tauri v2 para Surco: comandos IPC, streaming de video, drag & drop y pruebas unitarias.

mod audio;
mod commands;
mod engine;
#[cfg(target_os = "linux")]
mod glass;
mod library;
mod model;
mod presets;
mod state;
mod video;

use state::{spawn_playback_ticker, AppState};
use std::sync::Arc;
use tauri::{
    http::{header, Response, StatusCode},
    DragDropEvent, Emitter, Manager, WindowEvent,
};

/// Punto de entrada de la librería Tauri que registra estado, protocolo de video local y comandos.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app_state = AppState::new();
    let ticker_core = Arc::clone(&app_state.core);
    let ticker_audio = Arc::clone(&app_state.audio);

    tauri::Builder::default()
        .manage(app_state)
        .register_uri_scheme_protocol("surcomedia", |ctx, request| {
            let path_uri = request.uri().path();
            let id_opt = path_uri
                .trim_start_matches('/')
                .strip_prefix("video/")
                .and_then(|s| s.parse::<u64>().ok());

            let Some(track_id) = id_opt else {
                return Response::builder()
                    .status(StatusCode::BAD_REQUEST)
                    .body(Vec::new())
                    .unwrap();
            };

            let state = ctx.app_handle().state::<AppState>();
            let video_path = {
                let core = state.core.lock().expect("Mutex corrupto en surcomedia");
                core.state
                    .tracks
                    .iter()
                    .find(|t| t.id == track_id)
                    .and_then(|t| t.video_path.clone())
            };

            let Some(file_path) = video_path else {
                return Response::builder()
                    .status(StatusCode::NOT_FOUND)
                    .body(Vec::new())
                    .unwrap();
            };

            let range_hdr = request
                .headers()
                .get(header::RANGE)
                .and_then(|v| v.to_str().ok());
            video::serve_video_request(&file_path, range_hdr)
        })
        .setup(move |app| {
            let handle = app.handle().clone();
            spawn_playback_ticker(handle, ticker_core, ticker_audio);
            #[cfg(target_os = "linux")]
            if let Some(window) = app.get_webview_window("main") {
                glass::enable(&window)?;
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) = event {
                let (window, paths) = (window.clone(), paths.clone());
                std::thread::spawn(move || {
                    let result = window.state::<AppState>().import_paths(&paths);
                    let _ = window.emit("surco://library-imported", &result);
                });
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_bootstrap,
            commands::play_track,
            commands::toggle_play_pause,
            commands::play_next,
            commands::play_prev,
            commands::seek_to,
            commands::set_volume,
            commands::set_muted,
            commands::toggle_shuffle,
            commands::cycle_shuffle_mode,
            commands::cycle_repeat,
            commands::toggle_favorite,
            commands::create_playlist,
            commands::rename_playlist,
            commands::delete_playlist,
            commands::add_track_to_playlist,
            commands::remove_track_from_playlist,
            commands::delete_track,
            commands::import_files_dialog,
            commands::import_folder_dialog,
            commands::import_paths_cmd,
            commands::pick_cover_image,
            commands::reset_cover_image,
            commands::pick_track_cover,
            commands::pick_track_lyrics,
            commands::update_track_lyrics,
            commands::set_compact_mode,
            commands::set_always_on_top,
            commands::pick_track_video,
            commands::clear_track_video,
            commands::update_track_theme,
            commands::export_track_video,
            commands::update_vinyl_config,
            commands::reset_vinyl_config,
            commands::update_appearance_config,
            commands::reset_appearance_config,
            commands::save_custom_preset,
            commands::delete_custom_preset,
            engine::engine_add,
            engine::engine_status,
            engine::engine_remove,
            engine::engine_import,
            engine::translate_track_lyrics,
        ])
        .build(tauri::generate_context!())
        .expect("Error al ejecutar la aplicación Tauri Surco")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                app.state::<AppState>().save_now();
            }
        });
}

#[cfg(test)]
mod tests {
    use super::library::{
        compute_dominant_color, cover_from_bytes, create_demo_library, group_albums, is_supported_audio,
        is_supported_video, STOCK_COVERS,
    };
    use super::model::{AppearanceConfig, PersistedState, UiMode, VinylConfig, VinylMaterial};
    use super::presets::builtin_presets;
    use super::state::pick_thematic_next;
    use std::path::Path;

    #[test]
    fn comprueba_extensiones_soportadas() {
        assert!(is_supported_audio(Path::new("/musica/pista.mp3")));
        assert!(is_supported_audio(Path::new("/musica/pista.FLAC")));
        assert!(is_supported_audio(Path::new("/musica/pista.wav")));
        assert!(is_supported_audio(Path::new("/musica/pista.ogg")));
        assert!(is_supported_audio(Path::new("/musica/pista.m4a")));
        assert!(is_supported_video(Path::new("/videos/canvas.mp4")));
        assert!(is_supported_video(Path::new("/videos/clip.webm")));
        assert!(!is_supported_audio(Path::new("/musica/portada.png")));
        assert!(!is_supported_audio(Path::new("/musica/notas.txt")));
    }

    #[test]
    fn agrupa_albumes_de_biblioteca_demo() {
        let (tracks, playlists) = create_demo_library();
        assert_eq!(tracks.len(), 8);
        assert_eq!(playlists.len(), 2);

        let albums = group_albums(&tracks);
        assert_eq!(albums.len(), 4);
        assert!(albums.iter().all(|a| a.track_ids.len() == 2));
    }

    #[test]
    fn aleatorio_tematico_prioriza_misma_tematica() {
        let (tracks, playlists) = create_demo_library();
        let queue: Vec<u64> = tracks.iter().map(|t| t.id).collect();
        // Pista 1 es "Jazz Nocturno" (mismo género que pista 2, distinto al resto).
        for _ in 0..8 {
            let picked = pick_thematic_next(&tracks, &playlists, &queue, Some(1), &[1]);
            assert_eq!(picked, Some(2));
        }
    }

    #[test]
    fn cada_portada_de_fabrica_existe_y_lleva_su_color() {
        for (name, color) in STOCK_COVERS.iter() {
            let img = image::open(format!("../public/portadas/{name}.jpg")).expect(name).to_rgb8();
            assert_eq!(img.width(), img.height(), "{name} no es cuadrada");
            let real = compute_dominant_color(&img);
            let close = real.iter().zip(color).all(|(a, b)| a.abs_diff(*b) <= 2);
            assert!(close, "en src/portadas.json, el color de {name} debe ser {real:?}");
        }
    }

    #[test]
    fn prepara_portadas_de_cualquier_forma() {
        let img = image::open("../public/portadas/bruma.jpg").unwrap().thumbnail(128, 128);

        // Una portada apaisada se recorta; un JPEG cuadrado se usa sin volver a comprimirlo.
        let mut jpeg = std::io::Cursor::new(Vec::new());
        img.to_rgb8().write_to(&mut jpeg, image::ImageFormat::Jpeg).unwrap();
        let first = cover_from_bytes(jpeg.get_ref()).unwrap().data_url;
        assert_eq!(first, cover_from_bytes(jpeg.get_ref()).unwrap().data_url);
        assert!(first.len() < jpeg.get_ref().len() * 4 / 3 + 40);
        let mut wide = std::io::Cursor::new(Vec::new());
        img.resize_exact(300, 100, image::imageops::FilterType::Nearest)
            .write_to(&mut wide, image::ImageFormat::Png)
            .unwrap();
        assert!(cover_from_bytes(wide.get_ref()).unwrap().data_url.starts_with("data:image/jpeg"));
        assert!(cover_from_bytes(b"no soy una imagen").is_none());
    }

    #[test]
    fn un_disco_con_colaboraciones_es_un_solo_album() {
        let (mut tracks, _) = create_demo_library();
        for (track, artist) in tracks.iter_mut().zip(["Pitbull", "Pitbull, TJR", "Pitbull, Shakira"]) {
            track.album = "Global Warming".to_string();
            track.artist = artist.to_string();
            track.album_artist = Some("Pitbull".to_string());
        }
        let albums = group_albums(&tracks[..3]);
        assert_eq!(albums.len(), 1);
        assert_eq!((albums[0].artist.as_str(), albums[0].track_ids.len()), ("Pitbull", 3));
    }

    #[test]
    fn ocho_paletas_cubren_ambos_modos_y_colores_variados() {
        let presets = builtin_presets();
        assert_eq!(presets.len(), 8);
        assert_eq!(PersistedState::default().appearance.mode, UiMode::Translucent);
        assert!(presets.iter().any(|p| p.appearance.mode == UiMode::DarkOpaque));
        assert!(presets.iter().any(|p| p.appearance.mode == UiMode::Translucent));
        assert!(presets.iter().any(|p| p.appearance.accent_color != [30, 215, 96]));
    }

    #[test]
    fn pistas_demo_tienen_portadas_individuales_specs_y_letras() {
        let (tracks, _) = create_demo_library();
        let keys: std::collections::HashSet<&str> =
            tracks.iter().map(|t| t.cover_key.as_str()).collect();
        assert_eq!(keys.len(), tracks.len());
        assert!(tracks[0].sample_rate_hz.is_some());
        assert!(tracks[0].lyrics.is_some());
    }

    #[test]
    fn retrocompatibilidad_json_antiguo_y_serializacion_redonda() {
        let legacy_json = r#"{
          "tracks": [{
            "id": 1, "title": "Vieja", "artist": "Art", "album": "Alb",
            "duration_secs": 120.0, "track_number": 1, "year": 2021, "format": "MP3",
            "path": null, "demo_seed": 1, "favorite": false, "cover_key": "k"
          }],
          "playlists": [],
          "vinyl": {
            "material": "Splatter", "disc_color": [10,20,30], "disc_opacity": 0.7,
            "label_color": [40,50,60], "label_use_cover": true, "label_custom_text": "",
            "label_size": 0.34, "groove_intensity": 0.7, "sheen_intensity": 0.6,
            "scale": 1.0, "show_tonearm": true
          },
          "appearance": {
            "mode": "DarkOpaque", "translucent_opacity": 0.78, "translucent_blur": 0.68,
            "translucent_tint": [18,22,32], "window_transparency": false,
            "opaque_bg": [18,18,18], "accent_color": [30,215,96]
          },
          "custom_presets": [], "volume": 0.8, "show_demos": true, "next_id": 100
        }"#;
        let parsed_legacy: PersistedState =
            serde_json::from_str(legacy_json).expect("Debe aceptar JSON anterior");
        assert_eq!(parsed_legacy.tracks[0].genre, "Local");
        assert_eq!(parsed_legacy.tracks[0].sample_rate_hz, None);
        assert_eq!(parsed_legacy.tracks[0].lyrics, None);
        assert_eq!(parsed_legacy.appearance.panel_opacity, 1.0);
        assert_eq!(parsed_legacy.vinyl.material, VinylMaterial::Splatter);

        let mut original = PersistedState::default();
        original.vinyl = VinylConfig {
            material: VinylMaterial::Holographic,
            show_sleeve: true,
            ..VinylConfig::default()
        };
        original.appearance = AppearanceConfig {
            mode: UiMode::Translucent,
            panel_opacity: 0.65,
            ..AppearanceConfig::default()
        };
        let json = serde_json::to_string(&original).expect("Debe serializar");
        let parsed: PersistedState = serde_json::from_str(&json).expect("Debe deserializar");
        assert_eq!(parsed.vinyl, original.vinyl);
        assert_eq!(parsed.appearance, original.appearance);
    }
}
