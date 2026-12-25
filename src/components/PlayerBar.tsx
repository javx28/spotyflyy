// Barra inferior de reproducción estilo Spotify Desktop con formato de iconos limpio a la derecha.

import {
  Heart,
  Maximize2,
  Mic2,
  Music,
  PanelRight,
  Pause,
  PictureInPicture2,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useRef, useState } from 'react';
import type {
  CoverPayload,
  MainView,
  RepeatMode,
  RightTab,
  ShuffleMode,
  StageViewMode,
  Track,
} from '../types/surco';
import { albumArtist, formatTime } from '../utils/format';

interface PlayerBarProps {
  currentTrack: Track | null;
  covers: Record<string, CoverPayload>;
  isPlaying: boolean;
  positionSecs: number;
  durationSecs: number;
  volume: number;
  muted: boolean;
  shuffleMode: ShuffleMode;
  activeTheme: string | null;
  repeat: RepeatMode;
  rightPanelOpen: boolean;
  activeRightTab: RightTab;
  stageViewMode: StageViewMode;
  onTogglePlayPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (secs: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleMuted: () => void;
  onCycleShuffleMode: () => void;
  onCycleRepeat: () => void;
  onToggleFavorite: (trackId: number) => void;
  onToggleLyrics: () => void;
  onToggleRightPanel: () => void;
  onEnterCompact: () => void;
  onOpenFocusMode: () => void;
  onNavigate: (view: MainView) => void;
}

export function PlayerBar({
  currentTrack,
  covers,
  isPlaying,
  positionSecs,
  durationSecs,
  volume,
  muted,
  shuffleMode,
  activeTheme,
  repeat,
  rightPanelOpen,
  activeRightTab,
  stageViewMode,
  onTogglePlayPause,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMuted,
  onCycleShuffleMode,
  onCycleRepeat,
  onToggleFavorite,
  onToggleLyrics,
  onToggleRightPanel,
  onEnterCompact,
  onOpenFocusMode,
  onNavigate,
}: PlayerBarProps) {
  const coverUrl = currentTrack ? covers[currentTrack.cover_key]?.data_url : undefined;
  const maxDur = Math.max(durationSecs, currentTrack?.duration_secs ?? 0, 1);
  const progressRatio = Math.max(0, Math.min(1, positionSecs / maxDur));
  const effectiveVolume = muted ? 0 : volume;
  const lyricsActive =
    rightPanelOpen && activeRightTab === 'NowPlaying' && stageViewMode === 'Lyrics';

  const shuffleTitle =
    shuffleMode === 'Off'
      ? 'Aleatorio: desactivado (clic para activar)'
      : shuffleMode === 'Random'
        ? 'Aleatorio libre (clic para Aleatorio temático)'
        : `Aleatorio temático activo${activeTheme ? `: ${activeTheme}` : ''} (clic para desactivar)`;

  return (
    <footer
      className="surco-panel relative z-20 mx-2.5 mb-2.5 grid h-[68px] shrink-0 grid-cols-[minmax(180px,28%)_minmax(300px,1fr)_minmax(180px,28%)] items-center gap-3 px-3"
    >
      {/* Izquierda: carátula + título + artista + corazón */}
      <div className="flex min-w-0 items-center gap-2.5 xl:gap-3">
        {currentTrack ? (
          <>
            <button
              type="button"
              onClick={() =>
                onOpenFocusMode()
              }
              title="Abrir vista inmersiva"
              aria-label={`Abrir vista inmersiva de ${currentTrack.title}`}
              className="group relative h-12 w-12 shrink-0 cursor-pointer overflow-hidden rounded-lg bg-white/8"
            >
              {coverUrl ? (
                <img
                  key={coverUrl}
                  src={coverUrl}
                  alt={currentTrack.album}
                  className="song-in h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center">
                  <Music className="h-5 w-5 text-[#9c9c9c]" />
                </div>
              )}
              <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                <Maximize2 className="h-4 w-4 text-white" strokeWidth={2.1} />
              </span>
            </button>

            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() =>
                  onOpenFocusMode()
                }
                title="Abrir vista inmersiva"
                className="block max-w-full cursor-pointer truncate text-left text-[13px] font-semibold text-white hover:underline xl:text-[13.5px]"
              >
                {currentTrack.title}
              </button>
              <button
                type="button"
                onClick={() =>
                  onNavigate({
                    kind: 'AlbumDetail',
                    album: currentTrack.album,
                    artist: albumArtist(currentTrack),
                  })
                }
                className="block max-w-full cursor-pointer truncate text-left text-[11px] text-[#a7a7a7] hover:text-white hover:underline xl:text-[11.5px]"
              >
                {currentTrack.artist}
              </button>
            </div>

            <button
              type="button"
              onClick={() => onToggleFavorite(currentTrack.id)}
              title={
                currentTrack.favorite
                  ? 'Quitar de Tus me gusta'
                  : 'Guardar en Tus me gusta'
              }
              className="surco-transition flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full hover:scale-110"
            >
              <Heart
                className="h-4 w-4"
                strokeWidth={2.1}
                style={{
                  color: currentTrack.favorite ? 'var(--accent)' : '#a7a7a7',
                  fill: currentTrack.favorite ? 'var(--accent)' : 'none',
                }}
              />
            </button>
          </>
        ) : (
          <div className="flex items-center gap-3 text-[#8a8a8a]">
            <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-white/8">
              <Music className="h-5 w-5" />
            </div>
            <span className="truncate text-[13px]">Sin reproducción activa</span>
          </div>
        )}
      </div>

      {/* Centro: botones de transporte + barra de progreso */}
      <div className="mx-auto flex w-full max-w-[560px] flex-col items-center">
        <div className="flex items-center gap-3.5 xl:gap-4">
          <button
            type="button"
            onClick={onCycleShuffleMode}
            title={shuffleTitle}
            className="surco-transition relative flex h-8 w-8 cursor-pointer items-center justify-center rounded-full hover:scale-105 hover:text-white"
            style={{ color: shuffleMode !== 'Off' ? 'var(--accent)' : '#b3b3b3' }}
          >
            {shuffleMode === 'Thematic' ? (
              <Sparkles className="h-4 w-4" strokeWidth={2.2} />
            ) : (
              <Shuffle className="h-4 w-4" strokeWidth={2.1} />
            )}
            {shuffleMode !== 'Off' && (
              <span
                className="absolute bottom-0.5 h-1 w-1 rounded-full"
                style={{ backgroundColor: 'var(--accent)' }}
              />
            )}
          </button>

          <button
            type="button"
            onClick={onPrev}
            title="Anterior"
            className="surco-transition flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#b3b3b3] hover:scale-105 hover:text-white"
          >
            <SkipBack className="h-4.5 w-4.5 fill-current" />
          </button>

          <button
            type="button"
            onClick={onTogglePlayPause}
            aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
            className="surco-play-scale flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-full bg-white text-black shadow-md xl:h-9 xl:w-9"
          >
            {isPlaying ? (
              <Pause className="h-4.5 w-4.5 fill-black" />
            ) : (
              <Play className="ml-0.5 h-4.5 w-4.5 fill-black" />
            )}
          </button>

          <button
            type="button"
            onClick={onNext}
            title="Siguiente"
            className="surco-transition flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#b3b3b3] hover:scale-105 hover:text-white"
          >
            <SkipForward className="h-4.5 w-4.5 fill-current" />
          </button>

          <button
            type="button"
            onClick={onCycleRepeat}
            title={
              repeat === 'Off'
                ? 'Repetir: desactivado'
                : repeat === 'All'
                  ? 'Repetir todo'
                  : 'Repetir una canción'
            }
            className="surco-transition relative flex h-8 w-8 cursor-pointer items-center justify-center rounded-full hover:scale-105 hover:text-white"
            style={{ color: repeat !== 'Off' ? 'var(--accent)' : '#b3b3b3' }}
          >
            {repeat === 'One' ? (
              <Repeat1 className="h-4.5 w-4.5" strokeWidth={2.1} />
            ) : (
              <Repeat className="h-4 w-4" strokeWidth={2.1} />
            )}
            {repeat !== 'Off' && (
              <span
                className="absolute bottom-0.5 h-1 w-1 rounded-full"
                style={{ backgroundColor: 'var(--accent)' }}
              />
            )}
          </button>
        </div>

        <div className="mt-0.5 flex w-full items-center gap-2">
          <span className="tabular-nums w-9 text-right text-[11px] font-medium text-[#a7a7a7]">
            {formatTime(positionSecs)}
          </span>
          <SpotifyRangeSlider
            ratio={progressRatio}
            onScrub={(r) => onSeek(r * maxDur)}
            ariaLabel="Progreso de reproducción"
          />
          <span className="tabular-nums w-9 text-[11px] font-medium text-[#a7a7a7]">
            {formatTime(maxDur)}
          </span>
        </div>
      </div>

      {/* Derecha: Letra • Ahora suena • Volumen • Compacto • Inmersivo */}
      <div className="flex min-w-0 items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={onToggleLyrics}
          title={lyricsActive ? 'Ocultar letra' : 'Ver letra'}
          aria-label="Letra"
          className="surco-transition flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full hover:scale-105 hover:text-white"
          style={{ color: lyricsActive ? 'var(--accent)' : '#b3b3b3' }}
        >
          <Mic2 className="h-4 w-4" strokeWidth={2} />
        </button>

        <button
          type="button"
          onClick={onToggleRightPanel}
          title={rightPanelOpen ? 'Ocultar panel derecho' : 'Mostrar vista Ahora suena'}
          aria-label="Ahora suena"
          className="surco-transition flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full hover:scale-105 hover:text-white"
          style={{ color: rightPanelOpen ? 'var(--accent)' : '#b3b3b3' }}
        >
          <PanelRight className="h-4 w-4" strokeWidth={2} />
        </button>

        {/* En ventana angosta el volumen sale al pasar por el altavoz */}
        <div className="group/vol relative flex shrink-0 items-center">
          <button
            type="button"
            onClick={onToggleMuted}
            title={muted ? 'Activar sonido' : 'Silenciar'}
            aria-label={muted ? 'Activar sonido' : 'Silenciar'}
            className="surco-transition flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#b3b3b3] hover:scale-105 hover:text-white"
          >
            {muted || effectiveVolume <= 0.01 ? (
              <VolumeX className="h-4 w-4" strokeWidth={2} />
            ) : (
              <Volume2 className="h-4 w-4" strokeWidth={2} />
            )}
          </button>
          <div className="surco-volume w-20 xl:w-24">
            <SpotifyRangeSlider ratio={effectiveVolume} onScrub={onVolumeChange} ariaLabel="Volumen" step={0.05} />
          </div>
        </div>

        <button
          type="button"
          onClick={onEnterCompact}
          title="Modo compacto"
          aria-label="Modo compacto"
          className="surco-transition flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#b3b3b3] hover:scale-105 hover:text-white"
        >
          <PictureInPicture2 className="h-4 w-4" strokeWidth={2} />
        </button>

        <button
          type="button"
          onClick={() => onOpenFocusMode()}
          title="Vista inmersiva"
          aria-label="Vista inmersiva"
          className="surco-transition flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#b3b3b3] hover:scale-105 hover:text-white"
        >
          <Maximize2 className="h-4 w-4" strokeWidth={2} />
        </button>
      </div>
    </footer>
  );
}

