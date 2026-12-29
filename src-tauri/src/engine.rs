//! Conexión con yt-media-engine, el transformador de YouTube a música que corre en este mismo equipo.

use crate::model::{ImportResult, Track};
use crate::state::AppState;
use serde_json::{json, Value};
use std::fs::{self, File};
use std::io;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;
use tauri::State;

/// Dirección y servicio del transformador. Solo se habla con este equipo.
const ENGINE_URL: &str = "http://127.0.0.1:8000";
const ENGINE_SERVICE: &str = "yt-media-engine";

type HttpResponse = ureq::http::Response<ureq::Body>;

fn agent() -> ureq::Agent {
    ureq::Agent::config_builder()
        .http_status_as_error(false)
        .timeout_connect(Some(Duration::from_secs(3)))
        .timeout_recv_response(Some(Duration::from_secs(20)))
        .build()
        .into()
}

fn is_running() -> bool {
    agent()
        .get(format!("{ENGINE_URL}/health"))
        .call()
        .is_ok_and(|r| r.status().is_success())
}

/// Si el transformador está apagado, intenta encenderlo y espera unos segundos.
fn ensure_running() -> Result<(), String> {
    if is_running() {
        return Ok(());
    }
    let _ = Command::new("systemctl")
        .args(["--user", "start", ENGINE_SERVICE])
        .status();
    for _ in 0..20 {
        std::thread::sleep(Duration::from_millis(400));
        if is_running() {
            return Ok(());
        }
    }
    Err("No se pudo encender el transformador (yt-media-engine).".to_string())
}

fn offline(err: ureq::Error) -> String {
    format!("Se perdió la conexión con el transformador: {err}")
}

/// Mensaje de error del transformador, que llega como texto o como lista de validaciones.
fn error_detail(body: &Value) -> String {
    let detail = &body["detail"];
    detail
        .as_str()
        .or_else(|| detail[0]["msg"].as_str())
        .map(|m| m.trim_start_matches("Value error, ").to_string())
        .unwrap_or_else(|| "El transformador no pudo con esa petición.".to_string())
}

fn read_json(response: Result<HttpResponse, ureq::Error>) -> Result<Value, String> {
    let mut response = response.map_err(offline)?;
    let body: Value = response.body_mut().read_json().unwrap_or(Value::Null);
    if response.status().is_success() {
        Ok(body)
    } else {
        Err(error_detail(&body))
    }
}

/// Los identificadores van dentro de la dirección: solo se aceptan los que genera el transformador.
fn job_url(job_id: &str) -> Result<String, String> {
    if job_id.is_empty() || !job_id.chars().all(|c| c.is_ascii_hexdigit() || c == '-') {
        return Err("Identificador de descarga no válido.".to_string());
    }
    Ok(format!("{ENGINE_URL}/api/v1/jobs/{job_id}"))
}

/// Primer nombre libre en la carpeta, tanto para la canción como para su letra.
fn free_path(dir: &Path, filename: &str) -> PathBuf {
    let name = Path::new(filename)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("cancion.mp3");
    let stem = Path::new(name).file_stem().and_then(|s| s.to_str()).unwrap_or("cancion");
    let ext = Path::new(name).extension().and_then(|e| e.to_str()).unwrap_or("mp3");
    (1..)
        .map(|n| match n {
            1 => dir.join(format!("{stem}.{ext}")),
            _ => dir.join(format!("{stem} ({n}).{ext}")),
        })
        .find(|p| !p.exists() && !p.with_extension("lrc").exists())
        .expect("siempre queda algún número libre")
}

fn save_body(response: HttpResponse, dest: &Path) -> Result<(), String> {
    let part = dest.with_extension("part");
    let result = File::create(&part)
        .and_then(|mut file| io::copy(&mut response.into_body().into_reader(), &mut file))
        .and_then(|_| fs::rename(&part, dest));
    result.map_err(|e| {
        let _ = fs::remove_file(&part);
        format!("No se pudo guardar la canción: {e}")
    })
}

