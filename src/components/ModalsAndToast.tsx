// Modales y avisos visuales: añadir a playlist, overlay de drag & drop, Vista Inmersiva limpia y toast.

import {
  ArrowDown,
  CirclePlus,
  Disc3,
  FileText,
  Film,
  FolderInput,
  Heart,
  ImagePlus,
  ListMusic,
  ListPlus,
  Loader2,
  MoreHorizontal,
  Music,
  Pause,
  Play,
  Plus,
  Share,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  CoverPayload,
  Playlist,
  RightTab,
  ShuffleMode,
  StageViewMode,
  Track,
  VinylConfig,
} from '../types/surco';
import { formatTime } from '../utils/format';
import { findActiveLyricIndex, formatAudioSpecs, parseLyrics } from '../utils/lyrics';
import { VinylTurntable } from './VinylTurntable';

export function AddToPlaylistModal({
  track,
  playlists,
  onSelectPlaylist,
  onCreateAndAdd,
  onClose,
}: {
  track: Track;
  playlists: Playlist[];
  onSelectPlaylist: (playlistId: number, trackId: number) => void;
  onCreateAndAdd: (name: string, trackId: number) => void;
  onClose: () => void;
}) {
  const [newName, setNewName] = useState('');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="animate-pop-in w-full max-w-sm rounded-xl bg-[#202024] p-5 shadow-[0_24px_60px_rgba(0,0,0,0.75)] ring-1 ring-white/10"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold tracking-wider text-[#9c9c9c] uppercase">
              Añadir a playlist
            </p>
            <h3 className="mt-0.5 truncate text-[16px] font-bold text-white">
              {track.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="surco-transition flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#a7a7a7] hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="surco-scroll mt-4 max-h-56 space-y-1 overflow-y-auto">
          {playlists.length === 0 ? (
            <p className="py-3 text-center text-[12.5px] text-[#9c9c9c]">
              Aún no tienes playlists. Crea una debajo.
            </p>
          ) : (
            playlists.map((pl) => {
              const alreadyIn = pl.track_ids.includes(track.id);
              return (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => onSelectPlaylist(pl.id, track.id)}
                  className="surco-transition flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-2.5 text-left hover:bg-white/10"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <ListMusic className="h-4 w-4 shrink-0 text-[#b3b3b3]" />
                    <span className="truncate text-[13.5px] font-medium text-white">
                      {pl.name}
                    </span>
                  </div>
                  <span
                    className="text-[11.5px] font-semibold"
                    style={{ color: alreadyIn ? 'var(--accent)' : '#9c9c9c' }}
                  >
                    {alreadyIn ? 'Añadida' : `${pl.track_ids.length} canciones`}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="mt-4 flex items-center gap-2 border-t border-white/10 pt-3.5">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && newName.trim()) {
                onCreateAndAdd(newName.trim(), track.id);
                setNewName('');
              }
            }}
            placeholder="Nueva playlist…"
            className="min-w-0 flex-1 rounded-md bg-black/40 px-3 py-1.5 text-[12.5px] text-white placeholder-[#8a8a8a] outline-none ring-1 ring-white/10 focus:ring-white/35"
          />
          <button
            type="button"
            disabled={!newName.trim()}
            onClick={() => {
              if (!newName.trim()) return;
              onCreateAndAdd(newName.trim(), track.id);
              setNewName('');
            }}
            className="surco-transition flex cursor-pointer items-center gap-1 rounded-full px-3.5 py-1.5 text-[12px] font-bold text-black disabled:cursor-default disabled:opacity-40"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Crear</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function FocusCanvasModal({
  track,
  cover,
  nextTrack,
  nextCover,
  videoUrl,
  stageMode,
  onStageModeChange,
  vinyl,
  accentColor,
  isPlaying,
  positionSecs,
  durationSecs,
  progress,
  muted,
  shuffleMode,
  exportingVideo,
  onTogglePlayPause,
  onPrev,
  onNext,
  onSeek,
  onToggleMuted,
  onCycleShuffleMode,
  onToggleFavorite,
  onOpenAddToPlaylist,
  onPickTrackCover,
  onPickTrackLyrics,
  onPickTrackVideo,
  onClearTrackVideo,
  onOpenRightTab,
  onExportVideo,
  onClose,
}: {
  track: Track | null;
  cover?: CoverPayload;
  nextTrack: Track | null;
  nextCover?: CoverPayload;
  videoUrl: string | null;
  stageMode: StageViewMode;
  onStageModeChange: (m: StageViewMode) => void;
  vinyl: VinylConfig;
  accentColor: [number, number, number];
  isPlaying: boolean;
  positionSecs: number;
  durationSecs: number;
  progress: number;
  muted: boolean;
  shuffleMode: ShuffleMode;
  exportingVideo: boolean;
  onTogglePlayPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (secs: number) => void;
  onToggleMuted: () => void;
  onCycleShuffleMode: () => void;
  onToggleFavorite: (trackId: number) => void;
  onOpenAddToPlaylist: (trackId: number) => void;
  onPickTrackCover: (trackId: number) => void;
  onPickTrackLyrics: (trackId: number) => void;
  onPickTrackVideo: (trackId: number) => void;
  onClearTrackVideo: (trackId: number) => void;
  onOpenRightTab: (tab: RightTab) => void;
  onExportVideo: () => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const activeLyricRef = useRef<HTMLButtonElement>(null);
  const lastWheelRef = useRef<number>(0);

  const [dragging, setDragging] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const dom = cover?.dominant_color ?? ([38, 72, 96] as [number, number, number]);
  const maxDur = Math.max(durationSecs, track?.duration_secs ?? 0, 1);
  const ratio = Math.max(0, Math.min(1, positionSecs / maxDur));
  const specs = useMemo(() => formatAudioSpecs(track), [track]);
  const parsedLyrics = useMemo(() => parseLyrics(track?.lyrics), [track?.lyrics]);
  const activeLyricIdx = useMemo(
    () =>
      parsedLyrics.synced
        ? findActiveLyricIndex(parsedLyrics.lines, positionSecs)
        : -1,
    [parsedLyrics, positionSecs]
  );

  const effectiveStage: StageViewMode =
    stageMode === 'Video' && !videoUrl ? 'Cover' : stageMode;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.tagName === 'INPUT' || t?.tagName === 'TEXTAREA' || t?.isContentEditable) {
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        onNext();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        onPrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onNext, onPrev]);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [menuOpen]);

  useEffect(() => {
    if (effectiveStage === 'Lyrics' && activeLyricRef.current) {
      activeLyricRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLyricIdx, effectiveStage]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || !videoUrl) return;
    if (isPlaying) {
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  }, [isPlaying, videoUrl, effectiveStage]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || !videoUrl || !Number.isFinite(v.duration) || v.duration <= 0) return;
    const expected = positionSecs % v.duration;
    if (Math.abs(v.currentTime - expected) > 1.2) {
      v.currentTime = expected;
    }
  }, [positionSecs, videoUrl]);

  const computeRatio = (clientX: number) => {
    const el = progressRef.current;
    if (!el) return ratio;
    const r = el.getBoundingClientRect();
    return r.width > 0 ? Math.max(0, Math.min(1, (clientX - r.left) / r.width)) : 0;
  };

  const handleWheel: React.WheelEventHandler<HTMLDivElement> = (e) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('.surco-scroll')) return;
    if (Math.abs(e.deltaY) < 28) return;
    const now = Date.now();
    if (now - lastWheelRef.current < 450) return;
    lastWheelRef.current = now;
    if (e.deltaY > 0) {
      onNext();
    } else {
      onPrev();
    }
  };

  return (
    <div
      onWheel={handleWheel}
      className="fixed inset-0 z-50 flex flex-col justify-between overflow-hidden bg-[#0c1116] text-white"
    >
      {/* Atmósfera difuminada tomada del color dominante / carátula */}
      {cover?.data_url && (
        <img
          src={cover.data_url}
          alt=""
          aria-hidden
          className="pointer-events-none absolute inset-0 h-full w-full scale-125 object-cover opacity-35 blur-[64px] saturate-125"
        />
      )}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(64% 64% at 54% 48%, rgba(${dom[0]}, ${dom[1]}, ${dom[2]}, 0.42) 0%, rgba(12, 17, 22, 0.78) 64%, rgba(8, 11, 15, 0.94) 100%)`,
        }}
      />

      {/* Cabecera superior limpia: álbum a la izquierda • silenciar + ecualizador + cerrar a la derecha */}
      <header className="relative z-20 flex h-14 shrink-0 items-center justify-between px-8 pt-2">
        <p className="truncate text-[13.5px] font-semibold text-white/75">
          {track?.album ?? 'Biblioteca local'}
        </p>

        <div className="flex items-center gap-3.5">
          <button
            type="button"
            onClick={onToggleMuted}
            title={muted ? 'Activar sonido' : 'Silenciar'}
            aria-label={muted ? 'Activar sonido' : 'Silenciar'}
            className="surco-transition flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-white/75 hover:bg-white/10 hover:text-white"
          >
            {muted ? (
              <VolumeX className="h-4.5 w-4.5" strokeWidth={2} />
            ) : (
              <Volume2 className="h-4.5 w-4.5" strokeWidth={2} />
            )}
          </button>

          {/* Mini-ecualizador blanco discreto */}
          <div className="flex h-3.5 items-end gap-[2.5px]" aria-hidden>
            <span
              className={`w-[3px] rounded-sm bg-white/85 ${isPlaying ? 'eq-bar-1 h-full' : 'h-[45%]'}`}
              style={{ transformOrigin: 'bottom center' }}
            />
            <span
              className={`w-[3px] rounded-sm bg-white/85 ${isPlaying ? 'eq-bar-2 h-full' : 'h-[75%]'}`}
              style={{ transformOrigin: 'bottom center' }}
            />
            <span
              className={`w-[3px] rounded-sm bg-white/85 ${isPlaying ? 'eq-bar-3 h-full' : 'h-[35%]'}`}
              style={{ transformOrigin: 'bottom center' }}
            />
          </div>

          <button
            type="button"
            onClick={onClose}
            title="Salir de la vista inmersiva"
            aria-label="Cerrar vista inmersiva"
            className="surco-transition flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-white/75 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5.5 w-5.5" strokeWidth={1.9} />
          </button>
        </div>
      </header>

      {/* Zona central de 3 columnas fiel a la referencia */}
      <div className="relative z-10 mx-auto grid w-full max-w-[1160px] flex-1 grid-cols-[minmax(240px,1fr)_auto_56px] items-center gap-8 px-10 xl:px-14">
        {/* Columna izquierda: título subrayado, artista, barra progreso minimalista, controles y selector */}
        <div className="min-w-0 max-w-[380px]">
          <h2 className="line-clamp-2 text-[28px] leading-tight font-extrabold tracking-tight text-white underline decoration-white/35 underline-offset-[6px] xl:text-[36px]">
            {track?.title ?? 'Sin pista activa'}
          </h2>
          <p className="mt-2 truncate text-[15px] font-medium text-white/60">
            {track?.artist ?? 'Tu biblioteca local'}
          </p>

          {/* Barra de progreso minimalista */}
          <div className="mt-6">
            <div
              ref={progressRef}
              role="slider"
              aria-label="Progreso de reproducción"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(ratio * 100)}
              tabIndex={0}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                setDragging(true);
                onSeek(computeRatio(e.clientX) * maxDur);
              }}
              onPointerMove={(e) => {
                if (dragging) onSeek(computeRatio(e.clientX) * maxDur);
              }}
              onPointerUp={(e) => {
                if (!dragging) return;
                setDragging(false);
                onSeek(computeRatio(e.clientX) * maxDur);
              }}
              onPointerCancel={() => setDragging(false)}
              className="group relative flex h-4 cursor-pointer items-center"
            >
              <div className="relative h-[3px] w-full rounded-full bg-white/18">
                <div
                  className="relative h-full rounded-full bg-white/85"
                  style={{ width: `${(ratio * 100).toFixed(2)}%` }}
                >
                  <span
                    className={`absolute top-1/2 -right-1.5 h-2.5 w-2.5 -translate-y-1/2 rounded-full bg-white shadow transition-opacity duration-150 ${
                      dragging ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                    }`}
                  />
                </div>
              </div>
            </div>
            <div className="tabular-nums flex items-center justify-between text-[11px] text-white/50">
              <span>{formatTime(positionSecs)}</span>
              <span>{formatTime(maxDur)}</span>
            </div>
          </div>

          {/* Controles discretos */}
          <div className="mt-4 flex items-center gap-3">
            <button
              type="button"
              onClick={onCycleShuffleMode}
              title={
                shuffleMode === 'Off'
                  ? 'Activar aleatorio'
                  : shuffleMode === 'Random'
                    ? 'Aleatorio libre'
                    : 'Aleatorio temático activo'
              }
              className="surco-transition flex h-9 w-9 cursor-pointer items-center justify-center rounded-full hover:bg-white/10"
              style={{ color: shuffleMode !== 'Off' ? 'var(--accent)' : 'rgba(255,255,255,0.68)' }}
            >
              {shuffleMode === 'Thematic' ? (
                <Sparkles className="h-4.5 w-4.5" strokeWidth={2} />
              ) : (
                <Shuffle className="h-4.5 w-4.5" strokeWidth={2} />
              )}
            </button>

            <button
              type="button"
              onClick={onPrev}
              title="Anterior"
              className="surco-transition flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-white/80 hover:bg-white/10 hover:text-white"
            >
              <SkipBack className="h-4.5 w-4.5 fill-current" />
            </button>

            <button
              type="button"
              onClick={onTogglePlayPause}
              aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
              className="surco-play-scale flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-white text-black shadow-lg"
            >
              {isPlaying ? (
                <Pause className="h-5 w-5 fill-black" />
              ) : (
                <Play className="ml-0.5 h-5 w-5 fill-black" />
              )}
            </button>

            <button
              type="button"
              onClick={onNext}
              title="Siguiente"
              className="surco-transition flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-white/80 hover:bg-white/10 hover:text-white"
            >
              <SkipForward className="h-4.5 w-4.5 fill-current" />
            </button>
          </div>

          {/* Selector compacto Portada | Disco | Letra (+ Video) */}
          <div className="mt-5 inline-flex items-center gap-0.5 rounded-full bg-white/[0.08] p-0.5 backdrop-blur-md">
            {(
              [
                ['Cover', 'Portada'],
                ['Vinyl', 'Disco'],
                ['Lyrics', 'Letra'],
                ...(videoUrl ? ([['Video', 'Video']] as const) : []),
              ] as Array<[StageViewMode, string]>
            ).map(([m, label]) => {
              const active = effectiveStage === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => onStageModeChange(m)}
                  className="surco-transition cursor-pointer rounded-full px-3 py-1 text-[11.5px] font-semibold"
                  style={{
                    backgroundColor: active ? 'rgba(255,255,255,0.92)' : 'transparent',
                    color: active ? '#0b0d10' : 'rgba(255,255,255,0.72)',
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Columna central: barras laterales + pieza protagonista */}
        <div className="flex items-center justify-center gap-5 xl:gap-7">
          <WaveBars isPlaying={isPlaying} />

          <div className="relative flex h-[290px] w-[290px] items-center justify-center xl:h-[340px] xl:w-[340px]">
            {effectiveStage === 'Cover' && (
              <div
                onClick={onTogglePlayPause}
                className="h-full w-full cursor-pointer overflow-hidden rounded-2xl bg-[#181a1f] shadow-[0_28px_70px_rgba(0,0,0,0.65)] ring-1 ring-white/10"
              >
                {cover?.data_url ? (
                  <img
                    src={cover.data_url}
                    alt={track?.title ?? 'Portada'}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center">
                    <Music className="h-16 w-16 text-white/35" />
                  </div>
                )}
              </div>
            )}

            {effectiveStage === 'Vinyl' && (
              <VinylTurntable
                maxSize={320}
                config={vinyl}
                coverUrl={cover?.data_url}
                dominantColor={dom}
                accentColor={accentColor}
                trackTitle={track?.title ?? 'Sin pista'}
                trackArtist={track?.artist ?? 'Tu biblioteca'}
                isPlaying={isPlaying}
                progress={progress}
                onTogglePlayPause={onTogglePlayPause}
              />
            )}

            {effectiveStage === 'Video' && videoUrl && (
              <div
                onClick={onTogglePlayPause}
                className="h-full w-full cursor-pointer overflow-hidden rounded-2xl bg-black shadow-[0_28px_70px_rgba(0,0,0,0.65)] ring-1 ring-white/12"
              >
                <video
                  ref={videoRef}
                  src={videoUrl}
                  muted
                  loop
                  playsInline
                  className="h-full w-full object-cover"
                />
              </div>
            )}

            {effectiveStage === 'Lyrics' && (
              <div className="flex h-full w-full flex-col overflow-hidden rounded-2xl bg-black/32 p-5 shadow-[0_28px_70px_rgba(0,0,0,0.55)] ring-1 ring-white/10 backdrop-blur-md">
                {parsedLyrics.lines.length > 0 ? (
                  <div className="surco-scroll flex-1 space-y-2.5 overflow-y-auto pr-1 text-center">
                    {parsedLyrics.lines.map((line, i) => {
                      const act = parsedLyrics.synced && i === activeLyricIdx;
                      return (
                        <button
                          key={`${i}-${line.text.slice(0, 10)}`}
                          ref={act ? activeLyricRef : undefined}
                          type="button"
                          onClick={() => line.timeSecs !== null && onSeek(line.timeSecs)}
                          className="block w-full cursor-pointer rounded-lg px-2 py-1 text-center transition-all duration-200 hover:bg-white/10"
                          style={{
                            fontSize: act ? '17px' : '14px',
                            fontWeight: act ? 800 : 500,
                            color: act ? '#ffffff' : 'rgba(255,255,255,0.62)',
                          }}
                        >
                          {line.text}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex h-full flex-col items-center justify-center text-center">
                    <FileText className="mb-2.5 h-9 w-9 text-white/45" strokeWidth={1.6} />
                    <p className="text-[14px] font-bold text-white">Sin letra cargada</p>
                    {track && (
                      <button
                        type="button"
                        onClick={() => onPickTrackLyrics(track.id)}
                        className="mt-3 cursor-pointer rounded-full bg-white px-4 py-1.5 text-[12px] font-bold text-black hover:scale-105"
                      >
                        Cargar .lrc
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <WaveBars isPlaying={isPlaying} />
        </div>

        {/* Columna derecha: 4 iconos verticales minimalistas (⋯, Exportar, Playlist, Me gusta) */}
        <div className="relative flex flex-col items-center gap-4" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            title="Más opciones"
            aria-label="Más opciones"
            className="surco-transition flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-white/75 hover:bg-white/10 hover:text-white"
          >
            <MoreHorizontal className="h-5 w-5" strokeWidth={2} />
          </button>

          <button
            type="button"
            disabled={exportingVideo || !track}
            onClick={onExportVideo}
            title="Exportar canción a MP4"
            aria-label="Exportar canción a MP4"
            className="surco-transition flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-white/75 hover:bg-white/10 hover:text-white disabled:opacity-45"
          >
            {exportingVideo ? (
              <Loader2 className="h-5 w-5 animate-spin text-[var(--accent)]" />
            ) : (
              <Share className="h-5 w-5" strokeWidth={1.9} />
            )}
          </button>

          <button
            type="button"
            disabled={!track}
            onClick={() => track && onOpenAddToPlaylist(track.id)}
            title="Añadir a playlist"
            aria-label="Añadir a playlist"
            className="surco-transition flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-white/75 hover:bg-white/10 hover:text-white disabled:opacity-45"
          >
            <ListPlus className="h-5 w-5" strokeWidth={1.9} />
          </button>

          <button
            type="button"
            disabled={!track}
            onClick={() => track && onToggleFavorite(track.id)}
            title={track?.favorite ? 'Quitar de Tus me gusta' : 'Guardar en Tus me gusta'}
            aria-label="Me gusta"
            className="surco-transition flex h-9 w-9 cursor-pointer items-center justify-center rounded-full hover:bg-white/10 disabled:opacity-45"
            style={{ color: track?.favorite ? 'var(--accent)' : 'rgba(255,255,255,0.8)' }}
          >
            {track?.favorite ? (
              <Heart className="h-5.5 w-5.5" fill="var(--accent)" strokeWidth={2} />
            ) : (
              <CirclePlus className="h-5.5 w-5.5" strokeWidth={1.8} />
            )}
          </button>

          {menuOpen && (
            <div className="animate-pop-in absolute top-0 right-12 z-40 w-56 rounded-xl bg-[#1f2228]/95 p-1.5 shadow-[0_20px_44px_rgba(0,0,0,0.75)] ring-1 ring-white/15 backdrop-blur-md">
              {track && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onPickTrackCover(track.id);
                    }}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-white hover:bg-white/10"
                  >
                    <ImagePlus className="h-4 w-4 text-[#b8bcc4]" />
                    <span>Cambiar portada</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onPickTrackLyrics(track.id);
                    }}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-white hover:bg-white/10"
                  >
                    <FileText className="h-4 w-4 text-[#b8bcc4]" />
                    <span>Cargar letra (.lrc)</span>
                  </button>
                  {track.video_path ? (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onClearTrackVideo(track.id);
                      }}
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-white hover:bg-white/10"
                    >
                      <X className="h-4 w-4 text-[#b8bcc4]" />
                      <span>Quitar vídeo</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onPickTrackVideo(track.id);
                      }}
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-white hover:bg-white/10"
                    >
                      <Film className="h-4 w-4 text-[#b8bcc4]" />
                      <span>Asociar vídeo</span>
                    </button>
                  )}
                  <div className="my-1 border-t border-white/10" />
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenRightTab('VinylEditor');
                  onClose();
                }}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-white hover:bg-white/10"
              >
                <Disc3 className="h-4 w-4 text-[#b8bcc4]" />
                <span>Personalizar vinilo…</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenRightTab('InterfaceStyle');
                  onClose();
                }}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-white hover:bg-white/10"
              >
                <SlidersHorizontal className="h-4 w-4 text-[#b8bcc4]" />
                <span>Estilo y paletas…</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Pie de página limpio: specs técnicas a la izquierda y botón Siguiente ↓ a la derecha */}
      <footer className="relative z-20 flex h-16 shrink-0 items-center justify-between px-8 pb-3">
        <p className="tabular-nums truncate text-[12px] font-medium text-white/55">
          {specs.summary || (track ? `${track.artist} • ${track.album}` : 'Surco local')}
        </p>

        <button
          type="button"
          onClick={onNext}
          className="surco-transition flex cursor-pointer items-center gap-2 rounded-full bg-white/[0.16] px-5 py-2 text-[13.5px] font-semibold text-white backdrop-blur-md hover:bg-white/[0.25]"
        >
          <span>Siguiente</span>
          <ArrowDown className="h-4 w-4" strokeWidth={2.2} />
        </button>
      </footer>

      {/* Tarjeta sutil de la siguiente canción asomando abajo */}
      {nextTrack && (
        <button
          type="button"
          onClick={onNext}
          title={`Siguiente: ${nextTrack.title}`}
          aria-label={`Siguiente canción: ${nextTrack.title}`}
          className="pointer-events-auto group absolute bottom-0 left-1/2 z-20 flex h-5 w-[240px] -translate-x-1/2 cursor-pointer items-center justify-center overflow-hidden rounded-t-xl border border-b-0 border-white/15 bg-black/45 opacity-55 backdrop-blur-sm transition-all duration-200 hover:h-8 hover:opacity-95 xl:w-[280px]"
        >
          {nextCover?.data_url ? (
            <img
              src={nextCover.data_url}
              alt=""
              aria-hidden
              className="h-full w-full object-cover opacity-80"
            />
          ) : (
            <span className="h-1 w-12 rounded-full bg-white/30" />
          )}
          <span className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/80 via-black/45 to-transparent px-3 py-1 text-center text-[10.5px] font-semibold text-white opacity-0 transition-opacity duration-200 group-hover:opacity-100">
            {nextTrack.title}
          </span>
        </button>
      )}
    </div>
  );
}

function WaveBars({ isPlaying }: { isPlaying: boolean }) {
  const activeClass = isPlaying ? 'wave-bar-playing' : '';
  return (
    <div className="flex h-11 items-center gap-[5px]" aria-hidden>
      <span className={`wave-bar wave-bar-1 h-5 ${activeClass}`} />
      <span className={`wave-bar wave-bar-2 h-9 ${activeClass}`} />
      <span className={`wave-bar wave-bar-3 h-4 ${activeClass}`} />
    </div>
  );
}

export function DropOverlay({ visible }: { visible: boolean }) {
  if (!visible) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/72 backdrop-blur-sm">
      <div
        className="flex flex-col items-center rounded-2xl border-2 border-dashed px-10 py-8 text-center"
        style={{ borderColor: 'var(--accent)', backgroundColor: 'rgba(18,18,18,0.92)' }}
      >
        <FolderInput className="mb-3 h-11 w-11" style={{ color: 'var(--accent)' }} />
        <p className="font-display text-[22px] font-bold text-white">
          Suelta tu música o videos aquí
        </p>
        <p className="mt-1 text-[13px] text-[#b3b3b3]">
          Importa MP3, FLAC, WAV, OGG, M4A o videos MP4, WEBM, MKV y MOV a tu biblioteca local
        </p>
      </div>
    </div>
  );
}

export function Toast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="animate-pop-in pointer-events-none fixed bottom-24 left-1/2 z-50 -translate-x-1/2">
      <div
        className="rounded-full px-5 py-2 text-[13px] font-bold text-black shadow-[0_10px_30px_rgba(0,0,0,0.6)]"
        style={{ backgroundColor: 'var(--accent)' }}
      >
        {message}
      </div>
    </div>
  );
}
