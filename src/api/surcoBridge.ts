// Puente IPC entre React y el backend Rust/Tauri con modo de respaldo web para vista previa y QA.

import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type {
  AppearanceConfig,
  BootstrapPayload,
  CoverPayload,
  EngineJob,
  ExportVideoResult,
  ImportResult,
  PlaybackSnapshot,
  Playlist,
  ShuffleMode,
  Track,
  TrackCoverUpdate,
  VinylConfig,
  VinylMaterial,
  VisualPreset,
} from '../types/surco';
import {
  defaultAppearanceConfig,
  defaultVinylConfig,
  stockCover,
  groupAlbumsFromTracks,
} from '../utils/format';

export const isTauriEnv = (): boolean =>
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

interface MockMemory {
  tracks: Track[];
  playlists: Playlist[];
  covers: Record<string, CoverPayload>;
  mockVideoUrls: Record<number, string>;
  vinyl: VinylConfig;
  appearance: AppearanceConfig;
  builtin_presets: VisualPreset[];
  custom_presets: VisualPreset[];
  playback: PlaybackSnapshot;
  nextId: number;
  timerId: number | null;
  tickListeners: Set<(s: PlaybackSnapshot) => void>;
}

let mockState: MockMemory | null = null;

function createMockMemory(): MockMemory {
  const tracks: Track[] = [
    {
      id: 1,
      title: 'Bruma de Medianoche',
      artist: 'Cuarteto Meridiano',
      album: 'Sesiones en Vinilo',
      duration_secs: 214,
      track_number: 1,
      year: 2024,
      format: 'FLAC',
      path: null,
      demo_seed: 101,
      favorite: true,
      cover_key: 'demo::t1',
      genre: 'Jazz Nocturno',
      mood: 'Nocturno',
      video_path: null,
      sample_rate_hz: 96000,
      bit_depth: 24,
      bitrate_kbps: 2840,
      lyrics:
        '[00:00.00] Luces bajas sobre el estudio\n[00:14.00] La aguja encuentra el primer surco\n[00:32.00] Bruma de medianoche en cada acorde\n[00:54.00] El tiempo gira a treinta y tres por minuto\n[01:18.00] Entre sombras suaves respira el saxo\n[01:46.00] Cada nota queda suspendida en el cristal\n[02:18.00] Silencio cálido antes del final',
    },
    {
      id: 2,
      title: 'Luz sobre el Cristal',
      artist: 'Cuarteto Meridiano',
      album: 'Sesiones en Vinilo',
      duration_secs: 189,
      track_number: 2,
      year: 2024,
      format: 'FLAC',
      path: null,
      demo_seed: 102,
      favorite: false,
      cover_key: 'demo::t2',
      genre: 'Jazz Nocturno',
      mood: 'Nocturno',
      video_path: null,
      sample_rate_hz: 96000,
      bit_depth: 24,
      bitrate_kbps: 2710,
      lyrics:
        '[00:00.00] Reflejos de plata cruzan la ventana\n[00:22.00] El contrabajo marca un pulso lento\n[00:48.00] Luz sobre el cristal de madrugada\n[01:20.00] Todo lo demás permanece quieto',
    },
    {
      id: 3,
      title: 'Lluvia en la Terraza',
      artist: 'Nora Valles',
      album: 'Cuaderno Analógico',
      duration_secs: 242,
      track_number: 1,
      year: 2023,
      format: 'MP3',
      path: null,
      demo_seed: 203,
      favorite: true,
      cover_key: 'demo::t3',
      genre: 'Lo-Fi Analógico',
      mood: 'Enfoque',
      video_path: null,
      sample_rate_hz: 44100,
      bit_depth: null,
      bitrate_kbps: 320,
      lyrics:
        '[00:00.00] Gotas finas sobre el zinc\n[00:20.00] Hojas abiertas en el cuaderno\n[00:50.00] Lluvia en la terraza y café tibio\n[01:28.00] Cinta rodando sin apuro',
    },
    {
      id: 4,
      title: 'Eco del Estudio 4',
      artist: 'Nora Valles',
      album: 'Cuaderno Analógico',
      duration_secs: 198,
      track_number: 2,
      year: 2023,
      format: 'MP3',
      path: null,
      demo_seed: 204,
      favorite: false,
      cover_key: 'demo::t4',
      genre: 'Lo-Fi Analógico',
      mood: 'Enfoque',
      video_path: null,
      sample_rate_hz: 44100,
      bit_depth: null,
      bitrate_kbps: 320,
      lyrics: null,
    },
    {
      id: 5,
      title: 'Horizonte de Cobre',
      artist: 'Trío Solsticio',
      album: 'Arquitectura del Silencio',
      duration_secs: 268,
      track_number: 1,
      year: 2025,
      format: 'WAV',
      path: null,
      demo_seed: 305,
      favorite: true,
      cover_key: 'demo::t5',
      genre: 'Ambient',
      mood: 'Nocturno',
      video_path: null,
      sample_rate_hz: 48000,
      bit_depth: 24,
      bitrate_kbps: 2304,
      lyrics:
        '[00:00.00] Última franja naranja en la línea del cielo\n[00:35.00] Armónicos largos sobre madera resonante\n[01:15.00] Horizonte de cobre y calma absoluta',
    },
    {
      id: 6,
      title: 'Pausa en Fa Menor',
      artist: 'Trío Solsticio',
      album: 'Arquitectura del Silencio',
      duration_secs: 205,
      track_number: 2,
      year: 2025,
      format: 'WAV',
      path: null,
      demo_seed: 306,
      favorite: false,
      cover_key: 'demo::t6',
      genre: 'Ambient',
      mood: 'Enfoque',
      video_path: null,
      sample_rate_hz: 48000,
      bit_depth: 24,
      bitrate_kbps: 2304,
      lyrics: null,
    },
    {
      id: 7,
      title: 'Cinta Magnética No. 7',
      artist: 'Taller Acústico',
      album: 'Archivo de Cinta',
      duration_secs: 176,
      track_number: 1,
      year: 2022,
      format: 'OGG',
      path: null,
      demo_seed: 407,
      favorite: false,
      cover_key: 'demo::t7',
      genre: 'Electrónica de Cinta',
      mood: 'Enfoque',
      video_path: null,
      sample_rate_hz: 48000,
      bit_depth: null,
      bitrate_kbps: 256,
      lyrics: null,
    },
    {
      id: 8,
      title: 'Cierre Nocturno',
      artist: 'Taller Acústico',
      album: 'Archivo de Cinta',
      duration_secs: 229,
      track_number: 2,
      year: 2022,
      format: 'M4A',
      path: null,
      demo_seed: 408,
      favorite: true,
      cover_key: 'demo::t8',
      genre: 'Electrónica de Cinta',
      mood: 'Nocturno',
      video_path: null,
      sample_rate_hz: 44100,
      bit_depth: null,
      bitrate_kbps: 256,
      lyrics: null,
    },
  ];

  const playlists: Playlist[] = [
    { id: 1, name: 'Escucha Nocturna', track_ids: [1, 3, 5, 8] },
    { id: 2, name: 'Enfoque Analógico', track_ids: [2, 4, 6, 7] },
  ];

  const covers: Record<string, CoverPayload> = {};
  for (const t of tracks) {
    if (!covers[t.cover_key]) {
      covers[t.cover_key] = stockCover(t.cover_key);
    }
  }

  const builtin_presets: VisualPreset[] = [
    { name: 'Spotify Clásico', builtin: true, appearance: defaultAppearanceConfig() },
    {
      name: 'Cristal Nocturno',
      builtin: true,
      appearance: {
        mode: 'Translucent',
        translucent_opacity: 0.74,
        translucent_blur: 0.72,
        translucent_tint: [30, 30, 32],
        window_transparency: false,
        opaque_bg: [18, 18, 18],
        accent_color: [30, 215, 96],
        panel_opacity: 0.74,
      },
    },
    {
      name: 'Vino y Terciopelo',
      builtin: true,
      appearance: {
        mode: 'DarkOpaque',
        translucent_opacity: 0.8,
        translucent_blur: 0.65,
        translucent_tint: [34, 16, 24],
        window_transparency: false,
        opaque_bg: [27, 16, 21],
        accent_color: [244, 63, 94],
        panel_opacity: 1.0,
      },
    },
    {
      name: 'Ciber Cian',
      builtin: true,
      appearance: {
        mode: 'Translucent',
        translucent_opacity: 0.72,
        translucent_blur: 0.82,
        translucent_tint: [13, 27, 42],
        window_transparency: false,
        opaque_bg: [13, 22, 34],
        accent_color: [56, 189, 248],
        panel_opacity: 0.72,
      },
    },
    {
      name: 'Ámbar Analógico',
      builtin: true,
      appearance: {
        mode: 'Translucent',
        translucent_opacity: 0.78,
        translucent_blur: 0.64,
        translucent_tint: [36, 26, 21],
        window_transparency: false,
        opaque_bg: [24, 18, 15],
        accent_color: [245, 158, 11],
        panel_opacity: 0.78,
      },
    },
    {
      name: 'Amatista Loft',
      builtin: true,
      appearance: {
        mode: 'DarkOpaque',
        translucent_opacity: 0.78,
        translucent_blur: 0.7,
        translucent_tint: [26, 20, 40],
        window_transparency: false,
        opaque_bg: [22, 18, 33],
        accent_color: [168, 85, 247],
        panel_opacity: 1.0,
      },
    },
    {
      name: 'Hielo Transparente',
      builtin: true,
      appearance: {
        mode: 'Translucent',
        translucent_opacity: 0.56,
        translucent_blur: 0.9,
        translucent_tint: [24, 36, 51],
        window_transparency: true,
        opaque_bg: [18, 26, 36],
        accent_color: [96, 165, 250],
        panel_opacity: 0.56,
      },
    },
    {
      name: 'OLED Monocromo',
      builtin: true,
      appearance: {
        mode: 'DarkOpaque',
        translucent_opacity: 0.78,
        translucent_blur: 0.6,
        translucent_tint: [12, 12, 16],
        window_transparency: false,
        opaque_bg: [8, 8, 10],
        accent_color: [244, 244, 245],
        panel_opacity: 1.0,
      },
    },
  ];

  const params = new URLSearchParams(window.location.search);
  const startPlaying = params.get('playing') === '1';
  const modeParam = params.get('mode');
  const appearance =
    modeParam === 'translucent'
      ? { ...builtin_presets[3].appearance }
      : modeParam === 'transparent'
        ? { ...builtin_presets[6].appearance }
        : { ...builtin_presets[1].appearance };

  const vinylParam = params.get('vinyl');
  const vinyl = defaultVinylConfig();
  const vinylMap: Record<string, VinylMaterial> = {
    picture: 'PictureDisc',
    translucent: 'Translucent',
    colored: 'Colored',
    splatter: 'Splatter',
    marble: 'Marble',
    gold: 'GoldEdition',
    holographic: 'Holographic',
  };
  if (vinylParam && vinylMap[vinylParam]) {
    vinyl.material = vinylMap[vinylParam];
    if (vinylParam === 'splatter' || vinylParam === 'marble') {
      vinyl.show_sleeve = true;
    }
  }

  const shuffleParam = params.get('shuffle');
  const shuffle_mode: ShuffleMode =
    shuffleParam === 'thematic'
      ? 'Thematic'
      : shuffleParam === 'random'
        ? 'Random'
        : 'Off';

  const mem: MockMemory = {
    tracks,
    playlists,
    covers,
    mockVideoUrls: {},
    vinyl,
    appearance,
    builtin_presets,
    custom_presets: [],
    playback: {
      current_track_id: 1,
      is_playing: startPlaying,
      position_secs: startPlaying ? 80 : 0,
      duration_secs: 214,
      volume: 0.8,
      muted: false,
      shuffle: shuffle_mode !== 'Off',
      shuffle_mode,
      active_theme: tracks[0].genre,
      repeat: 'All',
      queue: tracks.map((t) => t.id),
      has_error: false,
    },
    nextId: 100,
    timerId: null,
    tickListeners: new Set(),
  };

  mem.timerId = window.setInterval(() => {
    if (!mem.playback.is_playing) return;
    mem.playback = {
      ...mem.playback,
      position_secs:
        mem.playback.position_secs + 0.2 >= mem.playback.duration_secs
          ? 0
          : mem.playback.position_secs + 0.2,
    };
    mem.tickListeners.forEach((cb) => cb({ ...mem.playback }));
  }, 200);

  return mem;
}

