// Componente raíz de Surco: coordina biblioteca local, portadas editables, aleatorio temático, vinilo/video y transparencia real.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { surcoBridge } from './api/surcoBridge';
import { AmbientBackdrop } from './components/AmbientBackdrop';
import { CompactPlayer } from './components/CompactPlayer';
import { LeftSidebar } from './components/LeftSidebar';
import { MainContent } from './components/MainContent';
import {
  AddToPlaylistModal,
  ConfirmModal,
  DropOverlay,
  FocusCanvasModal,
  LyricsModal,
  Toast,
} from './components/ModalsAndToast';
import { PlayerBar } from './components/PlayerBar';
import { RightPanel } from './components/RightPanel';
import {
  LYRIC_MODES,
  SongLyrics,
  SongStage,
  SongStylePicker,
  type LyricsLanguage,
  type SongTone,
} from './components/SongStage';
import { YouTubeImport } from './components/YouTubeImport';
import { TopBar } from './components/TopBar';
import type { VinylTurntableHandle } from './components/VinylTurntable';
import type {
  AlbumGroup,
  AppearanceConfig,
  CoverPayload,
  ImportResult,
  LibraryFilter,
  MainView,
  PlaybackSnapshot,
  Playlist,
  RightTab,
  SortBy,
  StageViewMode,
  Track,
  VinylConfig,
  VisualPreset,
} from './types/surco';
import {
  defaultAppearanceConfig,
  defaultVinylConfig,
  inAlbum,
  inkFor,
  rgbToHex,
  rgbTupleStr,
  shiftRgb,
} from './utils/format';

const STAGE_KEY = 'surco.songStyle';
const TONE_KEY = 'surco.songTone';
const SPANISH_KEY = 'surco.spanishLyrics';

/// Último estilo de canción que eligió el usuario.
const savedStage = () => (localStorage.getItem(STAGE_KEY) ?? 'Vinyl') as StageViewMode;

interface Nav {
  back: MainView[];
  view: MainView;
  forward: MainView[];
}

const HOME: MainView = { kind: 'AllSongs' };

