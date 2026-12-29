//! Lectura de metadatos locales con Lofty/FFprobe, soporte de video, portadas individuales, letras y biblioteca demo.

use crate::model::{AlbumGroup, CoverPayload, Playlist, Track};
use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use image::{codecs::jpeg::JpegEncoder, ImageFormat, RgbImage};
use lofty::file::{AudioFile, TaggedFileExt};
use lofty::probe::Probe;
use lofty::tag::{Accessor, ItemKey};
use std::collections::hash_map::DefaultHasher;
use std::collections::{BTreeMap, HashMap};
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::LazyLock;
use walkdir::WalkDir;

/// Extensiones de audio local soportadas.
pub const SUPPORTED_EXTENSIONS: &[&str] = &["mp3", "flac", "wav", "ogg", "m4a"];

/// Extensiones de video local soportadas para Canvas / videoclips.
pub const SUPPORTED_VIDEO_EXTENSIONS: &[&str] = &["mp4", "webm", "mkv", "mov"];

/// Extensiones de imagen aceptadas para personalizar portadas.
pub const SUPPORTED_IMAGE_EXTENSIONS: &[&str] = &["png", "jpg", "jpeg", "webp", "bmp"];

/// Extensiones aceptadas para archivos de letras locales.
pub const SUPPORTED_LYRICS_EXTENSIONS: &[&str] = &["lrc", "txt"];

/// Comprueba si un archivo tiene una extensión de audio soportada.
pub fn is_supported_audio(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|ext| {
            let low = ext.to_ascii_lowercase();
            SUPPORTED_EXTENSIONS.contains(&low.as_str())
        })
        .unwrap_or(false)
}

/// Comprueba si un archivo es un video local soportado.
pub fn is_supported_video(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|ext| {
            let low = ext.to_ascii_lowercase();
            SUPPORTED_VIDEO_EXTENSIONS.contains(&low.as_str())
        })
        .unwrap_or(false)
}

/// Resultado de importar una pista: metadatos + posible carátula ya preparada.
pub struct ImportedTrack {
    pub track: Track,
    pub cover: Option<CoverPayload>,
}

/// Archivos de audio y video que hay en esas rutas, entrando en las carpetas.
pub fn find_media(paths: &[PathBuf]) -> Vec<PathBuf> {
    let mut media_files = Vec::new();
    for p in paths {
        if p.is_dir() {
            for entry in WalkDir::new(p).follow_links(true).into_iter().flatten() {
                let path = entry.path();
                if path.is_file() && (is_supported_audio(path) || is_supported_video(path)) {
                    media_files.push(path.to_path_buf());
                }
            }
        } else if p.is_file() && (is_supported_audio(p) || is_supported_video(p)) {
            media_files.push(p.clone());
        }
    }
    media_files.sort();
    media_files.dedup();
    media_files
}

/// Lee los datos y la portada de cada archivo.
pub fn read_media(media_files: Vec<PathBuf>, next_id: &mut u64) -> Vec<ImportedTrack> {
    let mut imported = Vec::with_capacity(media_files.len());
    for file_path in media_files {
        if is_supported_video(&file_path) {
            if let Some(item) = read_video_track_metadata(&file_path, next_id) {
                imported.push(item);
            }
        } else if let Some(item) = read_track_metadata(&file_path, next_id) {
            imported.push(item);
        }
    }
    imported
}