fn save_from(http: &ureq::Agent, url: &str, dest: &Path) -> Result<(), String> {
    let response = http.get(url).call().map_err(offline)?;
    if !response.status().is_success() {
        return Err("El transformador ya no tiene ese archivo.".to_string());
    }
    save_body(response, dest)
}

/// Copia a `dir` lo que se bajó, cada canción con su letra si la tiene. Una lista va en su carpeta.
fn fetch_files(job_id: &str, dir: &Path) -> Result<(Vec<PathBuf>, Option<String>), String> {
    let url = job_url(job_id)?;
    let http = agent();
    let job = read_json(http.get(&url).call())?;
    let filename = job["filename"].as_str().ok_or("La descarga aún no ha terminado.")?;

    let list_name = filename
        .ends_with(".zip")
        .then(|| job["title"].as_str().unwrap_or("Lista de Spotify").to_string());

    // (archivo, dirección de la canción, dirección de su letra)
    let (dir, items) = if list_name.is_some() {
        let names = read_json(http.get(format!("{url}/files")).call())?;
        let items = names.as_array().into_iter().flatten().filter_map(Value::as_str);
        let items = items.filter(|n| !n.ends_with(".lrc")).map(|name| {
            let song = format!("{url}/files/{name}");
            let lyrics = Path::new(&song).with_extension("lrc").to_string_lossy().into_owned();
            (name.to_string(), song, lyrics)
        });
        let folder = Path::new(filename).file_stem().unwrap_or_default();
        (dir.join(folder), items.collect())
    } else {
        let item = (filename.to_string(), format!("{url}/file"), format!("{url}/lrc"));
        (dir.to_path_buf(), vec![item])
    };

    fs::create_dir_all(&dir).map_err(|e| format!("No se pudo crear {}: {e}", dir.display()))?;
    let mut saved = Vec::new();
    for (name, song, lyrics) in items {
        let dest = free_path(&dir, &name);
        save_from(&http, &song, &dest)?;
        // Sin letra la canción sirve igual: un fallo aquí no la pierde.
        let _ = save_from(&http, &lyrics, &dest.with_extension("lrc"));
        saved.push(dest);
    }
    Ok((saved, list_name))
}

async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|e| format!("Error interno: {e}"))?
}

/// Pide al transformador un enlace de YouTube, o una canción, álbum o lista de Spotify, con letra. Devuelve el trabajo.
/// `name` cambia el nombre de un álbum o lista; vacío, el de Spotify.
#[tauri::command]
pub async fn engine_add(url: String, video: bool, name: String) -> Result<Value, String> {
    blocking(move || {
        ensure_running()?;
        let (mode, format) = if video { ("video", "mp4") } else { ("audio", "mp3") };
        read_json(agent().post(format!("{ENGINE_URL}/api/v1/jobs")).send_json(json!({
            "url": url,
            "mode": mode,
            "format": format,
            "quality": if video { "1080p" } else { "best" },
            "with_lyrics": true,
            "name": name,
        })))
    })
    .await
}

/// Estado de una descarga; `null` si el transformador ya no la conoce.
#[tauri::command]
pub async fn engine_status(job_id: String) -> Result<Value, String> {
    blocking(move || {
        let response = agent().get(job_url(&job_id)?).call().map_err(offline)?;
        if response.status() == 404 {
            return Ok(Value::Null);
        }
        read_json(Ok(response))
    })
    .await
}

/// Cancela una descarga o quita del transformador una ya terminada.
#[tauri::command]
pub async fn engine_remove(job_id: String) -> Result<(), String> {
    blocking(move || {
        agent().delete(job_url(&job_id)?).call().map_err(offline)?;
        Ok(())
    })
    .await
}

