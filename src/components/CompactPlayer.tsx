// Vista de reproducción Compacta Audiófila (380×640): carátula/disco/letra/video, reflejo cristal, specs Hi-Res y controles grandes.

import {
  ChevronDown,
  Disc3,
  Download,
  FileText,
  Film,
  Heart,
  ImagePlus,
  Loader2,
  MoreHorizontal,
  Music,
  Pause,
  Pencil,
  Pin,
  PinOff,
  Play,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Ref } from 'react';
import type {
  AppearanceConfig,
  CoverPayload,
  RightTab,
  ShuffleMode,
  StageViewMode,
  Track,
  VinylConfig,
} from '../types/surco';
import { formatTime } from '../utils/format';
import { findActiveLyricIndex, formatAudioSpecs, parseLyrics } from '../utils/lyrics';
import { VinylTurntable, type VinylTurntableHandle } from './VinylTurntable';

interface CompactPlayerProps {
  track: Track | null;
  cover?: CoverPayload;
  videoUrl: string | null;
  stageMode: StageViewMode;
  onStageModeChange: (mode: StageViewMode) => void;
  vinyl: VinylConfig;
  appearance: AppearanceConfig;
  isPlaying: boolean;
  positionSecs: number;
  durationSecs: number;
  queueIndex: number;
  queueTotal: number;
  shuffleMode: ShuffleMode;
  alwaysOnTop: boolean;
  exportingVideo: boolean;
  turntableRef: Ref<VinylTurntableHandle>;
  onExitCompact: (targetTab?: RightTab) => void;
  onToggleAlwaysOnTop: () => void;
  onTogglePlayPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (secs: number) => void;
  onCycleShuffleMode: () => void;
  onToggleFavorite: (trackId: number) => void;
  onPickTrackCover: (trackId: number) => void;
  onPickTrackLyrics: (trackId: number) => void;
  onUpdateTrackLyrics: (trackId: number, lyrics: string | null) => void;
  onPickTrackVideo: (trackId: number) => void;
  onClearTrackVideo: (trackId: number) => void;
  onExportTrackVideo: () => void;
}