function SpotifyRangeSlider({
  ratio,
  onScrub,
  ariaLabel,
  step,
}: {
  ratio: number;
  onScrub: (ratio: number) => void;
  ariaLabel: string;
  /// Cuánto mueven la rueda y las flechas; sin él, las flechas saltan 5 segundos en toda la app.
  step?: number;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  const computeRatio = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return ratio;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };

  return (
    <div
      ref={trackRef}
      role="slider"
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(ratio * 100)}
      tabIndex={0}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        setDragging(true);
        onScrub(computeRatio(e.clientX));
      }}
      onPointerMove={(e) => {
        if (!dragging) return;
        onScrub(computeRatio(e.clientX));
      }}
      onPointerUp={(e) => {
        if (!dragging) return;
        setDragging(false);
        onScrub(computeRatio(e.clientX));
      }}
      onPointerCancel={() => setDragging(false)}
      onWheel={(e) => {
        if (step && e.deltaY) onScrub(Math.max(0, Math.min(1, ratio - Math.sign(e.deltaY) * step)));
      }}
      onKeyDown={(e) => {
        const way = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
        if (!step || !way) return;
        e.preventDefault();
        e.stopPropagation();
        onScrub(Math.max(0, Math.min(1, ratio + way * step)));
      }}
      className={`spotify-slider-track flex-1 ${dragging ? 'dragging' : ''}`}
    >
      <div className="spotify-slider-rail">
        <div
          className="spotify-slider-fill"
          style={{ width: `${(Math.max(0, Math.min(1, ratio)) * 100).toFixed(2)}%` }}
        >
          <span className="spotify-slider-knob" />
        </div>
      </div>
    </div>
  );
}
