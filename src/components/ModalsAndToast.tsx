// Modales y avisos visuales: añadir a playlist, overlay de drag & drop, Vista Inmersiva limpia y toast.

import {
  ChevronDown,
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
  Pause,
  Play,
  Plus,
  Search,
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
import type { ReactNode } from 'react';
import type {
  CoverPayload,
  Playlist,
  RightTab,
  ShuffleMode,
  Track,
} from '../types/surco';
import { useDismiss, useEscape } from '../utils/dismiss';
import { formatTime } from '../utils/format';
import { SoftCover } from './SoftCover';
import { LyricsLanguageSwitch, type LyricsLanguage } from './SongStage';
import { formatAudioSpecs, searchLyrics } from '../utils/lyrics';

/// Pregunta antes de algo que no se puede deshacer.
export function ConfirmModal({
  title,
  body,
  action,
  run,
  onClose,
}: {
  title: string;
  body: string;
  action: string;
  run: () => void;
  onClose: () => void;
}) {
  useEscape(onClose);
  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/65 p-4"
      onClick={onClose}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-body"
        className="surco-pop animate-pop-in w-full max-w-sm rounded-2xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="confirm-title" className="text-[16px] font-semibold text-balance break-words text-white">
          {title}
        </h3>
        <p id="confirm-body" className="mt-1.5 text-[13px] leading-relaxed text-pretty text-[#c4c4c4]">
          {body}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="surco-pill bg-white/10 text-white hover:bg-white/18"
          >
            Cancelar
          </button>
          <button
            type="button"
            autoFocus
            onClick={() => {
              onClose();
              run();
            }}
            className="surco-pill bg-white text-black hover:bg-white/88"
          >
            {action}
          </button>
        </div>
      </div>
    </div>
  );
}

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
  useEscape(onClose);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/65 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-title"
        className="animate-pop-in surco-pop w-full max-w-sm rounded-2xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 id="add-title" className="text-[16px] font-semibold text-white">
              Añadir a playlist
            </h3>
            <p className="mt-0.5 truncate text-[12.5px] text-[#c4c4c4]">{track.title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="surco-transition flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#a7a7a7] hover:bg-white/10 hover:text-white"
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
                    className="shrink-0 pl-3 text-[11.5px] font-medium"
                    style={{ color: alreadyIn ? 'var(--accent)' : '#9c9c9c' }}
                  >
                    {alreadyIn
                      ? 'Añadida'
                      : `${pl.track_ids.length} ${pl.track_ids.length === 1 ? 'canción' : 'canciones'}`}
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
            aria-label="Nombre de la nueva playlist"
            maxLength={100}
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
            className="surco-transition flex cursor-pointer items-center gap-1 rounded-full px-3.5 py-1.5 text-[12px] font-bold surco-accent disabled:cursor-default disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Crear</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/// Añade o corrige la letra: buscándola en internet, desde un archivo o escribiéndola.
export function LyricsModal({
  track,
  language,
  onPickFile,
  onSave,
  onClose,
}: {
  track: Track;
  language: LyricsLanguage;
  onPickFile: () => void;
  onSave: (lyrics: string) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(track.lyrics ?? '');
  const [searching, setSearching] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  useEscape(onClose);

  const search = async () => {
    setSearching(true);
    setNotice(null);
    try {
      const found = await searchLyrics(track);
      if (found) {
        setDraft(found);
        setNotice(
          found.startsWith('[')
            ? 'Encontrada y sincronizada. Revísala y guárdala.'
            : 'Encontrada, pero sin tiempos: no avanzará con la música.'
        );
      } else {
        setNotice('No encontré la letra de esta canción. Puedes pegarla aquí.');
      }
    } catch {
      setNotice('No pude buscar la letra. Revisa tu conexión e inténtalo de nuevo.');
    } finally {
      setSearching(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/65 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="lyrics-title"
        className="surco-pop animate-pop-in flex max-h-full w-full max-w-lg flex-col rounded-2xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 id="lyrics-title" className="text-[16px] font-bold text-white">
              Letra
            </h3>
            <p className="mt-0.5 truncate text-[12.5px] text-[#c4c4c4]">
              {track.title}, {track.artist}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="surco-transition flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#c4c4c4] hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={searching}
            onClick={() => void search()}
            className="surco-transition flex cursor-pointer items-center gap-1.5 rounded-full bg-white/12 px-3.5 py-1.5 text-[12.5px] font-semibold text-white hover:bg-white/20 disabled:cursor-default disabled:opacity-60"
          >
            {searching ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Search className="h-3.5 w-3.5" />
            )}
            <span>{searching ? 'Buscando…' : 'Buscar en internet'}</span>
          </button>
          <button
            type="button"
            onClick={onPickFile}
            className="surco-transition flex cursor-pointer items-center gap-1.5 rounded-full bg-white/12 px-3.5 py-1.5 text-[12.5px] font-semibold text-white hover:bg-white/20"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Cargar archivo</span>
          </button>
        </div>

        <textarea
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-label="Texto de la letra"
          placeholder="[00:12.00] Escribe o pega la letra aquí"
          className="surco-scroll mt-3 h-64 min-h-24 resize-none rounded-xl bg-black/35 p-3 text-[13px] leading-relaxed text-white placeholder-[#a8a8a8] ring-1 ring-white/12 outline-none select-text focus:ring-white/45"
        />
        <p role="status" className="mt-2 min-h-[18px] text-[12px] text-[#d0d0d0]">
          {notice}
        </p>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-[12.5px] text-[#d0d0d0]">
            Verla en
            <LyricsLanguageSwitch {...language} />
          </div>
          <button
            type="button"
            onClick={() => onSave(draft)}
            className="surco-play-scale cursor-pointer rounded-full px-5 py-2 text-[13px] font-bold surco-accent"
          >
            Guardar letra
          </button>
        </div>
      </div>
    </div>
  );
}

export function FocusCanvasModal({
  track,
  cover,
  stage,
  stylePicker,
  lyrics,
  closing,
  onClosed,
  isPlaying,
  positionSecs,
  durationSecs,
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
  onEditLyrics,
  onPickTrackVideo,
  onClearTrackVideo,
  onOpenRightTab,
  onExportVideo,
  onClose,
}: {
  track: Track | null;
  cover?: CoverPayload;
  stage: ReactNode;
  stylePicker: ReactNode;
  lyrics: ReactNode;
  closing: boolean;
  onClosed: () => void;
  isPlaying: boolean;
  positionSecs: number;
  durationSecs: number;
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
  onEditLyrics: (trackId: number) => void;
  onPickTrackVideo: (trackId: number) => void;
  onClearTrackVideo: (trackId: number) => void;
  onOpenRightTab: (tab: RightTab) => void;
  onExportVideo: () => void;
  onClose: () => void;
}) {
  const progressRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const lastWheelRef = useRef<number>(0);

  const [dragging, setDragging] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const maxDur = Math.max(durationSecs, track?.duration_secs ?? 0, 1);
  const ratio = Math.max(0, Math.min(1, positionSecs / maxDur));
  const specs = useMemo(() => formatAudioSpecs(track), [track]);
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

  useDismiss(menuRef, menuOpen, () => setMenuOpen(false));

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
      onAnimationEnd={(e) => {
        if (closing && e.target === e.currentTarget) onClosed();
      }}
      className={`${closing ? 'focus-out' : 'focus-in'} fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#101012] text-white`}
    >
      {/* Atmósfera difuminada tomada del color dominante / carátula */}
      <SoftCover url={cover?.data_url} opacity={0.62} />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(12, 12, 14, 0.25) 0%, rgba(12, 12, 14, 0.6) 100%)',
        }}
      />

      <header className="relative z-20 flex h-13 shrink-0 items-center justify-between px-6">
        <p className="tabular-nums truncate text-[12px] text-white/55">{specs.summary}</p>
        <button
          type="button"
          onClick={onClose}
          title="Cerrar"
          aria-label="Cerrar vista inmersiva"
          className="surco-transition flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-white/75 hover:bg-white/10 hover:text-white"
        >
          <ChevronDown className="h-5.5 w-5.5" strokeWidth={2} />
        </button>
      </header>

      <div className="relative z-10 flex min-h-0 flex-1 items-center justify-center gap-[5vw] px-8">
        <section className="w-[min(46vh,80vw)] shrink-0">
          {stage}

          <div className="mt-5 flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-[20px] leading-tight font-semibold tracking-[-0.015em]">
                {track?.title ?? 'Sin canción'}
              </h2>
              <p className="mt-0.5 truncate text-[15px] text-white/65">
                {track?.artist ?? 'Elige una de tu biblioteca'}
              </p>
            </div>

            <button
              type="button"
              disabled={!track}
              onClick={() => track && onToggleFavorite(track.id)}
              title={track?.favorite ? 'Quitar de Tus me gusta' : 'Guardar en Tus me gusta'}
              aria-label="Me gusta"
              aria-pressed={track?.favorite ?? false}
              className="surco-transition flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/12 hover:bg-white/22 disabled:opacity-45"
            >
              <Heart className="h-4.5 w-4.5" fill={track?.favorite ? 'currentColor' : 'none'} strokeWidth={2} />
            </button>

            <div className="relative shrink-0" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                title="Más opciones"
                aria-label="Más opciones"
                aria-expanded={menuOpen}
                className="surco-transition flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/12 hover:bg-white/22"
              >
                {exportingVideo ? (
                  <Loader2 className="h-4.5 w-4.5 animate-spin" />
                ) : (
                  <MoreHorizontal className="h-4.5 w-4.5" strokeWidth={2} />
                )}
              </button>
          {menuOpen && (
            <div className="animate-pop-in absolute right-0 bottom-11 z-40 w-56 surco-pop rounded-xl p-1.5">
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
                      onEditLyrics(track.id);
                    }}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-white hover:bg-white/10"
                  >
                    <FileText className="h-4 w-4 text-[#b8bcc4]" />
                    <span>Letra…</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenAddToPlaylist(track.id);
                    }}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-white hover:bg-white/10"
                  >
                    <ListPlus className="h-4 w-4 text-[#b8bcc4]" />
                    <span>Añadir a playlist</span>
                  </button>
                  <button
                    type="button"
                    disabled={exportingVideo}
                    onClick={() => {
                      setMenuOpen(false);
                      onExportVideo();
                    }}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-white hover:bg-white/10 disabled:opacity-50"
                  >
                    <Share className="h-4 w-4 text-[#b8bcc4]" />
                    <span>{exportingVideo ? 'Exportando…' : 'Exportar a MP4'}</span>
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
                      <span>Quitar video</span>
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
                      <span>Asociar video…</span>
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

          <div className="mt-3">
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

          <div className="mt-1 flex items-center justify-between">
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
              <SkipBack className="h-6 w-6 fill-current" />
            </button>

            <button
              type="button"
              onClick={onTogglePlayPause}
              aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
              className="surco-play-scale flex h-14 w-14 cursor-pointer items-center justify-center rounded-full bg-white text-black shadow-lg"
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
              <SkipForward className="h-6 w-6 fill-current" />
            </button>
            <button
              type="button"
              onClick={onToggleMuted}
              title={muted ? 'Activar sonido' : 'Silenciar'}
              aria-label={muted ? 'Activar sonido' : 'Silenciar'}
              className="surco-transition flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-white/70 hover:bg-white/10 hover:text-white"
            >
              {muted ? (
                <VolumeX className="h-4.5 w-4.5" strokeWidth={2} />
              ) : (
                <Volume2 className="h-4.5 w-4.5" strokeWidth={2} />
              )}
            </button>
          </div>
        </section>

        {lyrics}
      </div>

      <div className="relative z-10 mx-auto h-[118px] w-full max-w-[600px] shrink-0 px-4 pb-3">{stylePicker}</div>
    </div>
  );
}

export function DropOverlay({ visible }: { visible: boolean }) {
  if (!visible) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/75">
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
  return (
    <div role="status" className="pointer-events-none fixed inset-x-4 bottom-24 z-[70] flex justify-center">
      {message && (
        <p
          key={message}
          className="surco-pop animate-pop-in max-w-md rounded-full px-5 py-2.5 text-center text-[13px] font-medium text-balance text-white"
        >
          {message}
        </p>
      )}
    </div>
  );
}