export function CompactPlayer({
  track,
  cover,
  videoUrl,
  stageMode,
  onStageModeChange,
  vinyl,
  appearance,
  isPlaying,
  positionSecs,
  durationSecs,
  queueIndex,
  queueTotal,
  shuffleMode,
  alwaysOnTop,
  exportingVideo,
  turntableRef,
  onExitCompact,
  onToggleAlwaysOnTop,
  onTogglePlayPause,
  onPrev,
  onNext,
  onSeek,
  onCycleShuffleMode,
  onToggleFavorite,
  onPickTrackCover,
  onPickTrackLyrics,
  onUpdateTrackLyrics,
  onPickTrackVideo,
  onClearTrackVideo,
  onExportTrackVideo,
}: CompactPlayerProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [editingLyrics, setEditingLyrics] = useState(false);
  const [lyricsDraft, setLyricsDraft] = useState('');
  const [dragging, setDragging] = useState(false);

  const menuRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const activeLyricRef = useRef<HTMLButtonElement>(null);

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

  // Sincronización de video si está activo
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !videoUrl) return;
    if (isPlaying) {
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  }, [isPlaying, videoUrl, stageMode]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || !videoUrl || !Number.isFinite(v.duration) || v.duration <= 0) return;
    const expected = positionSecs % v.duration;
    if (Math.abs(v.currentTime - expected) > 1.2) {
      v.currentTime = expected;
    }
  }, [positionSecs, videoUrl]);

  const parsedLyrics = useMemo(() => parseLyrics(track?.lyrics), [track?.lyrics]);
  const activeLyricIdx = useMemo(
    () =>
      parsedLyrics.synced
        ? findActiveLyricIndex(parsedLyrics.lines, positionSecs)
        : -1,
    [parsedLyrics, positionSecs]
  );

  useEffect(() => {
    if (stageMode === 'Lyrics' && activeLyricRef.current) {
      activeLyricRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [activeLyricIdx, stageMode]);

  const dom = cover?.dominant_color ?? ([46, 82, 114] as [number, number, number]);
  const specs = useMemo(() => formatAudioSpecs(track), [track]);
  const maxDur = Math.max(durationSecs, track?.duration_secs ?? 0, 1);
  const ratio = Math.max(0, Math.min(1, positionSecs / maxDur));
  const bgOpacity = appearance.window_transparency
    ? Math.max(0.32, appearance.panel_opacity * 0.78)
    : Math.max(0.65, appearance.panel_opacity);

  const effectiveStage: StageViewMode =
    stageMode === 'Video' && !videoUrl ? 'Cover' : stageMode;

  const computeRatio = (clientX: number) => {
    const el = progressRef.current;
    if (!el) return ratio;
    const r = el.getBoundingClientRect();
    return r.width > 0 ? Math.max(0, Math.min(1, (clientX - r.left) / r.width)) : 0;
  };

  return (
    <div
      className="relative flex h-screen w-screen flex-col justify-between overflow-hidden px-5 pt-3 pb-4 text-white"
      style={{
        backgroundColor: `rgba(14, 18, 24, ${bgOpacity.toFixed(3)})`,
      }}
    >
      {/* Fondo atmosférico muy difuminado tomado de la carátula individual de la canción */}
      {cover?.data_url && (
        <img
          src={cover.data_url}
          alt=""
          aria-hidden
          className="pointer-events-none absolute inset-0 h-full w-full scale-125 object-cover blur-[44px] saturate-150"
          style={{ opacity: appearance.window_transparency ? 0.38 : 0.62 }}
        />
      )}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(circle at 60% 28%, rgba(${dom[0]}, ${dom[1]}, ${dom[2]}, 0.34) 0%, rgba(10, 13, 18, 0.72) 72%, rgba(8, 10, 14, 0.88) 100%)`,
        }}
      />
      {/* Reflejo diagonal sutil de cristal estilo reproductor audiófilo */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(108deg, rgba(255,255,255,0.12) 0%, rgba(255,255,255,0.03) 50%, transparent 50.4%)',
        }}
      />

      {/* Cabecera superior: flecha abajo (volver) + título/artista centrados + menú ⋯ */}
      <header className="relative z-20 flex h-12 shrink-0 items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onExitCompact()}
          title="Volver a la biblioteca completa"
          className="surco-transition flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-white/85 hover:bg-white/12 hover:text-white"
        >
          <ChevronDown className="h-5.5 w-5.5" strokeWidth={2.2} />
        </button>

        <div className="min-w-0 flex-1 text-center">
          <h1 className="truncate text-[16px] font-bold tracking-tight text-white">
            {track?.title ?? 'Sin reproducción'}
          </h1>
          <p className="truncate text-[12.5px] font-medium text-white/75">
            {track?.artist ?? 'Tu biblioteca local'}
          </p>
        </div>

        <div className="relative shrink-0" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            title="Opciones de la canción y modo compacto"
            className="surco-transition flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-white/85 hover:bg-white/12 hover:text-white"
          >
            <MoreHorizontal className="h-5 w-5" strokeWidth={2.2} />
          </button>

          {menuOpen && (
            <div className="animate-pop-in absolute top-10 right-0 z-40 w-56 rounded-xl bg-[#1f2228]/95 p-1.5 shadow-[0_20px_44px_rgba(0,0,0,0.72)] ring-1 ring-white/15 backdrop-blur-md">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onToggleAlwaysOnTop();
                }}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-white hover:bg-white/10"
              >
                {alwaysOnTop ? (
                  <PinOff className="h-4 w-4 text-[var(--accent)]" />
                ) : (
                  <Pin className="h-4 w-4 text-[#b8bcc4]" />
                )}
                <span>{alwaysOnTop ? 'Desfijar ventana' : 'Siempre encima'}</span>
              </button>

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
                    <span>Cambiar portada de canción</span>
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
                    <span>Cargar letra (.lrc / .txt)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setLyricsDraft(track.lyrics ?? '');
                      setEditingLyrics(true);
                      onStageModeChange('Lyrics');
                    }}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-white hover:bg-white/10"
                  >
                    <Pencil className="h-4 w-4 text-[#b8bcc4]" />
                    <span>Editar / pegar letra</span>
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
                      <span>Quitar video asociado</span>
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
                      <span>Asociar video Canvas</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onExportTrackVideo();
                    }}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-white hover:bg-white/10"
                  >
                    <Download className="h-4 w-4 text-[var(--accent)]" />
                    <span>Exportar a MP4</span>
                  </button>
                </>
              )}

              <div className="my-1 border-t border-white/10" />
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onExitCompact('VinylEditor');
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
                  onExitCompact('InterfaceStyle');
                }}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-white hover:bg-white/10"
              >
                <SlidersHorizontal className="h-4 w-4 text-[#b8bcc4]" />
                <span>Editar estilo y paletas…</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Selector discreto Portada | Disco | Letra (+ Video si hay) */}
      <div className="relative z-10 flex justify-center py-1">
        <div className="inline-flex items-center gap-1 rounded-full bg-black/30 p-1 ring-1 ring-white/12 backdrop-blur-md">
          {(
            [
              ['Cover', 'Portada'],
              ['Vinyl', 'Disco'],
              ['Lyrics', 'Letra'],
              ...(videoUrl ? ([['Video', 'Video']] as const) : []),
            ] as Array<[StageViewMode, string]>
          ).map(([modeKey, label]) => {
            const active = effectiveStage === modeKey;
            return (
              <button
                key={modeKey}
                type="button"
                onClick={() => {
                  setEditingLyrics(false);
                  onStageModeChange(modeKey);
                }}
                className="surco-transition cursor-pointer rounded-full px-3 py-1 text-[11.5px] font-semibold"
                style={{
                  backgroundColor: active ? 'rgba(255,255,255,0.92)' : 'transparent',
                  color: active ? '#0b0d10' : 'rgba(255,255,255,0.75)',
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Escenario cuadrado protagonista (~306x306) */}
      <div className="relative z-10 flex flex-1 items-center justify-center py-2">
        <div className="relative aspect-square w-full max-w-[310px]">
          {effectiveStage === 'Cover' && (
            <div className="group relative h-full w-full overflow-hidden rounded-2xl bg-[#181a1f] shadow-[0_24px_54px_rgba(0,0,0,0.62)] ring-1 ring-white/10">
              {cover?.data_url ? (
                <img
                  src={cover.data_url}
                  alt={track?.title ?? 'Portada'}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center">
                  <Music className="h-16 w-16 text-white/40" />
                </div>
              )}
              {/* Brillo diagonal cristalino sutil sobre la carátula */}
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'linear-gradient(110deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.03) 48%, transparent 48.6%)',
                }}
              />
              {track && (
                <button
                  type="button"
                  onClick={() => onPickTrackCover(track.id)}
                  title="Cambiar portada de esta canción"
                  className="surco-transition absolute right-2.5 bottom-2.5 flex cursor-pointer items-center gap-1.5 rounded-full bg-black/70 px-3 py-1.5 text-[11px] font-semibold text-white opacity-0 backdrop-blur-sm group-hover:opacity-100 hover:bg-black/90"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>Cambiar portada</span>
                </button>
              )}
            </div>
          )}

          {effectiveStage === 'Vinyl' && (
            <div className="flex h-full w-full items-center justify-center rounded-2xl bg-black/25 p-2 shadow-[0_24px_54px_rgba(0,0,0,0.5)] ring-1 ring-white/10 backdrop-blur-sm">
              <VinylTurntable
                maxSize={292}
                turntableRef={turntableRef}
                config={vinyl}
                coverUrl={cover?.data_url}
                dominantColor={dom}
                accentColor={appearance.accent_color}
                trackTitle={track?.title ?? 'Sin pista'}
                trackArtist={track?.artist ?? 'Tu biblioteca'}
                isPlaying={isPlaying}
                progress={ratio}
                onTogglePlayPause={onTogglePlayPause}
              />
            </div>
          )}

          {effectiveStage === 'Video' && videoUrl && (
            <div
              onClick={onTogglePlayPause}
              className="h-full w-full cursor-pointer overflow-hidden rounded-2xl bg-black shadow-[0_24px_54px_rgba(0,0,0,0.62)] ring-1 ring-white/12"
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
            <div className="flex h-full w-full flex-col overflow-hidden rounded-2xl bg-black/38 p-4 shadow-[0_24px_54px_rgba(0,0,0,0.5)] ring-1 ring-white/12 backdrop-blur-md">
              {editingLyrics && track ? (
                <div className="flex h-full flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold tracking-wider text-white/70 uppercase">
                      Editar letra (soporta [mm:ss.xx])
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingLyrics(false)}
                      className="cursor-pointer text-[11px] text-white/70 hover:text-white"
                    >
                      Cancelar
                    </button>
                  </div>
                  <textarea
                    value={lyricsDraft}
                    onChange={(e) => setLyricsDraft(e.target.value)}
                    placeholder="[00:12.00] Escribe o pega la letra aquí..."
                    className="surco-scroll min-h-0 flex-1 resize-none rounded-lg bg-black/45 p-2.5 text-[12.5px] leading-relaxed text-white placeholder-white/40 outline-none ring-1 ring-white/15 focus:ring-white/40"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateTrackLyrics(track.id, lyricsDraft);
                      setEditingLyrics(false);
                    }}
                    className="cursor-pointer rounded-full py-1.5 text-[12px] font-bold text-black"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    Guardar letra
                  </button>
                </div>
              ) : parsedLyrics.lines.length > 0 ? (
                <div className="surco-scroll flex-1 space-y-2.5 overflow-y-auto pr-1 text-center">
                  {parsedLyrics.lines.map((line, idx) => {
                    const isActive = parsedLyrics.synced && idx === activeLyricIdx;
                    const isPast =
                      parsedLyrics.synced && activeLyricIdx >= 0 && idx < activeLyricIdx;
                    return (
                      <button
                        key={`${idx}-${line.text.slice(0, 10)}`}
                        ref={isActive ? activeLyricRef : undefined}
                        type="button"
                        onClick={() => {
                          if (line.timeSecs !== null) onSeek(line.timeSecs);
                        }}
                        className={`block w-full rounded-lg px-2 py-1 text-center transition-all duration-200 ${
                          line.timeSecs !== null ? 'cursor-pointer hover:bg-white/10' : 'cursor-default'
                        }`}
                        style={{
                          fontSize: isActive ? '16px' : '13.5px',
                          fontWeight: isActive ? 800 : 500,
                          color: isActive
                            ? '#ffffff'
                            : isPast
                              ? 'rgba(255,255,255,0.42)'
                              : 'rgba(255,255,255,0.68)',
                          transform: isActive ? 'scale(1.03)' : 'scale(1)',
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
                  <p className="text-[13.5px] font-bold text-white">Sin letra cargada</p>
                  <p className="mt-1 max-w-[210px] text-[11.5px] text-white/65">
                    Carga un archivo `.lrc` sincronizado o escribe la letra para esta canción.
                  </p>
                  {track && (
                    <div className="mt-3.5 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onPickTrackLyrics(track.id)}
                        className="cursor-pointer rounded-full bg-white px-3 py-1.5 text-[11.5px] font-bold text-black hover:scale-105"
                      >
                        Cargar .lrc
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setLyricsDraft('');
                          setEditingLyrics(true);
                        }}
                        className="cursor-pointer rounded-full bg-white/15 px-3 py-1.5 text-[11.5px] font-semibold text-white hover:bg-white/25"
                      >
                        Escribir
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Línea técnica audiófila + badge HQ / Hi-Res */}
      <div className="relative z-10 flex items-center justify-center gap-2 pb-2 text-center">
        {specs.summary && (
          <span className="tabular-nums text-[11.5px] font-medium tracking-tight text-white/75">
            {specs.summary}
          </span>
        )}
        {specs.badge && (
          <span
            className="rounded px-1.5 py-0.5 text-[9.5px] font-extrabold tracking-wide text-black"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            {specs.badge}
          </span>
        )}
        {exportingVideo && (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
        )}
      </div>

      {/* Controles grandes de reproducción fieles a la referencia */}
      <div className="relative z-10 flex items-center justify-between px-3 pb-3">
        <button
          type="button"
          onClick={onCycleShuffleMode}
          title={
            shuffleMode === 'Off'
              ? 'Aleatorio desactivado'
              : shuffleMode === 'Random'
                ? 'Aleatorio libre'
                : 'Aleatorio temático activo'
          }
          className="surco-transition flex h-9 w-9 cursor-pointer items-center justify-center rounded-full hover:bg-white/10"
          style={{ color: shuffleMode !== 'Off' ? 'var(--accent)' : 'rgba(255,255,255,0.68)' }}
        >
          {shuffleMode === 'Thematic' ? (
            <Sparkles className="h-4.5 w-4.5" strokeWidth={2.1} />
          ) : (
            <Shuffle className="h-4.5 w-4.5" strokeWidth={2.1} />
          )}
        </button>

        <div className="flex items-center gap-6">
          <button
            type="button"
            onClick={onPrev}
            title="Anterior"
            className="surco-transition cursor-pointer text-white/90 hover:scale-110 hover:text-white"
          >
            <SkipBack className="h-7 w-7 fill-current" />
          </button>

          <button
            type="button"
            onClick={onTogglePlayPause}
            aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
            className="surco-play-scale flex h-12 w-12 cursor-pointer items-center justify-center rounded-full text-white hover:bg-white/10"
          >
            {isPlaying ? (
              <Pause className="h-9 w-9 fill-white" />
            ) : (
              <Play className="ml-0.5 h-9 w-9 fill-white" />
            )}
          </button>

          <button
            type="button"
            onClick={onNext}
            title="Siguiente"
            className="surco-transition cursor-pointer text-white/90 hover:scale-110 hover:text-white"
          >
            <SkipForward className="h-7 w-7 fill-current" />
          </button>
        </div>

        <button
          type="button"
          disabled={!track}
          onClick={() => track && onToggleFavorite(track.id)}
          title={track?.favorite ? 'Quitar de Tus me gusta' : 'Guardar en Tus me gusta'}
          className="surco-transition flex h-9 w-9 cursor-pointer items-center justify-center rounded-full hover:bg-white/10 disabled:opacity-40"
        >
          <Heart
            className="h-4.5 w-4.5"
            strokeWidth={2.1}
            style={{
              color: track?.favorite ? 'var(--accent)' : 'rgba(255,255,255,0.68)',
              fill: track?.favorite ? 'var(--accent)' : 'none',
            }}
          />
        </button>
      </div>

      {/* Barra de progreso fina con punto siempre visible y contador centrado */}
      <div className="relative z-10 space-y-1.5">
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
          className="relative flex h-4 cursor-pointer items-center"
        >
          <div className="relative h-[3px] w-full rounded-full bg-white/25">
            <div
              className="relative h-full rounded-full"
              style={{
                width: `${(ratio * 100).toFixed(2)}%`,
                backgroundColor: 'var(--accent)',
              }}
            >
              <span
                className="absolute top-1/2 -right-1.5 h-3 w-3 -translate-y-1/2 rounded-full shadow-[0_1px_5px_rgba(0,0,0,0.6)] transition-transform duration-150"
                style={{
                  backgroundColor: 'var(--accent)',
                  transform: dragging ? 'scale(1.25)' : 'scale(1)',
                }}
              />
            </div>
          </div>
        </div>

        <div className="tabular-nums flex items-center justify-between text-[11px] font-medium text-white/65">
          <span>{formatTime(positionSecs)}</span>
          <span>
            {queueTotal > 0 ? `${queueIndex + 1} / ${queueTotal}` : '0 / 0'}
          </span>
          <span>{formatTime(maxDur)}</span>
        </div>
      </div>
    </div>
  );
}
