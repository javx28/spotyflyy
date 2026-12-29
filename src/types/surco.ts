// Tipos TypeScript alineados con los modelos y DTOs serializados por el backend Rust/Tauri.

export type VinylMaterial =
  | 'ClassicBlack'
  | 'Translucent'
  | 'Colored'
  | 'PictureDisc'
  | 'Splatter'
  | 'Marble'
  | 'GoldEdition'
  | 'Holographic';

export type UiMode = 'Translucent' | 'DarkOpaque';

export type RepeatMode = 'Off' | 'All' | 'One';

export type ShuffleMode = 'Off' | 'Random' | 'Thematic';

export type LibraryFilter = 'All' | 'Playlists' | 'Albums';

export type RightTab = 'NowPlaying' | 'VinylEditor' | 'InterfaceStyle';

export type StageViewMode =
  | 'Cover'
  | 'Vinyl'
  | 'Lyrics'
  | 'Card'
  | 'Sticker'
  | 'Karaoke'
  | 'Word'
  | 'Typewriter'
  | 'Blocks'
  | 'Video';

export type SortBy = 'Title' | 'Artist' | 'Album' | 'Duration';

export type MainView =
  | { kind: 'AllSongs' }
  | { kind: 'Favorites' }
  | { kind: 'Albums' }
  | { kind: 'AlbumDetail'; album: string; artist: string }
  | { kind: 'PlaylistDetail'; playlistId: number };

export interface Track {
  id: number;
  title: string;
  artist: string;
  album: string;
  duration_secs: number;
  track_number: number | null;
  year: number | null;
  format: string;
  path: string | null;
  demo_seed: number | null;
  favorite: boolean;
  cover_key: string;
  genre: string;
  mood: string;
  video_path: string | null;
  sample_rate_hz: number | null;
  bit_depth: number | null;
  bitrate_kbps: number | null;
  lyrics: string | null;
  /** La misma letra en español; igual a `lyrics` si ya lo estaba. Falta hasta que se pide. */
  lyrics_es?: string | null;
  /** Artista del disco entero; en las colaboraciones es distinto del de la canción. */
  album_artist?: string | null;
}

export interface TrackCoverUpdate {
  track: Track;
  covers: Record<string, CoverPayload>;
}

export interface Playlist {
  id: number;
  name: string;
  track_ids: number[];
}

export interface AlbumGroup {
  name: string;
  artist: string;
  year: number | null;
  cover_key: string;
  track_ids: number[];
  total_duration: number;
}

export interface CoverPayload {
  data_url: string;
  dominant_color: [number, number, number];
}

export interface VinylConfig {
  material: VinylMaterial;
  disc_color: [number, number, number];
  secondary_color: [number, number, number];
  disc_opacity: number;
  label_color: [number, number, number];
  label_use_cover: boolean;
  label_custom_text: string;
  label_size: number;
  groove_intensity: number;
  sheen_intensity: number;
  scale: number;
  show_tonearm: boolean;
  show_sleeve: boolean;
}

export interface AppearanceConfig {
  mode: UiMode;
  translucent_opacity: number;
  translucent_blur: number;
  translucent_tint: [number, number, number];
  window_transparency: boolean;
  opaque_bg: [number, number, number];
  accent_color: [number, number, number];
  panel_opacity: number;
}

export interface VisualPreset {
  name: string;
  builtin: boolean;
  appearance: AppearanceConfig;
}

export interface PlaybackSnapshot {
  current_track_id: number | null;
  is_playing: boolean;
  position_secs: number;
  duration_secs: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  shuffle_mode: ShuffleMode;
  active_theme: string | null;
  repeat: RepeatMode;
  queue: number[];
  has_error: boolean;
}

export interface BootstrapPayload {
  tracks: Track[];
  playlists: Playlist[];
  albums: AlbumGroup[];
  covers: Record<string, CoverPayload>;
  vinyl: VinylConfig;
  appearance: AppearanceConfig;
  builtin_presets: VisualPreset[];
  custom_presets: VisualPreset[];
  playback: PlaybackSnapshot;
  show_demos: boolean;
}

export interface ImportResult {
  added_count: number;
  message: string;
  tracks: Track[];
  playlists: Playlist[];
  albums: AlbumGroup[];
  covers: Record<string, CoverPayload>;
  playback: PlaybackSnapshot;
}

export interface ExportVideoResult {
  output_path: string;
  message: string;
}

/// Descarga en marcha en yt-media-engine, el transformador de YouTube.
export interface EngineJob {
  job_id: string;
  status: 'queued' | 'downloading' | 'processing' | 'review' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  stage: string | null;
  title: string | null;
  error: string | null;
  /** Aviso de una descarga que sí terminó, por ejemplo canciones que faltan. */
  note?: string | null;
}
