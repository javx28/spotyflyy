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
  Pause,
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
import type { ReactNode } from 'react';
import type {
  AppearanceConfig,
  CoverPayload,
  RightTab,
  ShuffleMode,
  Track,
} from '../types/surco';
import { formatTime } from '../utils/format';
import { SoftCover } from './SoftCover';
import { formatAudioSpecs } from '../utils/lyrics';

interface CompactPlayerProps {
  track: Track | null;
  cover?: CoverPayload;
  stage: ReactNode;
  appearance: AppearanceConfig;
  isPlaying: boolean;
  positionSecs: number;
  durationSecs: number;
  queueIndex: number;
  queueTotal: number;
  shuffleMode: ShuffleMode;
  alwaysOnTop: boolean;
  exportingVideo: boolean;
  onExitCompact: (targetTab?: RightTab) => void;
  onToggleAlwaysOnTop: () => void;
  onTogglePlayPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (secs: number) => void;
  onCycleShuffleMode: () => void;
  onToggleFavorite: (trackId: number) => void;
  onPickTrackCover: (trackId: number) => void;
  onEditLyrics: (trackId: number) => void;
  onPickTrackVideo: (trackId: number) => void;
  onClearTrackVideo: (trackId: number) => void;
  onExportTrackVideo: () => void;
}

export function CompactPlayer({
  track,
  cover,
  stage,
  appearance,
  isPlaying,
  positionSecs,
  durationSecs,
  queueIndex,
  queueTotal,
  shuffleMode,
  alwaysOnTop,
  exportingVideo,
  onExitCompact,
  onToggleAlwaysOnTop,
  onTogglePlayPause,
  onPrev,
  onNext,
  onSeek,
  onCycleShuffleMode,
  onToggleFavorite,
  onPickTrackCover,
  onEditLyrics,
  onPickTrackVideo,
  onClearTrackVideo,
  onExportTrackVideo,
}: CompactPlayerProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [dragging, setDragging] = useState(false);

  const menuRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);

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

  const specs = useMemo(() => formatAudioSpecs(track), [track]);
  const maxDur = Math.max(durationSecs, track?.duration_secs ?? 0, 1);
  const ratio = Math.max(0, Math.min(1, positionSecs / maxDur));
  const bgOpacity = appearance.window_transparency
    ? 0.6 + appearance.panel_opacity * 0.3
    : Math.max(0.65, appearance.panel_opacity);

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
        backgroundColor: `rgba(16, 16, 18, ${bgOpacity.toFixed(3)})`,
      }}
    >
      {/* Fondo atmosférico muy difuminado tomado de la carátula individual de la canción */}
      <SoftCover url={cover?.data_url} opacity={appearance.window_transparency ? 0.35 : 0.6} />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background: 'linear-gradient(180deg, rgba(12, 12, 14, 0.35), rgba(12, 12, 14, 0.68))',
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
            <div className="animate-pop-in absolute top-10 right-0 z-40 w-56 surco-pop rounded-xl p-1.5">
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
                      onEditLyrics(track.id);
                    }}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-white hover:bg-white/10"
                  >
                    <FileText className="h-4 w-4 text-[#b8bcc4]" />
                    <span>Letra…</span>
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

      <div className="relative z-10 mx-auto flex w-full max-w-[310px] flex-1 items-center justify-center py-1">
        {stage}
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
            className="rounded px-1.5 py-0.5 text-[9.5px] font-bold text-white/85 ring-1 ring-white/35"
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
                backgroundColor: '#ffffff',
              }}
            >
              <span
                className="absolute top-1/2 -right-1.5 h-3 w-3 -translate-y-1/2 rounded-full shadow-[0_1px_5px_rgba(0,0,0,0.6)] transition-transform duration-150"
                style={{
                  backgroundColor: '#ffffff',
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