/// Lee metadatos (título, artista, álbum, especificaciones audiófilas, letras y carátula) con Lofty.
pub fn read_track_metadata(path: &Path, next_id: &mut u64) -> Option<ImportedTrack> {
    let fallback_title = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Pista sin título")
        .to_string();
    let fallback_album = path
        .parent()
        .and_then(|p| p.file_name())
        .and_then(|s| s.to_str())
        .unwrap_or("Carpeta local")
        .to_string();
    let format = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("AUDIO")
        .to_ascii_uppercase();

    let mut title = fallback_title;
    let mut artist = "Artista desconocido".to_string();
    let mut album = fallback_album.clone();
    let mut genre = String::new();
    let mut duration_secs = 0.0;
    let mut sample_rate_hz = None;
    let mut bit_depth = None;
    let mut bitrate_kbps = None;
    let mut track_number = None;
    let mut year = None;
    let mut cover = None;
    let mut embedded_key = None;
    let mut lyrics = None;
    let mut album_artist = None;

    if let Ok(tagged_file) = Probe::open(path).and_then(|p| p.read()) {
        let props = tagged_file.properties();
        duration_secs = props.duration().as_secs_f64();
        sample_rate_hz = props.sample_rate();
        bit_depth = props.bit_depth();
        bitrate_kbps = props.audio_bitrate();

        let tag = tagged_file
            .primary_tag()
            .or_else(|| tagged_file.first_tag());

        if let Some(tag) = tag {
            if let Some(t) = tag.title() {
                if !t.trim().is_empty() {
                    title = t.trim().to_string();
                }
            }
            if let Some(a) = tag.artist() {
                if !a.trim().is_empty() {
                    artist = a.trim().to_string();
                }
            }
            if let Some(al) = tag.album() {
                if !al.trim().is_empty() {
                    album = al.trim().to_string();
                }
            }
            if let Some(g) = tag.genre() {
                if !g.trim().is_empty() {
                    genre = g.trim().to_string();
                }
            }
            if let Some(lrc) = tag.get_string(&ItemKey::Lyrics) {
                if !lrc.trim().is_empty() {
                    lyrics = Some(lrc.trim().to_string());
                }
            }
            track_number = tag.track();
            year = tag.year();
            album_artist = album_artist_of(tag);

            if let Some(pic) = tag.pictures().first() {
                cover = cover_from_bytes(pic.data());
                embedded_key = cover.is_some().then(|| embedded_cover_key(pic.data()));
            }
        }
    }

    if genre.is_empty() {
        genre = if fallback_album.is_empty() {
            "Local".to_string()
        } else {
            fallback_album
        };
    }

    if lyrics.is_none() {
        lyrics = find_sibling_lyrics(path);
    }

    if cover.is_none() {
        cover = find_folder_cover(path);
    }

    let sibling_video = find_sibling_video(path);
    let id = *next_id;
    *next_id += 1;

    let cover_key = embedded_key
        .unwrap_or_else(|| format!("album::{}::{}", album.to_lowercase(), artist.to_lowercase()));

    let track = Track {
        id,
        title,
        artist,
        album,
        duration_secs,
        track_number,
        year,
        format,
        path: Some(path.to_path_buf()),
        demo_seed: None,
        favorite: false,
        cover_key,
        genre,
        mood: String::new(),
        video_path: sibling_video,
        sample_rate_hz,
        bit_depth,
        bitrate_kbps,
        lyrics,
        lyrics_es: None,
        album_artist,
    };

    Some(ImportedTrack { track, cover })
}

/// Artista del álbum, si el archivo lo trae.
fn album_artist_of(tag: &lofty::tag::Tag) -> Option<String> {
    let name = tag.get_string(&ItemKey::AlbumArtist)?.trim();
    (!name.is_empty()).then(|| name.to_string())
}

/// Las canciones de un disco llevan la misma imagen: con la misma clave se prepara y se envía una vez.
fn embedded_cover_key(bytes: &[u8]) -> String {
    let mut hasher = DefaultHasher::new();
    bytes.hash(&mut hasher);
    format!("img::{:016x}", hasher.finish())
}