/// Guarda la descarga terminada en Música/Surco y la añade a la biblioteca; un álbum o lista, también como playlist.
#[tauri::command]
pub async fn engine_import(
    state: State<'_, AppState>,
    job_id: String,
) -> Result<ImportResult, String> {
    let dir = dirs::audio_dir()
        .or_else(dirs::home_dir)
        .ok_or("No se encontró tu carpeta de música.")?
        .join("Surco");
    let id = job_id.clone();
    let (paths, list_name) = blocking(move || fetch_files(&id, &dir)).await?;
    let mut result = state.import_paths(&paths);
    if let Some(name) = list_name {
        let mut core = state.core.lock().expect("Mutex corrupto en engine_import");
        if let Some(playlist) = core.create_playlist_from_paths(&name, &paths) {
            core.unsaved = true;
            result.message = format!("Playlist «{}» creada", playlist.name);
            result.playlists = core.state.playlists.clone();
        }
    }
    if result.added_count > 0 {
        let _ = engine_remove(job_id).await; // la copia del transformador ya no hace falta
    }
    Ok(result)
}

/// Traduce la letra de una canción al español y la guarda junto a la original.
#[tauri::command]
pub async fn translate_track_lyrics(state: State<'_, AppState>, track_id: u64) -> Result<Track, String> {
    let find = |tracks: &[Track]| tracks.iter().position(|t| t.id == track_id);
    let lyrics = {
        let core = state.core.lock().expect("Mutex corrupto en translate_track_lyrics");
        find(&core.state.tracks)
            .and_then(|i| core.state.tracks[i].lyrics.clone())
            .ok_or("Esta canción no tiene letra.")?
    };
    let text = lyrics.clone();
    let spanish = blocking(move || {
        ensure_running()?;
        let request = agent()
            .post(format!("{ENGINE_URL}/api/v1/translate"))
            .config()
            // Una letra larga tarda unos 15 segundos, y puede haber otra delante.
            .timeout_recv_response(Some(Duration::from_secs(180)))
            .build();
        let body = read_json(request.send_json(json!({ "text": text })))?;
        Ok(body["text"].as_str().unwrap_or_default().to_string())
    })
    .await?;

    let mut core = state.core.lock().expect("Mutex corrupto en translate_track_lyrics");
    let index = find(&core.state.tracks).ok_or("Esa canción ya no está en tu biblioteca.")?;
    // Si mientras tanto cambió la letra, esta traducción ya no vale.
    if core.state.tracks[index].lyrics.as_ref() == Some(&lyrics) {
        core.state.tracks[index].lyrics_es = Some(spanish);
        core.unsaved = true;
    }
    Ok(core.state.tracks[index].clone())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn solo_acepta_identificadores_del_transformador() {
        assert!(job_url("e3bccdeb-2ad8-443c-b59c-8100fe6148b2").is_ok());
        assert!(job_url("../health").is_err());
        assert!(job_url("").is_err());
    }

    #[test]
    fn nunca_pisa_una_cancion_ni_una_letra_existente() {
        let dir = std::env::temp_dir().join(format!("surco-prueba-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        assert_eq!(free_path(&dir, "../Tema.v2.mp3"), dir.join("Tema.v2.mp3"));
        fs::write(dir.join("Tema.v2.lrc"), "").unwrap();
        assert_eq!(free_path(&dir, "Tema.v2.mp3"), dir.join("Tema.v2 (2).mp3"));
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn explica_los_errores_del_transformador() {
        assert_eq!(error_detail(&json!({"detail": "x"})), "x");
        let list = json!({"detail": [{"msg": "Value error, URL no válida"}]});
        assert_eq!(error_detail(&list), "URL no válida");
    }

    #[test]
    fn la_playlist_respeta_el_orden_de_la_lista() {
        let (mut tracks, _) = crate::library::create_demo_library();
        tracks[0].path = Some("/m/02.mp3".into());
        tracks[1].path = Some("/m/01.mp3".into());
        let ids = vec![tracks[1].id, tracks[0].id];
        let mut core = crate::state::AppCore {
            state: crate::model::PersistedState { tracks, next_id: 100, ..Default::default() },
            covers: crate::library::CoverStore::new(),
            current_track_id: None,
            queue: vec![],
            shuffle_mode: crate::model::ShuffleMode::Off,
            recent_history: vec![],
            repeat: crate::model::RepeatMode::All,
            muted: false,
            demo_mode: true,
            saved_full_size: None,
            unsaved: false,
        };
        let paths = ["/m/01.mp3", "/m/02.mp3", "/m/perdida.mp3"].map(PathBuf::from);
        let made = core.create_playlist_from_paths("Para el auto", &paths).unwrap();
        assert_eq!((made.name.as_str(), made.track_ids), ("Para el auto", ids));
        assert!(core.create_playlist_from_paths("Vacía", &paths[2..]).is_none());
        assert_eq!(core.state.playlists.len(), 1);
    }

    /// Necesita yt-media-engine, Internet y el enlace de un disco corto en `SURCO_LISTA`.
    #[test]
    #[ignore]
    fn recorrido_real_con_una_lista() {
        use tauri::async_runtime::block_on;
        let url = std::env::var("SURCO_LISTA").expect("falta SURCO_LISTA");
        let id = block_on(engine_add(url, false, "Mi lista".into())).unwrap()["job_id"].as_str().unwrap().to_string();
        let done = (0..100).any(|_| {
            std::thread::sleep(Duration::from_secs(1));
            block_on(engine_status(id.clone())).unwrap()["status"] == "completed"
        });
        assert!(done, "no terminó a tiempo");
        let dir = std::env::temp_dir().join(format!("surco-lista-{}", std::process::id()));
        let (paths, list_name) = fetch_files(&id, &dir).unwrap();
        assert_eq!(list_name.as_deref(), Some("Mi lista"));
        block_on(engine_remove(id)).unwrap();
        assert!(paths.len() > 1);
        for item in crate::library::read_media(paths, &mut 1) {
            let t = item.track;
            println!("{} | {} | {} | letra: {}", t.title, t.artist, t.album, t.lyrics.is_some());
            assert!(!t.title.is_empty() && !t.album.is_empty());
        }
        fs::remove_dir_all(&dir).unwrap();
    }

    /// Necesita yt-media-engine e Internet: `cargo test --release -- --ignored`.
    #[test]
    #[ignore]
    fn recorrido_real_con_un_video_corto() {
        use tauri::async_runtime::block_on;
        let bad = block_on(engine_add("https://example.com/x".into(), false, String::new()));
        assert!(bad.is_err_and(|e| e.contains("YouTube")));

        let add = || {
            let job = block_on(engine_add("https://youtu.be/jNQXAC9IVRw".into(), true, String::new())).unwrap();
            job["job_id"].as_str().unwrap().to_string()
        };
        let cancelled = add();
        block_on(engine_remove(cancelled.clone())).unwrap();
        assert!(block_on(engine_status(cancelled)).unwrap().is_null());

        let id = add();
        let done = (0..90).any(|_| {
            std::thread::sleep(Duration::from_secs(1));
            block_on(engine_status(id.clone())).unwrap()["status"] == "completed"
        });
        assert!(done, "no terminó a tiempo");
        let dir = std::env::temp_dir().join(format!("surco-real-{}", std::process::id()));
        let path = fetch_files(&id, &dir).unwrap().0.remove(0);
        block_on(engine_remove(id)).unwrap();
        assert!(path.with_extension("lrc").is_file());
        let item = crate::library::read_media(vec![path], &mut 1).remove(0).track;
        println!("{} | {} | letra: {}", item.title, item.artist, item.lyrics.is_some());
        assert_eq!(item.title, "Me at the zoo");
        assert!(item.lyrics.is_some());
        fs::remove_dir_all(&dir).unwrap();
    }
}