export function App() {
  const [tracks, setTracks] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [albums, setAlbums] = useState<AlbumGroup[]>([]);
  const [covers, setCovers] = useState<Record<string, CoverPayload>>({});
  const [vinyl, setVinyl] = useState<VinylConfig>(defaultVinylConfig);
  const [appearance, setAppearance] = useState<AppearanceConfig>(defaultAppearanceConfig);
  const [builtinPresets, setBuiltinPresets] = useState<VisualPreset[]>([]);
  const [customPresets, setCustomPresets] = useState<VisualPreset[]>([]);
  const [playback, setPlayback] = useState<PlaybackSnapshot>({
    current_track_id: null,
    is_playing: false,
    position_secs: 0,
    duration_secs: 0,
    volume: 0.8,
    muted: false,
    shuffle: false,
    shuffle_mode: 'Off',
    active_theme: null,
    repeat: 'All',
    queue: [],
    has_error: false,
  });

  const [nav, setNav] = useState<Nav>({ back: [], view: HOME, forward: [] });
  const mainView = nav.view;
  const [libFilter, setLibFilter] = useState<LibraryFilter>('All');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [rightTab, setRightTab] = useState<RightTab>('NowPlaying');
  const [rightPanelOpen, setRightPanelOpen] = useState(true);
  const [compactMode, setCompactMode] = useState(false);
  const [alwaysOnTop, setAlwaysOnTop] = useState(false);
  const [stageViewMode, setStageViewMode] = useState<StageViewMode>(savedStage);
  const [songTone, setSongTone] = useState(
    () => (localStorage.getItem(TONE_KEY) ?? 'glass') as SongTone
  );
  const [spanishLyrics, setSpanishLyrics] = useState(() => localStorage.getItem(SPANISH_KEY) === '1');
  const [translatingId, setTranslatingId] = useState<number | null>(null);
  /// Acaba de pulsar «Español»: si la letra ya lo estaba, hay que decírselo.
  const askedSpanishRef = useRef(false);
  const [lyricsModalId, setLyricsModalId] = useState<number | null>(null);
  const [focusModalOpen, setFocusModalOpen] = useState(false);
  const [focusClosing, setFocusClosing] = useState(false);
  // Sigue montado mientras se desliza al cerrarse.
  const [rightPanelMounted, setRightPanelMounted] = useState(true);
  const [exportingVideo, setExportingVideo] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortBy>('Title');
  const [addModalTrackId, setAddModalTrackId] = useState<number | null>(null);
  const [dragHovering, setDragHovering] = useState(false);
  const [confirm, setConfirm] = useState<{
    title: string;
    body: string;
    action: string;
    run: () => void;
  } | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [youtubeOpen, setYoutubeOpen] = useState(false);
  const [youtubeActive, setYoutubeActive] = useState(0);
  const closeYouTube = useCallback(() => setYoutubeOpen(false), []);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const turntableRef = useRef<VinylTurntableHandle>(null);
  const toastTimerRef = useRef<number | null>(null);
  /// Estilo al que se vuelve al ocultar la letra.
  const beforeLyricsRef = useRef<StageViewMode>('Vinyl');

  // En ventana angosta la biblioteca se pliega sola para dejar sitio a las canciones.
  useEffect(() => {
    const narrow = window.matchMedia('(max-width: 940px)');
    const apply = () => setSidebarCollapsed(narrow.matches);
    if (narrow.matches) apply();
    narrow.addEventListener('change', apply);
    return () => narrow.removeEventListener('change', apply);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
    }, 3200);
  }, []);

  const applyImportResult = useCallback(
    (res: ImportResult) => {
      setTracks(res.tracks);
      setPlaylists(res.playlists);
      setAlbums(res.albums);
      setCovers((prev) => ({ ...prev, ...res.covers })); // solo llegan las que cambiaron
      setPlayback(res.playback);
      if (res.message) showToast(res.message);
    },
    [showToast]
  );

  // Carga inicial desde Tauri o modo demo + suscripción a eventos en tiempo real.
  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | null = null;

    (async () => {
      const boot = await surcoBridge.getBootstrap();
      if (!active) return;

      setTracks(boot.tracks);
      setPlaylists(boot.playlists);
      setAlbums(boot.albums);
      setCovers(boot.covers);
      setVinyl(boot.vinyl);
      setAppearance(boot.appearance);
      setBuiltinPresets(boot.builtin_presets);
      setCustomPresets(boot.custom_presets);
      setPlayback(boot.playback);

      // Parámetros opcionales de vista previa web para inspección rápida de estados
      const params = new URLSearchParams(window.location.search);
      const viewParam = params.get('view');
      if (viewParam === 'albums') setNav((n) => ({ ...n, view: { kind: 'Albums' } }));
      if (viewParam === 'favorites') setNav((n) => ({ ...n, view: { kind: 'Favorites' } }));
      if (params.get('sidebar') === 'collapsed') {
        setSidebarCollapsed(true);
      }
      const tabParam = params.get('tab');
      if (tabParam === 'vinyl') {
        setRightPanelOpen(true);
        setRightTab('VinylEditor');
      } else if (tabParam === 'style') {
        setRightPanelOpen(true);
        setRightTab('InterfaceStyle');
      }
      const st = params.get('stage');
      if (st) setStageViewMode((st[0].toUpperCase() + st.slice(1)) as StageViewMode);

      if (params.get('focus') === '1') {
        setFocusModalOpen(true);
      }
      if (params.get('compact') === '1') {
        setCompactMode(true);
        if (!st) setStageViewMode('Cover');
      }

      setReady(true);

      unlisten = await surcoBridge.subscribeEvents({
        onPlaybackTick: (snap) => {
          if (!active) return;
          setPlayback(snap);
          if (snap.has_error) {
            showToast('No pude abrir la canción. ¿Moviste o borraste el archivo?');
          }
        },
        onLibraryImported: (res) => {
          if (active) applyImportResult(res);
        },
        onDragHoverChange: (hovering) => {
          if (active) setDragHovering(hovering);
        },
      });
    })();

    return () => {
      active = false;
      unlisten?.();
    };
  }, [applyImportResult, showToast]);

  const currentTrack = useMemo(
    () => tracks.find((t) => t.id === playback.current_track_id) ?? null,
    [tracks, playback.current_track_id]
  );

  const currentVideoUrl = useMemo(
    () => surcoBridge.getVideoUrl(currentTrack),
    [currentTrack]
  );

  // Cuando cambia de pista, si tiene video asociado pasamos a vista Video automáticamente; si no, salimos de Video.
  useEffect(() => {
    if (currentTrack?.video_path) {
      setStageViewMode('Video');
    } else {
      setStageViewMode((prev) =>
        prev === 'Video' ? savedStage() : prev
      );
    }
  }, [currentTrack?.id, currentTrack?.video_path]);

  // En aleatorio se elige al terminar la que suena: todavía no hay una siguiente que enseñar.
  const nextTrack = useMemo(() => {
    if (playback.queue.length === 0) return null;
    if (playback.shuffle_mode !== 'Off' || playback.repeat === 'One') return null;
    const last = playback.queue[playback.queue.length - 1];
    if (playback.repeat === 'Off' && playback.current_track_id === last) return null;
    const idx = playback.current_track_id
      ? playback.queue.indexOf(playback.current_track_id)
      : 0;
    const nextIdx = (Math.max(0, idx) + 1) % playback.queue.length;
    const nextId = playback.queue[nextIdx];
    if (nextId === playback.current_track_id && playback.queue.length === 1) return null;
    return tracks.find((t) => t.id === nextId) ?? null;
  }, [tracks, playback.queue, playback.current_track_id, playback.shuffle_mode, playback.repeat]);

  const currentCoverDominant = useMemo<[number, number, number]>(() => {
    if (!currentTrack) return [30, 140, 96];
    return covers[currentTrack.cover_key]?.dominant_color ?? [30, 140, 96];
  }, [currentTrack, covers]);

  // Inyectar variables CSS en :root para que los cambios de opacidad, transparencia, blur y paleta ocurran en vivo.
  useEffect(() => {
    const root = document.documentElement.style;
    const accent = appearance.accent_color;
    root.setProperty('--accent', rgbToHex(accent));
    root.setProperty('--accent-rgb', rgbTupleStr(accent));
    root.setProperty('--accent-ink', inkFor(accent));

    const panelOp = Math.max(0.22, Math.min(1, appearance.panel_opacity ?? 1));
    const blurAmt = Math.max(0, Math.min(1, appearance.translucent_blur));

    if (appearance.mode === 'DarkOpaque' && panelOp >= 0.99 && !appearance.window_transparency) {
      const bg = appearance.opaque_bg;
      const canvas = shiftRgb(bg, -18);
      const card = shiftRgb(bg, 6);
      const hover = shiftRgb(bg, 18);
      const pill = shiftRgb(bg, 17);
      const input = shiftRgb(bg, 13);

      root.setProperty('--canvas-bg', rgbToHex(canvas));
      root.setProperty('--panel-bg', rgbToHex(bg));
      root.setProperty('--main-bg', rgbToHex(bg));
      root.setProperty('--card-bg', rgbToHex(card));
      root.setProperty('--card-hover-bg', rgbToHex(hover));
      root.setProperty('--pill-bg', rgbToHex(pill));
      root.setProperty('--input-bg', rgbToHex(input));
      root.setProperty('--glass-border', 'rgba(255, 255, 255, 0)');
    } else {
      const baseColor =
        appearance.mode === 'DarkOpaque'
          ? appearance.opaque_bg
          : appearance.translucent_tint;
      const effectiveOp =
        appearance.mode === 'DarkOpaque'
          ? panelOp
          : Math.max(0.25, Math.min(0.95, appearance.translucent_opacity));
      const frostShift = appearance.mode === 'Translucent' ? Math.round(blurAmt * 16) : 0;

      const [tr, tg, tb] = shiftRgb(baseColor, frostShift);
      const [cr, cg, cb] = shiftRgb(baseColor, frostShift + 14);
      const [pr, pg, pb] = shiftRgb(baseColor, frostShift + 24);

      root.setProperty('--canvas-bg', 'transparent');
      root.setProperty('--main-bg', 'transparent');
      root.setProperty('--panel-bg', `rgba(${tr}, ${tg}, ${tb}, ${(effectiveOp * 0.82).toFixed(3)})`);
      root.setProperty('--card-bg', `rgba(${cr}, ${cg}, ${cb}, ${(effectiveOp * 0.56).toFixed(3)})`);
      root.setProperty(
        '--card-hover-bg',
        `rgba(${pr}, ${pg}, ${pb}, ${Math.min(0.92, effectiveOp * 0.76).toFixed(3)})`
      );
      root.setProperty('--pill-bg', `rgba(${pr}, ${pg}, ${pb}, ${(effectiveOp * 0.72).toFixed(3)})`);
      root.setProperty('--input-bg', `rgba(${cr}, ${cg}, ${cb}, ${(effectiveOp * 0.76).toFixed(3)})`);
      root.setProperty(
        '--glass-border',
        `rgba(255, 255, 255, ${(0.05 + blurAmt * 0.04).toFixed(3)})`
      );
    }
  }, [appearance]);

  // El video se activa solo con las canciones que lo tienen: no cuenta como estilo elegido.
  const pickStage = (mode: StageViewMode) => {
    if (mode !== 'Video') localStorage.setItem(STAGE_KEY, mode);
    setStageViewMode(mode);
  };

  // La búsqueda filtra la vista actual: al ir a otra, empieza limpia.
  const navigate = useCallback((next: MainView) => {
    setSearchQuery('');
    setNav((n) =>
      JSON.stringify(n.view) === JSON.stringify(next)
        ? n
        : { back: [...n.back, n.view], view: next, forward: [] }
    );
  }, []);

  const goBack = () => {
    setSearchQuery('');
    setNav((n) => {
      const view = n.back.at(-1);
      return view ? { back: n.back.slice(0, -1), view, forward: [...n.forward, n.view] } : n;
    });
  };

  const goForward = () => {
    setSearchQuery('');
    setNav((n) => {
      const view = n.forward.at(-1);
      return view ? { back: [...n.back, n.view], view, forward: n.forward.slice(0, -1) } : n;
    });
  };

  /// Olvida las vistas de algo que se borró, también en Atrás y Adelante.
  const forgetViews = (gone: (v: MainView) => boolean) =>
    setNav((n) => ({
      back: n.back.filter((v) => !gone(v)),
      view: gone(n.view) ? HOME : n.view,
      forward: n.forward.filter((v) => !gone(v)),
    }));

  const handleEnterCompact = async () => {
    setStageViewMode((prev) => (prev === 'Vinyl' ? 'Cover' : prev));
    setCompactMode(true);
    await surcoBridge.setCompactMode(true);
  };

  const handleExitCompact = async (targetTab?: RightTab) => {
    setCompactMode(false);
    setStageViewMode((prev) => (prev === 'Video' ? prev : savedStage()));
    if (alwaysOnTop) {
      const unpinned = await surcoBridge.setAlwaysOnTop(false);
      setAlwaysOnTop(unpinned);
    }
    if (targetTab) {
      setRightTab(targetTab);
      setRightPanelOpen(true);
    }
    await surcoBridge.setCompactMode(false);
  };

  const handleToggleAlwaysOnTop = async () => {
    const next = await surcoBridge.setAlwaysOnTop(!alwaysOnTop);
    setAlwaysOnTop(next);
    showToast(next ? 'Ventana fijada siempre encima' : 'Ventana desfijada');
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (e.key === 'Escape' && focusModalOpen) {
        setFocusClosing(true);
        return;
      }

      if (e.key === 'Escape' && compactMode) {
        void handleExitCompact();
        return;
      }

      if (isInput) return;

      if (e.code === 'Space') {
        e.preventDefault();
        surcoBridge.togglePlayPause().then(setPlayback);
      } else if (e.key === 'ArrowRight') {
        surcoBridge.seekTo(playback.position_secs + 5).then(setPlayback);
      } else if (e.key === 'ArrowLeft') {
        surcoBridge.seekTo(Math.max(0, playback.position_secs - 5)).then(setPlayback);
      } else if (e.key.toLowerCase() === 'm') {
        surcoBridge.setMuted(!playback.muted).then(setPlayback);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [playback.position_secs, playback.muted, focusModalOpen, compactMode]);

  const handleToggleFavorite = async (trackId: number) => {
    const updated = await surcoBridge.toggleFavorite(trackId);
    if (!updated) return;
    setTracks((prev) => prev.map((t) => (t.id === trackId ? updated : t)));
  };

  const handleToggleRightTab = (tab: RightTab) => {
    if (rightPanelOpen && rightTab === tab) {
      setRightPanelOpen(false);
    } else {
      setRightTab(tab);
      setRightPanelOpen(true);
    }
  };

  const handleChangeCover = async (coverKey: string) => {
    try {
      const updated = await surcoBridge.pickCoverImage(coverKey);
      if (updated) {
        setCovers((prev) => ({ ...prev, ...updated }));
        showToast('Portada actualizada');
      }
    } catch (err) {
      showToast(String(err));
    }
  };

  const handleResetCover = async (coverKey: string) => {
    const original = await surcoBridge.resetCoverImage(coverKey);
    setCovers(({ [coverKey]: _, ...rest }) => (original ? { ...rest, [coverKey]: original } : rest));
    showToast('Portada restaurada');
  };

  const handlePickTrackCover = async (trackId: number) => {
    try {
      const res = await surcoBridge.pickTrackCover(trackId);
      if (res) {
        setTracks((prev) => prev.map((t) => (t.id === trackId ? res.track : t)));
        setCovers((prev) => ({ ...prev, ...res.covers }));
        showToast('Portada de la canción actualizada');
      }
    } catch (err) {
      showToast(String(err));
    }
  };

  const handlePickTrackLyrics = async (trackId: number) => {
    try {
      const updated = await surcoBridge.pickTrackLyrics(trackId);
      if (updated) {
        setTracks((prev) => prev.map((t) => (t.id === trackId ? updated : t)));
        showToast('Letra cargada');
        return true;
      }
    } catch (err) {
      showToast(String(err));
    }
    return false;
  };

  const handleUpdateTrackLyrics = async (trackId: number, lyrics: string | null) => {
    const updated = await surcoBridge.updateTrackLyrics(trackId, lyrics);
    if (updated) {
      setTracks((prev) => prev.map((t) => (t.id === trackId ? updated : t)));
      showToast('Letra guardada');
    }
  };

  const handlePickTrackVideo = async (trackId: number) => {
    try {
      const updated = await surcoBridge.pickTrackVideo(trackId);
      if (updated) {
        setTracks((prev) => prev.map((t) => (t.id === trackId ? updated : t)));
        setStageViewMode('Video');
        showToast('Video asociado a la canción');
      }
    } catch (err) {
      showToast(String(err));
    }
  };

  const handleClearTrackVideo = async (trackId: number) => {
    const updated = await surcoBridge.clearTrackVideo(trackId);
    if (updated) {
      setTracks((prev) => prev.map((t) => (t.id === trackId ? updated : t)));
      setStageViewMode(savedStage());
      showToast('Video desvinculado');
    }
  };

  const handleUpdateTrackTheme = async (trackId: number, genre: string, mood: string) => {
    const updated = await surcoBridge.updateTrackTheme(trackId, genre, mood);
    if (updated) {
      setTracks((prev) => prev.map((t) => (t.id === trackId ? updated : t)));
      showToast('Temática actualizada');
    }
  };

  const handleExportTrackVideo = async () => {
    if (!currentTrack || exportingVideo) return;
    setExportingVideo(true);
    try {
      const discPng = turntableRef.current?.captureDiscPng() ?? null;
      const res = await surcoBridge.exportTrackVideo(
        currentTrack.id,
        discPng,
        currentCoverDominant
      );
      if (res) {
        showToast(res.message);
      }
    } catch (err) {
      showToast(`Error al exportar: ${String(err)}`);
    } finally {
      setExportingVideo(false);
    }
  };

  // La traducción se pide solo si la letra está a la vista: ocupa el procesador varios segundos.
  const lyricsBeside = focusModalOpen && window.innerWidth > 860;
  const lyricsOnScreen =
    lyricsBeside ||
    (LYRIC_MODES.includes(stageViewMode) &&
      (focusModalOpen || compactMode || (rightPanelOpen && rightTab === 'NowPlaying')));
  const toTranslate =
    spanishLyrics && lyricsOnScreen && currentTrack?.lyrics && currentTrack.lyrics_es == null
      ? currentTrack.id
      : null;
  useEffect(() => {
    if (toTranslate === null) return;
    // Al pasar canciones deprisa no se traduce cada una.
    const timer = window.setTimeout(async () => {
      setTranslatingId(toTranslate);
      try {
        const updated = await surcoBridge.translateTrackLyrics(toTranslate);
        setTracks((prev) => prev.map((t) => (t.id === toTranslate ? updated : t)));
        if (askedSpanishRef.current && updated.lyrics_es === updated.lyrics) {
          showToast('Esta letra ya está en español');
        }
        askedSpanishRef.current = false;
      } catch (err) {
        showToast(String(err));
        setSpanishLyrics(false);
      } finally {
        setTranslatingId((id) => (id === toTranslate ? null : id));
      }
    }, 700);
    return () => window.clearTimeout(timer);
  }, [toTranslate]);

  const lyricsLanguage: LyricsLanguage = {
    spanish: spanishLyrics,
    translating: translatingId !== null && translatingId === currentTrack?.id,
    onChange: (spanish) => {
      localStorage.setItem(SPANISH_KEY, spanish ? '1' : '0');
      askedSpanishRef.current = spanish;
      setSpanishLyrics(spanish);
    },
  };
  const hasTwoLanguages = currentTrack?.lyrics && currentTrack.lyrics_es !== currentTrack.lyrics;
  const shownTrack = useMemo(
    () =>
      currentTrack && spanishLyrics && currentTrack.lyrics_es
        ? { ...currentTrack, lyrics: currentTrack.lyrics_es }
        : currentTrack,
    [currentTrack, spanishLyrics]
  );

  const modalTrack = useMemo(
    () => tracks.find((t) => t.id === addModalTrackId) ?? null,
    [tracks, addModalTrackId]
  );

  if (!ready) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-black text-[#a7a7a7]">
        Cargando tu biblioteca local…
      </div>
    );
  }

  const queueIndex = currentTrack
    ? Math.max(0, playback.queue.indexOf(currentTrack.id))
    : 0;

  const openFocusMode = () => {
    setFocusClosing(false);
    setFocusModalOpen(true);
  };

  const seekTo = async (secs: number) => setPlayback(await surcoBridge.seekTo(secs));

  const songStage = (
    <SongStage
      mode={stageViewMode}
      tone={songTone}
      track={shownTrack}
      cover={currentTrack ? covers[currentTrack.cover_key] : undefined}
      videoUrl={currentVideoUrl}
      vinyl={vinyl}
      accentColor={appearance.accent_color}
      isPlaying={playback.is_playing}
      positionSecs={playback.position_secs}
      durationSecs={playback.duration_secs}
      turntableRef={turntableRef}
      onTogglePlayPause={async () => setPlayback(await surcoBridge.togglePlayPause())}
      onSeek={seekTo}
      onPickTrackCover={handlePickTrackCover}
      onEditLyrics={setLyricsModalId}
    />
  );

  const stylePicker = (
    <SongStylePicker
      mode={stageViewMode}
      onModeChange={pickStage}
      tone={songTone}
      onToneChange={(tone) => {
        localStorage.setItem(TONE_KEY, tone);
        setSongTone(tone);
      }}
      cover={currentTrack ? covers[currentTrack.cover_key] : undefined}
      accentColor={appearance.accent_color}
      hasVideo={currentVideoUrl !== null}
      language={lyricsOnScreen && hasTwoLanguages ? lyricsLanguage : null}
    />
  );

  const stageWithPicker = (
    <div className="flex w-full flex-col items-center gap-3">
      {songStage}
      {stylePicker}
    </div>
  );

  const lyricsTrack = tracks.find((t) => t.id === lyricsModalId);
  const lyricsModal = lyricsTrack && (
    <LyricsModal
      key={lyricsTrack.id}
      track={lyricsTrack}
      language={{ ...lyricsLanguage, translating: false }}
      onPickFile={async () => {
        if (await handlePickTrackLyrics(lyricsTrack.id)) setLyricsModalId(null);
      }}
      onSave={async (lyrics) => {
        await handleUpdateTrackLyrics(lyricsTrack.id, lyrics);
        setLyricsModalId(null);
      }}
      onClose={() => setLyricsModalId(null)}
    />
  );

  if (compactMode) {
    return (
      <div
        className="relative h-screen w-screen overflow-hidden"
        onDragOver={(e) => {
          e.preventDefault();
          setDragHovering(true);
        }}
        onDragLeave={(e) => {
          if (e.relatedTarget === null) setDragHovering(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragHovering(false);
        }}
      >
        <CompactPlayer
          track={currentTrack}
          cover={currentTrack ? covers[currentTrack.cover_key] : undefined}
          stage={stageWithPicker}
          appearance={appearance}
          isPlaying={playback.is_playing}
          positionSecs={playback.position_secs}
          durationSecs={playback.duration_secs}
          queueIndex={queueIndex}
          queueTotal={playback.queue.length}
          shuffleMode={playback.shuffle_mode}
          alwaysOnTop={alwaysOnTop}
          exportingVideo={exportingVideo}
          onExitCompact={(tab) => void handleExitCompact(tab)}
          onToggleAlwaysOnTop={() => void handleToggleAlwaysOnTop()}
          onTogglePlayPause={async () => {
            const snap = await surcoBridge.togglePlayPause();
            setPlayback(snap);
          }}
          onPrev={async () => {
            const snap = await surcoBridge.playPrev();
            setPlayback(snap);
          }}
          onNext={async () => {
            const snap = await surcoBridge.playNext();
            setPlayback(snap);
          }}
          onSeek={async (secs) => {
            const snap = await surcoBridge.seekTo(secs);
            setPlayback(snap);
          }}
          onCycleShuffleMode={async () => {
            const snap = await surcoBridge.cycleShuffleMode();
            setPlayback(snap);
          }}
          onToggleFavorite={handleToggleFavorite}
          onPickTrackCover={handlePickTrackCover}
          onEditLyrics={setLyricsModalId}
          onPickTrackVideo={handlePickTrackVideo}
          onClearTrackVideo={handleClearTrackVideo}
          onExportTrackVideo={handleExportTrackVideo}
        />
        {/* Aquí no hay ventana, pero las descargas en marcha se siguen importando */}
        <YouTubeImport
          open={false}
          onClose={closeYouTube}
          onImported={applyImportResult}
          onActiveCount={setYoutubeActive}
        />
        {lyricsModal}
        <DropOverlay visible={dragHovering} />
        <Toast message={toastMsg} />
      </div>
    );
  }

  return (
    <div
      className="relative flex h-screen w-screen flex-col overflow-hidden"
      onDragOver={(e) => {
        e.preventDefault();
        setDragHovering(true);
      }}
      onDragLeave={(e) => {
        if (e.relatedTarget === null) setDragHovering(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragHovering(false);
      }}
    >
      <AmbientBackdrop
        appearance={appearance}
        cover={currentTrack ? covers[currentTrack.cover_key] : undefined}
      />

      <TopBar
        canGoBack={nav.back.length > 0}
        canGoForward={nav.forward.length > 0}
        onBack={goBack}
        onForward={goForward}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchInputRef={searchInputRef}
        onImportFolder={async () => {
          const res = await surcoBridge.importFolderDialog();
          if (res) applyImportResult(res);
        }}
        youtubeActive={youtubeActive}
        onOpenYouTube={() => setYoutubeOpen(true)}
        rightPanelOpen={rightPanelOpen}
        activeRightTab={rightTab}
        onToggleRightTab={handleToggleRightTab}
        onLogoClick={() => navigate({ kind: 'AllSongs' })}
      />

      {/* Área principal de 3 tarjetas flotantes redondeadas */}
      <div className="relative z-10 flex min-h-0 flex-1 gap-2.5 px-2.5 pb-2.5">
        <LeftSidebar
          tracks={tracks}
          playlists={playlists}
          albums={albums}
          covers={covers}
          mainView={mainView}
          libFilter={libFilter}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
          onFilterChange={setLibFilter}
          onNavigate={navigate}
          onImportFolder={async () => {
            const res = await surcoBridge.importFolderDialog();
            if (res) applyImportResult(res);
          }}
          onImportFiles={async () => {
            const res = await surcoBridge.importFilesDialog();
            if (res) applyImportResult(res);
          }}
          onOpenYouTube={() => setYoutubeOpen(true)}
          onCreatePlaylist={async (name) => {
            const next = await surcoBridge.createPlaylist(name);
            setPlaylists(next);
            showToast(`Playlist «${name}» creada`);
          }}
          onDeletePlaylist={(playlist) =>
            setConfirm({
              title: `¿Eliminar «${playlist.name}»?`,
              body: 'Solo se borra la playlist: sus canciones siguen en tu biblioteca.',
              action: 'Eliminar',
              run: async () => {
                setPlaylists(await surcoBridge.deletePlaylist(playlist.id));
                forgetViews((v) => v.kind === 'PlaylistDetail' && v.playlistId === playlist.id);
              },
            })
          }
        />

        <MainContent
          key={JSON.stringify(mainView)}
          mainView={mainView}
          tracks={tracks}
          playlists={playlists}
          albums={albums}
          covers={covers}
          currentTrackId={playback.current_track_id}
          isPlaying={playback.is_playing}
          shuffleMode={playback.shuffle_mode}
          searchQuery={searchQuery}
          sortBy={sortBy}
          onSortChange={setSortBy}
          onPlayQueue={async (ids, startId) => {
            const target = startId ?? ids[0];
            if (target === undefined) return;
            const snap = await surcoBridge.playTrack(target, ids);
            setPlayback(snap);
          }}
          onTogglePlayPause={async () => {
            const snap = await surcoBridge.togglePlayPause();
            setPlayback(snap);
          }}
          onCycleShuffleMode={async () => {
            const snap = await surcoBridge.cycleShuffleMode();
            setPlayback(snap);
          }}
          onToggleFavorite={handleToggleFavorite}
          onOpenAddToPlaylist={(trackId) => setAddModalTrackId(trackId)}
          onRemoveFromPlaylist={async (playlistId, trackId) => {
            const next = await surcoBridge.removeTrackFromPlaylist(playlistId, trackId);
            setPlaylists(next);
            showToast('Canción quitada de la playlist');
          }}
          onDeleteTrack={(track) =>
            setConfirm({
              title: `¿Quitar «${track.title}»?`,
              body: 'Sale de tu biblioteca y de tus playlists. El archivo no se borra de tu equipo.',
              action: 'Quitar',
              run: async () => {
                const res = await surcoBridge.deleteTrack(track.id);
                applyImportResult(res);
                forgetViews(
                  (v) =>
                    v.kind === 'AlbumDetail' && !res.tracks.some((t) => inAlbum(t, v.album, v.artist))
                );
              },
            })
          }
          onRenamePlaylist={async (id, name) => {
            setPlaylists(await surcoBridge.renamePlaylist(id, name));
          }}
          onSearchEverywhere={() => setNav((n) => ({ back: [...n.back, n.view], view: HOME, forward: [] }))}
          onChangeCover={handleChangeCover}
          onResetCover={handleResetCover}
          onNavigate={navigate}
          onImportFolder={async () => {
            const res = await surcoBridge.importFolderDialog();
            if (res) applyImportResult(res);
          }}
        />

        {(rightPanelOpen || rightPanelMounted) && (
          <div
            inert={!rightPanelOpen}
            onTransitionEnd={(e) => {
              if (e.target === e.currentTarget) setRightPanelMounted(rightPanelOpen);
            }}
            className={`side-slot shrink-0 overflow-hidden ${
              rightPanelOpen ? 'w-[276px] xl:w-[308px]' : '-ml-2.5 w-0 opacity-0'
            }`}
          >
          <RightPanel
            activeTab={rightTab}
            onTabChange={setRightTab}
            onClose={() => setRightPanelOpen(false)}
            currentTrack={currentTrack}
            nextTrack={nextTrack}
            stage={focusModalOpen ? null : stageWithPicker}
            covers={covers}
            isPlaying={playback.is_playing}
            progress={
              playback.duration_secs > 0
                ? playback.position_secs / playback.duration_secs
                : 0
            }
            shuffleMode={playback.shuffle_mode}
            activeTheme={playback.active_theme}
            vinyl={vinyl}
            appearance={appearance}
            builtinPresets={builtinPresets}
            customPresets={customPresets}
            exportingVideo={exportingVideo}
            onTogglePlayPause={async () => {
              const snap = await surcoBridge.togglePlayPause();
              setPlayback(snap);
            }}
            onToggleFavorite={handleToggleFavorite}
            onOpenAddToPlaylist={(trackId) => setAddModalTrackId(trackId)}
            onPlayTrack={async (trackId) => {
              const snap = await surcoBridge.playTrack(trackId);
              setPlayback(snap);
            }}
            onNavigate={navigate}
            onPickTrackCover={handlePickTrackCover}
            onEditLyrics={setLyricsModalId}
            onPickTrackVideo={handlePickTrackVideo}
            onClearTrackVideo={handleClearTrackVideo}
            onUpdateTrackTheme={handleUpdateTrackTheme}
            onExportTrackVideo={handleExportTrackVideo}
            onVinylChange={(cfg) => {
              setVinyl(cfg);
              surcoBridge.updateVinylConfig(cfg);
            }}
            onResetVinyl={async () => {
              const def = await surcoBridge.resetVinylConfig();
              setVinyl(def);
              showToast('Vinilo restaurado por defecto');
            }}
            onAppearanceChange={(cfg) => {
              setAppearance(cfg);
              surcoBridge.updateAppearanceConfig(cfg);
            }}
            onResetAppearance={async () => {
              const def = await surcoBridge.resetAppearanceConfig();
              setAppearance(def);
              showToast('Tema restaurado por defecto');
            }}
            onSavePreset={async (name) => {
              const updated = await surcoBridge.saveCustomPreset(name, appearance);
              setCustomPresets(updated);
              showToast(`Paleta «${name}» guardada`);
            }}
            onDeletePreset={async (name) => {
              const updated = await surcoBridge.deleteCustomPreset(name);
              setCustomPresets(updated);
            }}
          />
          </div>
        )}
      </div>

      <PlayerBar
        currentTrack={currentTrack}
        covers={covers}
        isPlaying={playback.is_playing}
        positionSecs={playback.position_secs}
        durationSecs={playback.duration_secs}
        volume={playback.volume}
        muted={playback.muted}
        shuffleMode={playback.shuffle_mode}
        activeTheme={playback.active_theme}
        repeat={playback.repeat}
        rightPanelOpen={rightPanelOpen}
        activeRightTab={rightTab}
        stageViewMode={stageViewMode}
        onTogglePlayPause={async () => {
          const snap = await surcoBridge.togglePlayPause();
          setPlayback(snap);
        }}
        onPrev={async () => {
          const snap = await surcoBridge.playPrev();
          setPlayback(snap);
        }}
        onNext={async () => {
          const snap = await surcoBridge.playNext();
          setPlayback(snap);
        }}
        onSeek={async (secs) => {
          const snap = await surcoBridge.seekTo(secs);
          setPlayback(snap);
        }}
        onVolumeChange={async (vol) => {
          const snap = await surcoBridge.setVolume(vol);
          setPlayback(snap);
        }}
        onToggleMuted={async () => {
          const snap = await surcoBridge.setMuted(!playback.muted);
          setPlayback(snap);
        }}
        onCycleShuffleMode={async () => {
          const snap = await surcoBridge.cycleShuffleMode();
          setPlayback(snap);
        }}
        onCycleRepeat={async () => {
          const snap = await surcoBridge.cycleRepeat();
          setPlayback(snap);
        }}
        onToggleFavorite={handleToggleFavorite}
        onToggleLyrics={() => {
          if (rightPanelOpen && rightTab === 'NowPlaying' && stageViewMode === 'Lyrics') {
            pickStage(beforeLyricsRef.current);
          } else {
            if (stageViewMode !== 'Lyrics') beforeLyricsRef.current = stageViewMode;
            setRightTab('NowPlaying');
            setRightPanelOpen(true);
            pickStage('Lyrics');
          }
        }}
        onToggleRightPanel={() => {
          if (rightPanelOpen && rightTab === 'NowPlaying') {
            setRightPanelOpen(false);
          } else {
            setRightTab('NowPlaying');
            setRightPanelOpen(true);
          }
        }}
        onEnterCompact={() => void handleEnterCompact()}
        onOpenFocusMode={openFocusMode}
        onNavigate={navigate}
      />

      {modalTrack && (
        <AddToPlaylistModal
          track={modalTrack}
          playlists={playlists}
          onSelectPlaylist={async (playlistId, trackId) => {
            const next = await surcoBridge.addTrackToPlaylist(playlistId, trackId);
            const before = playlists.find((p) => p.id === playlistId);
            setPlaylists(next);
            setAddModalTrackId(null);
            showToast(
              before?.track_ids.includes(trackId)
                ? `Ya estaba en «${before.name}»`
                : `Añadida a «${before?.name}»`
            );
          }}
          onCreateAndAdd={async (name, trackId) => {
            const afterCreate = await surcoBridge.createPlaylist(name);
            const created = afterCreate[afterCreate.length - 1];
            if (created) {
              const finalPls = await surcoBridge.addTrackToPlaylist(created.id, trackId);
              setPlaylists(finalPls);
              showToast(`Añadida a «${name}»`);
            }
            setAddModalTrackId(null);
          }}
          onClose={() => setAddModalTrackId(null)}
        />
      )}

      {focusModalOpen && (
        <FocusCanvasModal
          track={currentTrack}
          cover={currentTrack ? covers[currentTrack.cover_key] : undefined}
          stage={songStage}
          stylePicker={stylePicker}
          lyrics={
            <SongLyrics
              mode={stageViewMode}
              track={shownTrack}
              positionSecs={playback.position_secs}
              onSeek={seekTo}
            />
          }
          isPlaying={playback.is_playing}
          positionSecs={playback.position_secs}
          durationSecs={playback.duration_secs}
          muted={playback.muted}
          shuffleMode={playback.shuffle_mode}
          exportingVideo={exportingVideo}
          onTogglePlayPause={async () => {
            const snap = await surcoBridge.togglePlayPause();
            setPlayback(snap);
          }}
          onPrev={async () => {
            const snap = await surcoBridge.playPrev();
            setPlayback(snap);
          }}
          onNext={async () => {
            const snap = await surcoBridge.playNext();
            setPlayback(snap);
          }}
          onSeek={async (secs) => {
            const snap = await surcoBridge.seekTo(secs);
            setPlayback(snap);
          }}
          onToggleMuted={async () => {
            const snap = await surcoBridge.setMuted(!playback.muted);
            setPlayback(snap);
          }}
          onCycleShuffleMode={async () => {
            const snap = await surcoBridge.cycleShuffleMode();
            setPlayback(snap);
          }}
          onToggleFavorite={handleToggleFavorite}
          onOpenAddToPlaylist={(trackId) => setAddModalTrackId(trackId)}
          onPickTrackCover={handlePickTrackCover}
          onEditLyrics={setLyricsModalId}
          onPickTrackVideo={handlePickTrackVideo}
          onClearTrackVideo={handleClearTrackVideo}
          onOpenRightTab={(tab) => {
            setRightTab(tab);
            setRightPanelOpen(true);
          }}
          onExportVideo={handleExportTrackVideo}
          closing={focusClosing}
          onClose={() => setFocusClosing(true)}
          onClosed={() => setFocusModalOpen(false)}
        />
      )}

      <YouTubeImport
        open={youtubeOpen}
        onClose={closeYouTube}
        onImported={applyImportResult}
        onActiveCount={setYoutubeActive}
      />
      {lyricsModal}
      {confirm && <ConfirmModal {...confirm} onClose={() => setConfirm(null)} />}
      <DropOverlay visible={dragHovering} />
      <Toast message={toastMsg} />
    </div>
  );
}

export default App;
