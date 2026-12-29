//! Modelos de datos compartidos, persistencia local en JSON y DTOs para la comunicación IPC con Tauri.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};

fn default_secondary_color() -> [u8; 3] {
    [216, 206, 190]
}

fn default_panel_opacity() -> f32 {
    1.0
}

fn default_genre() -> String {
    "Local".to_string()
}

/// Representa una pista musical almacenada localmente (o una pista de demostración local).
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Track {
    pub id: u64,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration_secs: f64,
    pub track_number: Option<u32>,
    pub year: Option<u32>,
    pub format: String,
    pub path: Option<PathBuf>,
    pub demo_seed: Option<u32>,
    pub favorite: bool,
    pub cover_key: String,
    #[serde(default = "default_genre")]
    pub genre: String,
    #[serde(default)]
    pub mood: String,
    #[serde(default)]
    pub video_path: Option<PathBuf>,
    #[serde(default)]
    pub sample_rate_hz: Option<u32>,
    #[serde(default)]
    pub bit_depth: Option<u8>,
    #[serde(default)]
    pub bitrate_kbps: Option<u32>,
    #[serde(default)]
    pub lyrics: Option<String>,
    /// La misma letra en español (igual a `lyrics` si ya lo estaba). Vacía hasta que se pide.
    #[serde(default)]
    pub lyrics_es: Option<String>,
    /// Artista del disco entero; en las colaboraciones es distinto del de la canción.
    #[serde(default)]
    pub album_artist: Option<String>,
}

impl Track {
    /// Indica si la pista corresponde a una canción de demostración generada por el sintetizador.
    pub fn is_demo(&self) -> bool {
        self.path.is_none() && self.demo_seed.is_some()
    }
}

/// Formatea segundos en formato MM:SS.
#[allow(dead_code)]
pub fn format_time(secs: f64) -> String {
    let total = secs.max(0.0).round() as u64;
    let mins = total / 60;
    let rem = total % 60;
    format!("{mins}:{rem:02}")
}

/// Lista de reproducción creada y curada manualmente por el usuario.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Playlist {
    pub id: u64,
    pub name: String,
    pub track_ids: Vec<u64>,
}

/// Estilos visuales disponibles para el disco de vinilo.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum VinylMaterial {
    ClassicBlack,
    Translucent,
    Colored,
    PictureDisc,
    Splatter,
    Marble,
    GoldEdition,
    Holographic,
}

/// Configuración personalizable del disco de vinilo.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct VinylConfig {
    pub material: VinylMaterial,
    pub disc_color: [u8; 3],
    #[serde(default = "default_secondary_color")]
    pub secondary_color: [u8; 3],
    pub disc_opacity: f32,
    pub label_color: [u8; 3],
    pub label_use_cover: bool,
    pub label_custom_text: String,
    pub label_size: f32,
    pub groove_intensity: f32,
    pub sheen_intensity: f32,
    pub scale: f32,
    pub show_tonearm: bool,
    #[serde(default)]
    pub show_sleeve: bool,
}

impl Default for VinylConfig {
    fn default() -> Self {
        Self {
            material: VinylMaterial::ClassicBlack,
            disc_color: [116, 64, 62],
            secondary_color: default_secondary_color(),
            disc_opacity: 0.72,
            label_color: [184, 154, 112],
            label_use_cover: true,
            label_custom_text: String::new(),
            label_size: 0.34,
            groove_intensity: 0.72,
            sheen_intensity: 0.68,
            scale: 1.0,
            show_tonearm: true,
            show_sleeve: false,
        }
    }
}

/// Modo principal de apariencia de la interfaz.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum UiMode {
    Translucent,
    DarkOpaque,
}

/// Configuración de estética de la interfaz en tiempo real.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct AppearanceConfig {
    pub mode: UiMode,
    pub translucent_opacity: f32,
    pub translucent_blur: f32,
    pub translucent_tint: [u8; 3],
    pub window_transparency: bool,
    pub opaque_bg: [u8; 3],
    pub accent_color: [u8; 3],
    #[serde(default = "default_panel_opacity")]
    pub panel_opacity: f32,
}

impl Default for AppearanceConfig {
    fn default() -> Self {
        Self {
            mode: UiMode::DarkOpaque,
            translucent_opacity: 0.78,
            translucent_blur: 0.68,
            translucent_tint: [18, 22, 32],
            window_transparency: false,
            opaque_bg: [18, 18, 18],
            accent_color: [30, 215, 96],
            panel_opacity: 1.0,
        }
    }
}

/// Preset visual guardado (integrado o creado por el usuario).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct VisualPreset {
    pub name: String,
    pub builtin: bool,
    pub appearance: AppearanceConfig,
}

/// Modo de repetición de la cola de reproducción.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum RepeatMode {
    Off,
    All,
    One,
}

impl RepeatMode {
    /// Avanza al siguiente modo de repetición cíclicamente.
    pub fn next(self) -> Self {
        match self {
            RepeatMode::Off => RepeatMode::All,
            RepeatMode::All => RepeatMode::One,
            RepeatMode::One => RepeatMode::Off,
        }
    }
}

/// Modo de reproducción aleatoria (desactivado, libre o siguiendo temática local).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum ShuffleMode {
    #[default]
    Off,
    Random,
    Thematic,
}