function getMock(): MockMemory {
  if (!mockState) {
    mockState = createMockMemory();
  }
  return mockState;
}

function pickBrowserFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}

// -----------------------------------------------------------------------------
// API unificada para componentes React
// -----------------------------------------------------------------------------
export const surcoBridge = {
  getVideoUrl(track: Track | null): string | null {
    if (!track?.video_path) return null;
    if (isTauriEnv()) {
      return `surcomedia://localhost/video/${track.id}`;
    }
    return getMock().mockVideoUrls[track.id] ?? track.video_path;
  },

  async getBootstrap(): Promise<BootstrapPayload> {
    if (isTauriEnv()) {
      return invoke<BootstrapPayload>('get_bootstrap');
    }
    const m = getMock();
    return {
      tracks: [...m.tracks],
      playlists: [...m.playlists],
      albums: groupAlbumsFromTracks(m.tracks),
      covers: { ...m.covers },
      vinyl: { ...m.vinyl },
      appearance: { ...m.appearance },
      builtin_presets: [...m.builtin_presets],
      custom_presets: [...m.custom_presets],
      playback: { ...m.playback },
      show_demos: true,
    };
  },

  async setCompactMode(compact: boolean): Promise<void> {
    if (isTauriEnv()) {
      await invoke('set_compact_mode', { compact });
    }
  },

  async setAlwaysOnTop(pinned: boolean): Promise<boolean> {
    if (isTauriEnv()) {
      return invoke<boolean>('set_always_on_top', { pinned });
    }
    return pinned;
  },

  async playTrack(trackId: number, queue?: number[]): Promise<PlaybackSnapshot> {
    if (isTauriEnv()) {
      return invoke<PlaybackSnapshot>('play_track', { trackId, queue: queue ?? null });
    }
    const m = getMock();
    const tr = m.tracks.find((t) => t.id === trackId);
    if (tr) {
      m.playback = {
        ...m.playback,
        current_track_id: tr.id,
        is_playing: true,
        position_secs: 0,
        duration_secs: tr.duration_secs,
        active_theme: tr.genre || tr.mood || null,
        queue: queue && queue.length > 0 ? queue : m.playback.queue,
      };
    }
    return { ...m.playback };
  },

  async togglePlayPause(): Promise<PlaybackSnapshot> {
    if (isTauriEnv()) {
      return invoke<PlaybackSnapshot>('toggle_play_pause');
    }
    const m = getMock();
    m.playback = { ...m.playback, is_playing: !m.playback.is_playing };
    return { ...m.playback };
  },

  async playNext(): Promise<PlaybackSnapshot> {
    if (isTauriEnv()) {
      return invoke<PlaybackSnapshot>('play_next');
    }
    const m = getMock();
    const idx = m.playback.queue.indexOf(m.playback.current_track_id ?? -1);
    const nextIdx = (idx + 1) % Math.max(1, m.playback.queue.length);
    const nextId = m.playback.queue[nextIdx];
    const tr = m.tracks.find((t) => t.id === nextId);
    if (tr) {
      m.playback = {
        ...m.playback,
        current_track_id: tr.id,
        is_playing: true,
        position_secs: 0,
        duration_secs: tr.duration_secs,
        active_theme: tr.genre || tr.mood || null,
      };
    }
    return { ...m.playback };
  },

  async playPrev(): Promise<PlaybackSnapshot> {
    if (isTauriEnv()) {
      return invoke<PlaybackSnapshot>('play_prev');
    }
    const m = getMock();
    const idx = m.playback.queue.indexOf(m.playback.current_track_id ?? -1);
    const prevIdx =
      idx > 0 ? idx - 1 : Math.max(0, m.playback.queue.length - 1);
    const prevId = m.playback.queue[prevIdx];
    const tr = m.tracks.find((t) => t.id === prevId);
    if (tr) {
      m.playback = {
        ...m.playback,
        current_track_id: tr.id,
        is_playing: true,
        position_secs: 0,
        duration_secs: tr.duration_secs,
        active_theme: tr.genre || tr.mood || null,
      };
    }
    return { ...m.playback };
  },

  async seekTo(seconds: number): Promise<PlaybackSnapshot> {
    if (isTauriEnv()) {
      return invoke<PlaybackSnapshot>('seek_to', { seconds });
    }
    const m = getMock();
    m.playback = {
      ...m.playback,
      position_secs: Math.max(0, Math.min(seconds, m.playback.duration_secs)),
    };
    return { ...m.playback };
  },

  async setVolume(volume: number): Promise<PlaybackSnapshot> {
    if (isTauriEnv()) {
      return invoke<PlaybackSnapshot>('set_volume', { volume });
    }
    const m = getMock();
    m.playback = {
      ...m.playback,
      volume,
      muted: volume > 0 ? false : m.playback.muted,
    };
    return { ...m.playback };
  },

  async setMuted(muted: boolean): Promise<PlaybackSnapshot> {
    if (isTauriEnv()) {
      return invoke<PlaybackSnapshot>('set_muted', { muted });
    }
    const m = getMock();
    m.playback = { ...m.playback, muted };
    return { ...m.playback };
  },

  async cycleShuffleMode(): Promise<PlaybackSnapshot> {
    if (isTauriEnv()) {
      return invoke<PlaybackSnapshot>('cycle_shuffle_mode');
    }
    const m = getMock();
    const next: ShuffleMode =
      m.playback.shuffle_mode === 'Off'
        ? 'Random'
        : m.playback.shuffle_mode === 'Random'
          ? 'Thematic'
          : 'Off';
    m.playback = {
      ...m.playback,
      shuffle_mode: next,
      shuffle: next !== 'Off',
    };
    return { ...m.playback };
  },

  async cycleRepeat(): Promise<PlaybackSnapshot> {
    if (isTauriEnv()) {
      return invoke<PlaybackSnapshot>('cycle_repeat');
    }
    const m = getMock();
    const next =
      m.playback.repeat === 'Off'
        ? 'All'
        : m.playback.repeat === 'All'
          ? 'One'
          : 'Off';
    m.playback = { ...m.playback, repeat: next };
    return { ...m.playback };
  },

  async toggleFavorite(trackId: number): Promise<Track | null> {
    if (isTauriEnv()) {
      return invoke<Track | null>('toggle_favorite', { trackId });
    }
    const m = getMock();
    const tr = m.tracks.find((t) => t.id === trackId);
    if (!tr) return null;
    tr.favorite = !tr.favorite;
    return { ...tr };
  },

  async createPlaylist(name: string): Promise<Playlist[]> {
    if (isTauriEnv()) {
      return invoke<Playlist[]>('create_playlist', { name });
    }
    const m = getMock();
    const trimmed = name.trim();
    if (trimmed) {
      m.playlists.push({ id: m.nextId++, name: trimmed, track_ids: [] });
    }
    return [...m.playlists];
  },

  async renamePlaylist(playlistId: number, name: string): Promise<Playlist[]> {
    if (isTauriEnv()) {
      return invoke<Playlist[]>('rename_playlist', { playlistId, name });
    }
    const m = getMock();
    m.playlists = m.playlists.map((p) => (p.id === playlistId ? { ...p, name: name.trim() } : p));
    return [...m.playlists];
  },

  async deletePlaylist(playlistId: number): Promise<Playlist[]> {
    if (isTauriEnv()) {
      return invoke<Playlist[]>('delete_playlist', { playlistId });
    }
    const m = getMock();
    m.playlists = m.playlists.filter((p) => p.id !== playlistId);
    return [...m.playlists];
  },

  async addTrackToPlaylist(playlistId: number, trackId: number): Promise<Playlist[]> {
    if (isTauriEnv()) {
      return invoke<Playlist[]>('add_track_to_playlist', { playlistId, trackId });
    }
    const m = getMock();
    const pl = m.playlists.find((p) => p.id === playlistId);
    if (pl && !pl.track_ids.includes(trackId)) {
      pl.track_ids.push(trackId);
    }
    return [...m.playlists];
  },

  async removeTrackFromPlaylist(playlistId: number, trackId: number): Promise<Playlist[]> {
    if (isTauriEnv()) {
      return invoke<Playlist[]>('remove_track_from_playlist', { playlistId, trackId });
    }
    const m = getMock();
    const pl = m.playlists.find((p) => p.id === playlistId);
    if (pl) {
      pl.track_ids = pl.track_ids.filter((id) => id !== trackId);
    }
    return [...m.playlists];
  },

  async deleteTrack(trackId: number): Promise<ImportResult> {
    if (isTauriEnv()) {
      return invoke<ImportResult>('delete_track', { trackId });
    }
    const m = getMock();
    m.tracks = m.tracks.filter((t) => t.id !== trackId);
    m.playlists.forEach((p) => {
      p.track_ids = p.track_ids.filter((id) => id !== trackId);
    });
    return {
      added_count: 0,
      message: 'Canción quitada de tu biblioteca',
      tracks: [...m.tracks],
      playlists: [...m.playlists],
      albums: groupAlbumsFromTracks(m.tracks),
      covers: { ...m.covers },
      playback: { ...m.playback },
    };
  },

  async importFilesDialog(): Promise<ImportResult | null> {
    if (isTauriEnv()) {
      return invoke<ImportResult | null>('import_files_dialog');
    }
    return null;
  },

  async importFolderDialog(): Promise<ImportResult | null> {
    if (isTauriEnv()) {
      return invoke<ImportResult | null>('import_folder_dialog');
    }
    return null;
  },

  async engineAdd(url: string, video: boolean, name: string): Promise<EngineJob> {
    if (!isTauriEnv()) throw 'Solo funciona en la app instalada.';
    return invoke<EngineJob>('engine_add', { url, video, name });
  },

  async engineStatus(jobId: string): Promise<EngineJob | null> {
    return isTauriEnv() ? invoke<EngineJob | null>('engine_status', { jobId }) : null;
  },

  async engineRemove(jobId: string): Promise<void> {
    if (isTauriEnv()) await invoke('engine_remove', { jobId });
  },

  async engineImport(jobId: string): Promise<ImportResult> {
    return invoke<ImportResult>('engine_import', { jobId });
  },

  async pickCoverImage(coverKey: string): Promise<Record<string, CoverPayload> | null> {
    if (isTauriEnv()) {
      return invoke<Record<string, CoverPayload> | null>('pick_cover_image', { coverKey });
    }
    const file = await pickBrowserFile('image/*');
    if (!file) return null;
    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.readAsDataURL(file);
    });
    const m = getMock();
    m.covers[coverKey] = { data_url: dataUrl, dominant_color: [148, 112, 186] };
    return { ...m.covers };
  },

  async pickTrackCover(trackId: number): Promise<TrackCoverUpdate | null> {
    if (isTauriEnv()) {
      return invoke<TrackCoverUpdate | null>('pick_track_cover', { trackId });
    }
    const file = await pickBrowserFile('image/*');
    if (!file) return null;
    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.readAsDataURL(file);
    });
    const m = getMock();
    const tr = m.tracks.find((t) => t.id === trackId);
    if (!tr) return null;
    const key = `track::${trackId}`;
    tr.cover_key = key;
    m.covers[key] = { data_url: dataUrl, dominant_color: [148, 112, 186] };
    return { track: { ...tr }, covers: { ...m.covers } };
  },

  /// La portada original, o `null` si es una playlist: vuelve a usar la de su primera canción.
  async resetCoverImage(coverKey: string): Promise<CoverPayload | null> {
    if (isTauriEnv()) {
      return invoke<CoverPayload | null>('reset_cover_image', { coverKey });
    }
    if (coverKey.startsWith('playlist::')) return null;
    return stockCover(coverKey);
  },

  async pickTrackLyrics(trackId: number): Promise<Track | null> {
    if (isTauriEnv()) {
      return invoke<Track | null>('pick_track_lyrics', { trackId });
    }
    const file = await pickBrowserFile('.lrc,.txt,text/plain');
    if (!file) return null;
    const txt = await file.text();
    const m = getMock();
    const tr = m.tracks.find((t) => t.id === trackId);
    if (!tr) return null;
    tr.lyrics = txt.trim() || null;
    tr.lyrics_es = null;
    return { ...tr };
  },

  async updateTrackLyrics(trackId: number, lyrics: string | null): Promise<Track | null> {
    if (isTauriEnv()) {
      return invoke<Track | null>('update_track_lyrics', { trackId, lyrics });
    }
    const m = getMock();
    const tr = m.tracks.find((t) => t.id === trackId);
    if (!tr) return null;
    tr.lyrics = lyrics?.trim() || null;
    tr.lyrics_es = null;
    return { ...tr };
  },

  async translateTrackLyrics(trackId: number): Promise<Track> {
    if (isTauriEnv()) {
      return invoke<Track>('translate_track_lyrics', { trackId });
    }
    throw 'La traducción solo funciona en la app instalada.';
  },

  async pickTrackVideo(trackId: number): Promise<Track | null> {
    if (isTauriEnv()) {
      return invoke<Track | null>('pick_track_video', { trackId });
    }
    const file = await pickBrowserFile('video/*');
    if (!file) return null;
    const url = URL.createObjectURL(file);
    const m = getMock();
    m.mockVideoUrls[trackId] = url;
    const tr = m.tracks.find((t) => t.id === trackId);
    if (!tr) return null;
    tr.video_path = url;
    return { ...tr };
  },

  async clearTrackVideo(trackId: number): Promise<Track | null> {
    if (isTauriEnv()) {
      return invoke<Track | null>('clear_track_video', { trackId });
    }
    const m = getMock();
    delete m.mockVideoUrls[trackId];
    const tr = m.tracks.find((t) => t.id === trackId);
    if (!tr) return null;
    tr.video_path = null;
    return { ...tr };
  },

  async updateTrackTheme(trackId: number, genre: string, mood: string): Promise<Track | null> {
    if (isTauriEnv()) {
      return invoke<Track | null>('update_track_theme', { trackId, genre, mood });
    }
    const m = getMock();
    const tr = m.tracks.find((t) => t.id === trackId);
    if (!tr) return null;
    tr.genre = genre;
    tr.mood = mood;
    return { ...tr };
  },

  async exportTrackVideo(
    trackId: number,
    discPngBase64: string | null,
    dominantColor: [number, number, number]
  ): Promise<ExportVideoResult | null> {
    if (isTauriEnv()) {
      return invoke<ExportVideoResult | null>('export_track_video', {
        trackId,
        discPngBase64,
        dominantColor,
      });
    }
    return {
      output_path: 'export.mp4',
      message: 'La exportación a MP4 con FFmpeg está disponible en la aplicación de escritorio Tauri.',
    };
  },

  async updateVinylConfig(config: VinylConfig): Promise<VinylConfig> {
    if (isTauriEnv()) {
      return invoke<VinylConfig>('update_vinyl_config', { config });
    }
    const m = getMock();
    m.vinyl = { ...config };
    return { ...m.vinyl };
  },

  async resetVinylConfig(): Promise<VinylConfig> {
    if (isTauriEnv()) {
      return invoke<VinylConfig>('reset_vinyl_config');
    }
    const m = getMock();
    m.vinyl = defaultVinylConfig();
    return { ...m.vinyl };
  },

  async updateAppearanceConfig(config: AppearanceConfig): Promise<AppearanceConfig> {
    if (isTauriEnv()) {
      return invoke<AppearanceConfig>('update_appearance_config', { config });
    }
    const m = getMock();
    m.appearance = { ...config };
    return { ...m.appearance };
  },

  async resetAppearanceConfig(): Promise<AppearanceConfig> {
    if (isTauriEnv()) {
      return invoke<AppearanceConfig>('reset_appearance_config');
    }
    const m = getMock();
    m.appearance = { ...m.builtin_presets[1].appearance };
    return { ...m.appearance };
  },

  async saveCustomPreset(name: string, appearance: AppearanceConfig): Promise<VisualPreset[]> {
    if (isTauriEnv()) {
      return invoke<VisualPreset[]>('save_custom_preset', { name, appearance });
    }
    const m = getMock();
    const trimmed = name.trim();
    if (trimmed) {
      m.custom_presets = m.custom_presets.filter((p) => p.name !== trimmed);
      m.custom_presets.push({ name: trimmed, builtin: false, appearance: { ...appearance } });
    }
    return [...m.custom_presets];
  },

  async deleteCustomPreset(name: string): Promise<VisualPreset[]> {
    if (isTauriEnv()) {
      return invoke<VisualPreset[]>('delete_custom_preset', { name });
    }
    const m = getMock();
    m.custom_presets = m.custom_presets.filter((p) => p.name !== name);
    return [...m.custom_presets];
  },

  async subscribeEvents(handlers: {
    onPlaybackTick: (snapshot: PlaybackSnapshot) => void;
    onLibraryImported: (result: ImportResult) => void;
    onDragHoverChange: (hovering: boolean) => void;
  }): Promise<() => void> {
    if (!isTauriEnv()) {
      const m = getMock();
      m.tickListeners.add(handlers.onPlaybackTick);
      return () => {
        m.tickListeners.delete(handlers.onPlaybackTick);
      };
    }

    const unlisteners: UnlistenFn[] = [];
    unlisteners.push(
      await listen<PlaybackSnapshot>('surco://playback-tick', (e) => {
        handlers.onPlaybackTick(e.payload);
      })
    );
    unlisteners.push(
      await listen<ImportResult>('surco://library-imported', (e) => {
        handlers.onLibraryImported(e.payload);
      })
    );
    unlisteners.push(
      await listen('tauri://drag-enter', () => handlers.onDragHoverChange(true))
    );
    unlisteners.push(
      await listen('tauri://drag-leave', () => handlers.onDragHoverChange(false))
    );
    unlisteners.push(
      await listen('tauri://drag-drop', () => handlers.onDragHoverChange(false))
    );

    return () => {
      unlisteners.forEach((fn) => fn());
    };
  },
};