/// Importa un archivo de video local extrayendo su audio cacheado (para Symphonia) y miniatura con FFmpeg.
fn read_video_track_metadata(path: &Path, next_id: &mut u64) -> Option<ImportedTrack> {
    let fallback_title = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Video local")
        .to_string();
    let fallback_album = path
        .parent()
        .and_then(|p| p.file_name())
        .and_then(|s| s.to_str())
        .unwrap_or("Videos musicales")
        .to_string();
    let format = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("VIDEO")
        .to_ascii_uppercase();

    let duration_secs = probe_video_duration(path).unwrap_or(180.0);
    let cover = extract_video_frame(path).or_else(|| find_folder_cover(path));
    let audio_path = ensure_video_audio_cache(path)?;
    let lyrics = find_sibling_lyrics(path);

    let id = *next_id;
    *next_id += 1;
    let album = fallback_album;
    let (tag_title, tag_artist) = read_video_tags(path);
    let artist = tag_artist.unwrap_or_else(|| "Video musical".to_string());
    let cover_key = format!("track::{id}");

    let track = Track {
        id,
        title: tag_title.unwrap_or(fallback_title),
        artist,
        album,
        duration_secs,
        track_number: None,
        year: None,
        format,
        path: Some(audio_path),
        demo_seed: None,
        favorite: false,
        cover_key,
        genre: "Video".to_string(),
        mood: "Visual".to_string(),
        video_path: Some(path.to_path_buf()),
        sample_rate_hz: Some(48_000),
        bit_depth: None,
        bitrate_kbps: Some(256),
        lyrics,
        lyrics_es: None,
        album_artist: None,
    };

    Some(ImportedTrack { track, cover })
}

/// Título y artista guardados dentro del video, si los trae.
fn read_video_tags(path: &Path) -> (Option<String>, Option<String>) {
    let Ok(file) = Probe::open(path).and_then(|p| p.read()) else {
        return (None, None);
    };
    let Some(tag) = file.primary_tag().or_else(|| file.first_tag()) else {
        return (None, None);
    };
    let clean = |text: Option<std::borrow::Cow<'_, str>>| {
        text.map(|t| t.trim().to_string()).filter(|t| !t.is_empty())
    };
    (clean(tag.title()), clean(tag.artist()))
}