impl ShuffleMode {
    /// Cicla entre Apagado -> Aleatorio libre -> Aleatorio temático.
    pub fn next(self) -> Self {
        match self {
            ShuffleMode::Off => ShuffleMode::Random,
            ShuffleMode::Random => ShuffleMode::Thematic,
            ShuffleMode::Thematic => ShuffleMode::Off,
        }
    }
}

/// Estado persistido en disco en el directorio de datos del usuario.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PersistedState {
    pub tracks: Vec<Track>,
    pub playlists: Vec<Playlist>,
    pub vinyl: VinylConfig,
    pub appearance: AppearanceConfig,
    pub custom_presets: Vec<VisualPreset>,
    pub volume: f32,
    pub show_demos: bool,
    pub next_id: u64,
    #[serde(default)]
    pub custom_covers: HashMap<String, PathBuf>,
}

impl Default for PersistedState {
    fn default() -> Self {
        Self {
            tracks: Vec::new(),
            playlists: Vec::new(),
            vinyl: VinylConfig::default(),
            appearance: crate::presets::initial_appearance(),
            custom_presets: Vec::new(),
            volume: 0.80,
            show_demos: true,
            next_id: 100,
            custom_covers: HashMap::new(),
        }
    }
}

impl PersistedState {
    /// Ruta del archivo de estado local dentro del perfil del usuario (`~/.local/share/surco-local/state.json`).
    pub fn state_path() -> Option<PathBuf> {
        dirs::data_local_dir().map(|d| d.join("surco-local").join("state.json"))
    }

    /// Carga el estado persistido si existe y es JSON válido.
    pub fn load() -> Option<Self> {
        Self::load_from(&Self::state_path()?)
    }

    fn load_from(path: &Path) -> Option<Self> {
        let data = std::fs::read(path).ok()?;
        let state = serde_json::from_slice(&data).ok();
        if state.is_none() {
            // Se aparta: el siguiente guardado escribiría una biblioteca vacía encima.
            let _ = std::fs::rename(path, path.with_extension("json.roto"));
        }
        state
    }

    /// Guarda el estado completo en disco en formato JSON legible.
    pub fn save(&self) {
        if let Some(path) = Self::state_path() {
            self.save_to(&path);
        }
    }

    /// Escribe al lado y luego renombra: un corte a medias no estropea la biblioteca guardada.
    fn save_to(&self, path: &Path) {
        if let Some(parent) = path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let Ok(json) = serde_json::to_string_pretty(self) else {
            return;
        };
        let partial = path.with_extension("json.nuevo");
        if std::fs::write(&partial, json).is_ok() {
            let _ = std::fs::rename(partial, path);
        }
    }
}

/// Información resumida de un álbum agrupado a partir de la biblioteca local.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AlbumGroup {
    pub name: String,
    pub artist: String,
    pub year: Option<u32>,
    pub cover_key: String,
    pub track_ids: Vec<u64>,
    pub total_duration: f64,
}

/// Carátula serializada hacia el frontend como Data URI PNG junto a su color dominante.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CoverPayload {
    pub data_url: String,
    pub dominant_color: [u8; 3],
}

/// Instantánea en vivo de la reproducción enviada por eventos y comandos al frontend.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PlaybackSnapshot {
    pub current_track_id: Option<u64>,
    pub is_playing: bool,
    pub position_secs: f64,
    pub duration_secs: f64,
    pub volume: f32,
    pub muted: bool,
    pub shuffle: bool,
    pub shuffle_mode: ShuffleMode,
    pub active_theme: Option<String>,
    pub repeat: RepeatMode,
    pub queue: Vec<u64>,
    pub has_error: bool,
}

/// Carga inicial completa enviada al frontend al arrancar la aplicación.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct BootstrapPayload {
    pub tracks: Vec<Track>,
    pub playlists: Vec<Playlist>,
    pub albums: Vec<AlbumGroup>,
    pub covers: HashMap<String, CoverPayload>,
    pub vinyl: VinylConfig,
    pub appearance: AppearanceConfig,
    pub builtin_presets: Vec<VisualPreset>,
    pub custom_presets: Vec<VisualPreset>,
    pub playback: PlaybackSnapshot,
    pub show_demos: bool,
}

/// Respuesta al importar archivos o carpetas locales.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ImportResult {
    pub added_count: usize,
    pub message: String,
    pub tracks: Vec<Track>,
    pub playlists: Vec<Playlist>,
    pub albums: Vec<AlbumGroup>,
    pub covers: HashMap<String, CoverPayload>,
    pub playback: PlaybackSnapshot,
}

/// Resultado de exportar una canción con video o vinilo animado a MP4.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ExportVideoResult {
    pub output_path: String,
    pub message: String,
}

/// Respuesta al cambiar la portada individual de una canción.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct TrackCoverUpdate {
    pub track: Track,
    pub covers: HashMap<String, CoverPayload>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn guarda_entera_y_aparta_un_archivo_roto() {
        let dir = std::env::temp_dir().join(format!("surco-estado-{}", std::process::id()));
        let path = dir.join("state.json");
        let state = PersistedState { next_id: 321, ..Default::default() };
        state.save_to(&path);
        assert_eq!(PersistedState::load_from(&path).unwrap().next_id, 321);

        std::fs::write(&path, "{\"tracks\": [").unwrap();
        assert!(PersistedState::load_from(&path).is_none());
        assert!(!path.exists() && dir.join("state.json.roto").is_file());
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