fn find_sibling_video(audio_path: &Path) -> Option<PathBuf> {
    for ext in SUPPORTED_VIDEO_EXTENSIONS {
        let candidate = audio_path.with_extension(ext);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

fn find_sibling_lyrics(media_path: &Path) -> Option<String> {
    for ext in ["lrc", "LRC", "txt"] {
        let candidate = media_path.with_extension(ext);
        if candidate.is_file() {
            if let Ok(txt) = std::fs::read_to_string(&candidate) {
                let clean = txt.trim();
                if !clean.is_empty() {
                    return Some(clean.to_string());
                }
            }
        }
    }
    None
}

fn probe_video_duration(path: &Path) -> Option<f64> {
    let out = Command::new("ffprobe")
        .args([
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
        ])
        .arg(path)
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    String::from_utf8_lossy(&out.stdout)
        .trim()
        .parse::<f64>()
        .ok()
        .filter(|d| *d > 0.0)
}

fn extract_video_frame(path: &Path) -> Option<CoverPayload> {
    let tmp = std::env::temp_dir().join(format!("surco_thumb_{}.png", std::process::id()));
    let status = Command::new("ffmpeg")
        .args(["-y", "-ss", "1.0", "-i"])
        .arg(path)
        .args(["-frames:v", "1", "-vf", "scale=640:-2"])
        .arg(&tmp)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .ok()?;
    let img = if status.success() {
        std::fs::read(&tmp)
            .ok()
            .and_then(|bytes| cover_from_bytes(&bytes))
    } else {
        None
    };
    let _ = std::fs::remove_file(&tmp);
    img
}

/// Extrae una pista MP3 cacheada desde un contenedor de video para que Symphonia pueda decodificar y hacer seek sin cortes.
fn ensure_video_audio_cache(video_path: &Path) -> Option<PathBuf> {
    let cache_dir = dirs::data_local_dir()?
        .join("surco-local")
        .join("audio-cache");
    let _ = std::fs::create_dir_all(&cache_dir);

    let mut hash: u64 = 0xcbf29ce484222325;
    for b in video_path.to_string_lossy().as_bytes() {
        hash ^= *b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    let out_mp3 = cache_dir.join(format!("vid_{hash:016x}.mp3"));
    if out_mp3.is_file() {
        return Some(out_mp3);
    }

    let status = Command::new("ffmpeg")
        .args(["-y", "-i"])
        .arg(video_path)
        .args(["-vn", "-c:a", "libmp3lame", "-q:a", "2"])
        .arg(&out_mp3)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .ok()?;
    if status.success() && out_mp3.is_file() {
        Some(out_mp3)
    } else {
        None
    }
}

/// Busca archivos comunes de carátula dentro de la carpeta del archivo de audio.
fn find_folder_cover(audio_path: &Path) -> Option<CoverPayload> {
    let dir = audio_path.parent()?;
    const CANDIDATES: &[&str] = &[
        "cover.jpg",
        "cover.jpeg",
        "cover.png",
        "folder.jpg",
        "folder.png",
        "front.jpg",
        "front.png",
        "album.jpg",
        "album.png",
    ];
    for name in CANDIDATES {
        let candidate = dir.join(name);
        if candidate.is_file() {
            if let Ok(bytes) = std::fs::read(&candidate) {
                if let Some(cover) = cover_from_bytes(&bytes) {
                    return Some(cover);
                }
            }
        }
    }
    None
}

/// Lado máximo de una portada: basta para verla grande en pantallas de alta densidad.
const COVER_SIDE: u32 = 640;

/// Prepara una imagen (JPG/PNG/WEBP/BMP) como portada cuadrada.
pub fn cover_from_bytes(bytes: &[u8]) -> Option<CoverPayload> {
    let img = image::load_from_memory(bytes).ok()?;
    let side = img.width().min(img.height()).min(COVER_SIDE);
    // Un JPEG ya cuadrado, del tamaño justo y ligero se usa tal cual, sin perder calidad.
    let as_is = bytes.len() < 200_000
        && img.width() == side
        && img.height() == side
        && image::guess_format(bytes).is_ok_and(|f| f == ImageFormat::Jpeg);
    if as_is {
        return Some(CoverPayload {
            data_url: jpeg_data_url(bytes),
            dominant_color: compute_dominant_color(&img.to_rgb8()),
        });
    }
    encode_cover(&img.resize_to_fill(side, side, image::imageops::FilterType::Triangle).to_rgb8())
}

fn encode_cover(img: &RgbImage) -> Option<CoverPayload> {
    let mut jpeg = Vec::new();
    JpegEncoder::new_with_quality(&mut jpeg, 88).encode_image(img).ok()?;
    Some(CoverPayload {
        data_url: jpeg_data_url(&jpeg),
        dominant_color: compute_dominant_color(img),
    })
}

fn jpeg_data_url(jpeg: &[u8]) -> String {
    format!("data:image/jpeg;base64,{}", BASE64.encode(jpeg))
}

/// Agrupa las pistas en discos/álbumes ordenados alfabéticamente.
pub fn group_albums(tracks: &[Track]) -> Vec<AlbumGroup> {
    let mut map: BTreeMap<(String, String), AlbumGroup> = BTreeMap::new();
    for track in tracks {
        let artist = track.album_artist.as_ref().unwrap_or(&track.artist);
        let key = (track.album.to_lowercase(), artist.to_lowercase());
        let entry = map.entry(key).or_insert_with(|| AlbumGroup {
            name: track.album.clone(),
            artist: artist.clone(),
            year: track.year,
            cover_key: track.cover_key.clone(),
            track_ids: Vec::new(),
            total_duration: 0.0,
        });
        entry.track_ids.push(track.id);
        entry.total_duration += track.duration_secs;
        if entry.year.is_none() {
            entry.year = track.year;
        }
    }
    map.into_values().collect()
}

/// Crea pistas de muestra locales neutras con portadas individuales, metadatos audiófilos y letras sincronizadas LRC.
pub fn create_demo_library() -> (Vec<Track>, Vec<Playlist>) {
    let tracks = vec![
        Track {
            id: 1,
            title: "Bruma de Medianoche".to_string(),
            artist: "Cuarteto Meridiano".to_string(),
            album: "Sesiones en Vinilo".to_string(),
            duration_secs: 214.0,
            track_number: Some(1),
            year: Some(2024),
            format: "FLAC".to_string(),
            path: None,
            demo_seed: Some(101),
            favorite: true,
            cover_key: "demo::t1".to_string(),
            genre: "Jazz Nocturno".to_string(),
            mood: "Nocturno".to_string(),
            video_path: None,
            sample_rate_hz: Some(96_000),
            bit_depth: Some(24),
            bitrate_kbps: Some(2840),
            lyrics: Some(
                "[00:00.00] Luces bajas sobre el estudio\n[00:14.00] La aguja encuentra el primer surco\n[00:32.00] Bruma de medianoche en cada acorde\n[00:54.00] El tiempo gira a treinta y tres por minuto\n[01:18.00] Entre sombras suaves respira el saxo\n[01:46.00] Cada nota queda suspendida en el cristal\n[02:18.00] Silencio cálido antes del final"
                    .to_string(),
            ),
            lyrics_es: None,
            album_artist: None,
        },
        Track {
            id: 2,
            title: "Luz sobre el Cristal".to_string(),
            artist: "Cuarteto Meridiano".to_string(),
            album: "Sesiones en Vinilo".to_string(),
            duration_secs: 189.0,
            track_number: Some(2),
            year: Some(2024),
            format: "FLAC".to_string(),
            path: None,
            demo_seed: Some(102),
            favorite: false,
            cover_key: "demo::t2".to_string(),
            genre: "Jazz Nocturno".to_string(),
            mood: "Nocturno".to_string(),
            video_path: None,
            sample_rate_hz: Some(96_000),
            bit_depth: Some(24),
            bitrate_kbps: Some(2710),
            lyrics: Some(
                "[00:00.00] Reflejos de plata cruzan la ventana\n[00:22.00] El contrabajo marca un pulso lento\n[00:48.00] Luz sobre el cristal de madrugada\n[01:20.00] Todo lo demás permanece quieto"
                    .to_string(),
            ),
            lyrics_es: None,
            album_artist: None,
        },
        Track {
            id: 3,
            title: "Lluvia en la Terraza".to_string(),
            artist: "Nora Valles".to_string(),
            album: "Cuaderno Analógico".to_string(),
            duration_secs: 242.0,
            track_number: Some(1),
            year: Some(2023),
            format: "MP3".to_string(),
            path: None,
            demo_seed: Some(203),
            favorite: true,
            cover_key: "demo::t3".to_string(),
            genre: "Lo-Fi Analógico".to_string(),
            mood: "Enfoque".to_string(),
            video_path: None,
            sample_rate_hz: Some(44_100),
            bit_depth: None,
            bitrate_kbps: Some(320),
            lyrics: Some(
                "[00:00.00] Gotas finas sobre el zinc\n[00:20.00] Hojas abiertas en el cuaderno\n[00:50.00] Lluvia en la terraza y café tibio\n[01:28.00] Cinta rodando sin apuro"
                    .to_string(),
            ),
            lyrics_es: None,
            album_artist: None,
        },
        Track {
            id: 4,
            title: "Eco del Estudio 4".to_string(),
            artist: "Nora Valles".to_string(),
            album: "Cuaderno Analógico".to_string(),
            duration_secs: 198.0,
            track_number: Some(2),
            year: Some(2023),
            format: "MP3".to_string(),
            path: None,
            demo_seed: Some(204),
            favorite: false,
            cover_key: "demo::t4".to_string(),
            genre: "Lo-Fi Analógico".to_string(),
            mood: "Enfoque".to_string(),
            video_path: None,
            sample_rate_hz: Some(44_100),
            bit_depth: None,
            bitrate_kbps: Some(320),
            lyrics: None,
            lyrics_es: None,
            album_artist: None,
        },
        Track {
            id: 5,
            title: "Horizonte de Cobre".to_string(),
            artist: "Trío Solsticio".to_string(),
            album: "Arquitectura del Silencio".to_string(),
            duration_secs: 268.0,
            track_number: Some(1),
            year: Some(2025),
            format: "WAV".to_string(),
            path: None,
            demo_seed: Some(305),
            favorite: true,
            cover_key: "demo::t5".to_string(),
            genre: "Ambient".to_string(),
            mood: "Nocturno".to_string(),
            video_path: None,
            sample_rate_hz: Some(48_000),
            bit_depth: Some(24),
            bitrate_kbps: Some(2304),
            lyrics: Some(
                "[00:00.00] Última franja naranja en la línea del cielo\n[00:35.00] Armónicos largos sobre madera resonante\n[01:15.00] Horizonte de cobre y calma absoluta"
                    .to_string(),
            ),
            lyrics_es: None,
            album_artist: None,
        },
        Track {
            id: 6,
            title: "Pausa en Fa Menor".to_string(),
            artist: "Trío Solsticio".to_string(),
            album: "Arquitectura del Silencio".to_string(),
            duration_secs: 205.0,
            track_number: Some(2),
            year: Some(2025),
            format: "WAV".to_string(),
            path: None,
            demo_seed: Some(306),
            favorite: false,
            cover_key: "demo::t6".to_string(),
            genre: "Ambient".to_string(),
            mood: "Enfoque".to_string(),
            video_path: None,
            sample_rate_hz: Some(48_000),
            bit_depth: Some(24),
            bitrate_kbps: Some(2304),
            lyrics: None,
            lyrics_es: None,
            album_artist: None,
        },
        Track {
            id: 7,
            title: "Cinta Magnética No. 7".to_string(),
            artist: "Taller Acústico".to_string(),
            album: "Archivo de Cinta".to_string(),
            duration_secs: 176.0,
            track_number: Some(1),
            year: Some(2022),
            format: "OGG".to_string(),
            path: None,
            demo_seed: Some(407),
            favorite: false,
            cover_key: "demo::t7".to_string(),
            genre: "Electrónica de Cinta".to_string(),
            mood: "Enfoque".to_string(),
            video_path: None,
            sample_rate_hz: Some(48_000),
            bit_depth: None,
            bitrate_kbps: Some(256),
            lyrics: None,
            lyrics_es: None,
            album_artist: None,
        },
        Track {
            id: 8,
            title: "Cierre Nocturno".to_string(),
            artist: "Taller Acústico".to_string(),
            album: "Archivo de Cinta".to_string(),
            duration_secs: 229.0,
            track_number: Some(2),
            year: Some(2022),
            format: "M4A".to_string(),
            path: None,
            demo_seed: Some(408),
            favorite: true,
            cover_key: "demo::t8".to_string(),
            genre: "Electrónica de Cinta".to_string(),
            mood: "Nocturno".to_string(),
            video_path: None,
            sample_rate_hz: Some(44_100),
            bit_depth: None,
            bitrate_kbps: Some(256),
            lyrics: None,
            lyrics_es: None,
            album_artist: None,
        },
    ];

    let playlists = vec![
        Playlist {
            id: 1,
            name: "Escucha Nocturna".to_string(),
            track_ids: vec![1, 3, 5, 8],
        },
        Playlist {
            id: 2,
            name: "Enfoque Analógico".to_string(),
            track_ids: vec![2, 4, 6, 7],
        },
    ];

    (tracks, playlists)
}

/// Caché de carátulas codificadas en Data URL junto a su color dominante.
pub struct CoverStore {
    entries: HashMap<String, CoverPayload>,
}

impl Default for CoverStore {
    fn default() -> Self {
        Self::new()
    }
}

impl CoverStore {
    pub fn new() -> Self {
        Self {
            entries: HashMap::new(),
        }
    }

    /// Guarda una carátula real o personalizada.
    pub fn insert(&mut self, key: String, cover: CoverPayload) {
        self.entries.insert(key, cover);
    }

    /// Elimina una entrada de la caché (útil al restaurar una portada personalizada).
    pub fn remove(&mut self, key: &str) {
        self.entries.remove(key);
    }

    /// Carga primero las carátulas personalizadas elegidas por el usuario para pistas, álbumes o playlists.
    pub fn warm_custom_covers(&mut self, custom: &HashMap<String, PathBuf>) {
        for (key, path) in custom {
            if !path.is_file() {
                continue;
            }
            if let Ok(bytes) = std::fs::read(path) {
                if let Some(cover) = cover_from_bytes(&bytes) {
                    self.insert(key.clone(), cover);
                }
            }
        }
    }

    /// Devuelve la carátula de esa clave; si no tiene, le pone una de fábrica.
    pub fn ensure_cover(&mut self, key: &str) -> CoverPayload {
        if let Some(payload) = self.entries.get(key) {
            return payload.clone();
        }
        let payload = stock_cover(key);
        self.entries.insert(key.to_string(), payload.clone());
        payload
    }

    /// Devuelve un mapa completo con todas las carátulas referenciadas por pistas y playlists.
    pub fn collect_all(
        &mut self,
        tracks: &[Track],
        playlists: &[Playlist],
    ) -> HashMap<String, CoverPayload> {
        let mut out = HashMap::new();
        for t in tracks {
            if !out.contains_key(&t.cover_key) {
                out.insert(t.cover_key.clone(), self.ensure_cover(&t.cover_key));
            }
        }
        for pl in playlists {
            let pl_key = format!("playlist::{}", pl.id);
            if self.entries.contains_key(&pl_key) {
                out.insert(pl_key.clone(), self.ensure_cover(&pl_key));
            }
        }
        out
    }

    /// Carga carátulas de pistas reales guardadas en el estado persistido al iniciar la app.
    pub fn warm_from_disk(&mut self, tracks: &[Track]) {
        for track in tracks {
            if self.entries.contains_key(&track.cover_key) {
                continue;
            }
            let Some(path) = &track.path else {
                continue;
            };
            if !path.is_file() {
                continue;
            }
            if let Ok(tagged) = Probe::open(path).and_then(|p| p.read()) {
                let tag = tagged.primary_tag().or_else(|| tagged.first_tag());
                if let Some(pic) = tag.and_then(|t| t.pictures().first()) {
                    if let Some(cover) = cover_from_bytes(pic.data()) {
                        self.insert(track.cover_key.clone(), cover);
                        continue;
                    }
                }
            }
            if let Some(cover) = find_folder_cover(path) {
                self.insert(track.cover_key.clone(), cover);
            }
        }
    }
}

/// Calcula un color promedio saturado representativo de la carátula.
pub fn compute_dominant_color(img: &RgbImage) -> [u8; 3] {
    let mut r_sum = 0.0f64;
    let mut g_sum = 0.0f64;
    let mut b_sum = 0.0f64;
    let mut weight_sum = 0.0f64;

    for (idx, px) in img.pixels().enumerate() {
        if idx % 7 != 0 {
            continue;
        }
        let r = px[0] as f64;
        let g = px[1] as f64;
        let b = px[2] as f64;
        let max_c = r.max(g).max(b);
        let min_c = r.min(g).min(b);
        let sat = if max_c > 1.0 {
            (max_c - min_c) / max_c
        } else {
            0.0
        };
        let weight = 0.25 + sat * 2.0;
        r_sum += r * weight;
        g_sum += g * weight;
        b_sum += b * weight;
        weight_sum += weight;
    }

    if weight_sum <= 0.0 {
        return [90, 140, 170];
    }
    [
        (r_sum / weight_sum).clamp(0.0, 255.0) as u8,
        (g_sum / weight_sum).clamp(0.0, 255.0) as u8,
        (b_sum / weight_sum).clamp(0.0, 255.0) as u8,
    ]
}

/// Portadas de fábrica: los nombres de `public/portadas` y su color. Las ocho primeras son, en orden,
/// las de las canciones de ejemplo; todas sirven para las canciones que no traen imagen.
pub static STOCK_COVERS: LazyLock<Vec<(String, [u8; 3])>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../src/portadas.json")).expect("portadas.json válido")
});

/// Portada de fábrica que le toca a una clave: siempre la misma.
fn stock_cover(key: &str) -> CoverPayload {
    let demo = key.strip_prefix("demo::t").and_then(|n| n.parse::<usize>().ok());
    let pick = demo.map_or_else(
        || {
            let mut hasher = DefaultHasher::new();
            key.hash(&mut hasher);
            hasher.finish() as usize
        },
        |n| n.saturating_sub(1),
    );
    let (name, color) = &STOCK_COVERS[pick % STOCK_COVERS.len()];
    CoverPayload {
        data_url: format!("/portadas/{name}.jpg"),
        dominant_color: *color,
    }
}
