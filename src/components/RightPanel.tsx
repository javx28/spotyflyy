// Panel derecho minimalista: "Ahora suena" limpio (menú ⋯ para acciones), Editor de Vinilo y Estilo.

import {
  ChevronLeft,
  CirclePlus,
  Disc3,
  Download,
  FileText,
  Film,
  Heart,
  ImagePlus,
  Loader2,
  MoreHorizontal,
  Music,
  PanelRightClose,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Ref } from 'react';
import type {
  AppearanceConfig,
  CoverPayload,
  MainView,
  RightTab,
  ShuffleMode,
  StageViewMode,
  Track,
  VinylConfig,
  VinylMaterial,
  VisualPreset,
} from '../types/surco';
import { appearancesEqual, hexToRgb, rgbToHex } from '../utils/format';
import { findActiveLyricIndex, parseLyrics } from '../utils/lyrics';
import { VinylTurntable, type VinylTurntableHandle } from './VinylTurntable';

interface RightPanelProps {
  activeTab: RightTab;
  onTabChange: (tab: RightTab) => void;
  onClose: () => void;
  currentTrack: Track | null;
  nextTrack: Track | null;
  videoUrl: string | null;
  stageViewMode: StageViewMode;
  onStageViewModeChange: (m: StageViewMode) => void;
  covers: Record<string, CoverPayload>;
  isPlaying: boolean;
  positionSecs: number;
  progress: number;
  shuffleMode: ShuffleMode;
  activeTheme: string | null;
  vinyl: VinylConfig;
  appearance: AppearanceConfig;
  builtinPresets: VisualPreset[];
  customPresets: VisualPreset[];
  exportingVideo: boolean;
  turntableRef: Ref<VinylTurntableHandle>;
  onTogglePlayPause: () => void;
  onSeek: (secs: number) => void;
  onToggleFavorite: (trackId: number) => void;
  onOpenAddToPlaylist: (trackId: number) => void;
  onPlayTrack: (trackId: number) => void;
  onNavigate: (view: MainView) => void;
  onPickTrackCover: (trackId: number) => void;
  onPickTrackLyrics: (trackId: number) => void;
  onPickTrackVideo: (trackId: number) => void;
  onClearTrackVideo: (trackId: number) => void;
  onUpdateTrackTheme: (trackId: number, genre: string, mood: string) => void;
  onExportTrackVideo: () => void;
  onVinylChange: (cfg: VinylConfig) => void;
  onResetVinyl: () => void;
  onAppearanceChange: (cfg: AppearanceConfig) => void;
  onResetAppearance: () => void;
  onSavePreset: (name: string) => void;
  onDeletePreset: (name: string) => void;
}

const TAB_TITLES: Record<RightTab, string> = {
  NowPlaying: 'Ahora suena',
  VinylEditor: 'Editor de vinilo',
  InterfaceStyle: 'Estilo e interfaz',
};

export function RightPanel({
  activeTab,
  onTabChange,
  onClose,
  currentTrack,
  nextTrack,
  videoUrl,
  stageViewMode,
  onStageViewModeChange,
  covers,
  isPlaying,
  positionSecs,
  progress,
  shuffleMode,
  activeTheme,
  vinyl,
  appearance,
  builtinPresets,
  customPresets,
  exportingVideo,
  turntableRef,
  onTogglePlayPause,
  onSeek,
  onToggleFavorite,
  onOpenAddToPlaylist,
  onPlayTrack,
  onNavigate,
  onPickTrackCover,
  onPickTrackLyrics,
  onPickTrackVideo,
  onClearTrackVideo,
  onUpdateTrackTheme,
  onExportTrackVideo,
  onVinylChange,
  onResetVinyl,
  onAppearanceChange,
  onResetAppearance,
  onSavePreset,
  onDeletePreset,
}: RightPanelProps) {
  const [presetName, setPresetName] = useState('');
  const [editingTheme, setEditingTheme] = useState(false);
  const [themeGenre, setThemeGenre] = useState('');
  const [themeMood, setThemeMood] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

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

  const coverInfo = currentTrack ? covers[currentTrack.cover_key] : undefined;
  const domColor = coverInfo?.dominant_color ?? ([64, 118, 152] as [number, number, number]);
  const parsedLyrics = useMemo(() => parseLyrics(currentTrack?.lyrics), [currentTrack?.lyrics]);
  const activeLyricIdx = useMemo(
    () =>
      parsedLyrics.synced
        ? findActiveLyricIndex(parsedLyrics.lines, positionSecs)
        : -1,
    [parsedLyrics, positionSecs]
  );

  // Sincronizar el elemento <video> Canvas con el reloj de audio real.
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !videoUrl) return;
    if (isPlaying) {
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  }, [isPlaying, videoUrl, stageViewMode, activeTab]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || !videoUrl || !Number.isFinite(v.duration) || v.duration <= 0) return;
    const expected = positionSecs % v.duration;
    if (Math.abs(v.currentTime - expected) > 1.2) {
      v.currentTime = expected;
    }
  }, [positionSecs, videoUrl]);

  const effectiveStage: StageViewMode =
    stageViewMode === 'Video' && !videoUrl ? 'Vinyl' : stageViewMode;

  return (
    <aside className="surco-panel flex h-full w-[276px] shrink-0 flex-col overflow-hidden xl:w-[308px]">
      {/* Encabezado limpio estilo Spotify Desktop */}
      <div className="relative flex items-center justify-between gap-2 px-3.5 pt-3 pb-2 xl:px-4 xl:pt-3.5 xl:pb-2.5">
        <div className="flex min-w-0 items-center gap-1.5">
          {activeTab !== 'NowPlaying' && (
            <button
              type="button"
              onClick={() => onTabChange('NowPlaying')}
              title="Volver a Ahora suena"
              aria-label="Volver a Ahora suena"
              className="surco-transition flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#b3b3b3] hover:bg-white/[0.08] hover:text-white"
            >
              <ChevronLeft className="h-4.5 w-4.5" strokeWidth={2.2} />
            </button>
          )}
          <h2 className="truncate text-[14px] font-bold tracking-tight text-white xl:text-[14.5px]">
            {activeTab === 'NowPlaying'
              ? currentTrack?.album || TAB_TITLES.NowPlaying
              : TAB_TITLES[activeTab]}
          </h2>
        </div>

        <div className="relative flex shrink-0 items-center gap-0.5" ref={menuRef}>
          {activeTab === 'NowPlaying' && (
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              title="Opciones de reproducción y diseño"
              aria-label="Opciones de Ahora suena"
              className="surco-transition flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#b3b3b3] hover:bg-white/[0.08] hover:text-white"
            >
              <MoreHorizontal className="h-4 w-4" strokeWidth={2.1} />
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            title="Ocultar panel derecho"
            aria-label="Ocultar panel derecho"
            className="surco-transition flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#9c9c9c] hover:bg-white/[0.08] hover:text-white"
          >
            <PanelRightClose className="h-4 w-4" strokeWidth={2} />
          </button>

          {menuOpen && (
            <div className="animate-pop-in absolute top-8 right-0 z-40 w-56 rounded-xl bg-[#22242a] p-1.5 shadow-[0_18px_40px_rgba(0,0,0,0.72)] ring-1 ring-white/12 backdrop-blur-md">
              {currentTrack && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onPickTrackCover(currentTrack.id);
                    }}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-white hover:bg-white/10"
                  >
                    <ImagePlus className="h-4 w-4 text-[#b3b3b3]" />
                    <span>Cambiar portada</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onPickTrackLyrics(currentTrack.id);
                    }}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-white hover:bg-white/10"
                  >
                    <FileText className="h-4 w-4 text-[#b3b3b3]" />
                    <span>Cargar letra (.lrc / .txt)</span>
                  </button>

                  {currentTrack.video_path ? (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onClearTrackVideo(currentTrack.id);
                      }}
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-white hover:bg-white/10"
                    >
                      <X className="h-4 w-4 text-[#b3b3b3]" />
                      <span>Quitar vídeo Canvas</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onPickTrackVideo(currentTrack.id);
                      }}
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-white hover:bg-white/10"
                    >
                      <Film className="h-4 w-4 text-[#b3b3b3]" />
                      <span>Asociar vídeo Canvas</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setThemeGenre(currentTrack.genre);
                      setThemeMood(currentTrack.mood);
                      setEditingTheme((v) => !v);
                    }}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-white hover:bg-white/10"
                  >
                    <Tag className="h-4 w-4 text-[#b3b3b3]" />
                    <span>Editar temática</span>
                  </button>

                  <button
                    type="button"
                    disabled={exportingVideo}
                    onClick={() => {
                      setMenuOpen(false);
                      onExportTrackVideo();
                    }}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-white hover:bg-white/10 disabled:opacity-50"
                  >
                    <Download className="h-4 w-4 text-[var(--accent)]" />
                    <span>{exportingVideo ? 'Exportando MP4…' : 'Exportar a MP4'}</span>
                  </button>

                  <div className="my-1 border-t border-white/10" />
                </>
              )}

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onTabChange('VinylEditor');
                }}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-white hover:bg-white/10"
              >
                <Disc3 className="h-4 w-4 text-[#b3b3b3]" />
                <span>Editor de vinilo…</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onTabChange('InterfaceStyle');
                }}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-white hover:bg-white/10"
              >
                <SlidersHorizontal className="h-4 w-4 text-[#b3b3b3]" />
                <span>Estilo y paletas…</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Contenido scrollable */}
      <div className="surco-scroll flex-1 overflow-y-auto px-3.5 pb-4 xl:px-4">
        {activeTab === 'NowPlaying' && (
          <div className="space-y-3.5">
            {/* Escenario protagonista limpio (Portada | Disco | Letra | Video) */}
            <div className="relative flex flex-col items-center">
              <div className="mb-2.5 inline-flex items-center gap-0.5 rounded-full bg-white/[0.06] p-0.5">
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
                      onClick={() => onStageViewModeChange(m)}
                      className="surco-transition cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                      style={{
                        backgroundColor: active ? 'rgba(255,255,255,0.9)' : 'transparent',
                        color: active ? '#0b0d10' : 'rgba(255,255,255,0.72)',
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <div className="relative flex w-full justify-center">
                {effectiveStage === 'Cover' ? (
                  <div
                    onClick={onTogglePlayPause}
                    className="relative aspect-square w-full max-w-[248px] cursor-pointer overflow-hidden rounded-xl bg-[#181a1f] shadow-[0_14px_34px_rgba(0,0,0,0.48)] xl:max-w-[274px]"
                  >
                    {coverInfo?.data_url ? (
                      <img
                        src={coverInfo.data_url}
                        alt={currentTrack?.title ?? 'Portada'}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        <Music className="h-12 w-12 text-white/40" />
                      </div>
                    )}
                  </div>
                ) : effectiveStage === 'Lyrics' ? (
                  <div className="surco-scroll h-[244px] w-full overflow-y-auto rounded-xl bg-white/[0.04] p-3 text-center">
                    {parsedLyrics.lines.length > 0 ? (
                      <div className="space-y-1.5">
                        {parsedLyrics.lines.map((line, i) => {
                          const act = parsedLyrics.synced && i === activeLyricIdx;
                          return (
                            <button
                              key={`${i}-${line.text.slice(0, 8)}`}
                              type="button"
                              onClick={() => line.timeSecs !== null && onSeek(line.timeSecs)}
                              className="block w-full cursor-pointer rounded px-1 py-0.5 text-center transition-colors hover:bg-white/10"
                              style={{
                                fontSize: act ? '13.5px' : '12px',
                                fontWeight: act ? 800 : 500,
                                color: act ? '#ffffff' : 'rgba(255,255,255,0.58)',
                              }}
                            >
                              {line.text}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
                        <FileText className="h-7 w-7 text-white/45" />
                        <p className="text-[12px] text-white/70">Sin letra cargada</p>
                        {currentTrack && (
                          <button
                            type="button"
                            onClick={() => onPickTrackLyrics(currentTrack.id)}
                            className="cursor-pointer rounded-full bg-white px-3 py-1 text-[11px] font-bold text-black"
                          >
                            Cargar .lrc
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ) : videoUrl && effectiveStage === 'Video' ? (
                  <div
                    onClick={onTogglePlayPause}
                    className="relative aspect-square w-full max-w-[248px] cursor-pointer overflow-hidden rounded-xl bg-black shadow-lg xl:max-w-[274px]"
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
                ) : (
                  <VinylTurntable
                    maxSize={244}
                    turntableRef={turntableRef}
                    config={vinyl}
                    coverUrl={coverInfo?.data_url}
                    dominantColor={domColor}
                    accentColor={appearance.accent_color}
                    trackTitle={currentTrack?.title ?? 'Sin pista'}
                    trackArtist={currentTrack?.artist ?? 'Tu biblioteca'}
                    isPlaying={isPlaying}
                    progress={progress}
                    onTogglePlayPause={onTogglePlayPause}
                  />
                )}
              </div>

              {exportingVideo && (
                <div className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-[var(--accent)]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Exportando MP4…</span>
                </div>
              )}
            </div>

            {/* Metadatos limpios de la pista + añadir a playlist + me gusta */}
            {currentTrack ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-[18px] leading-snug font-extrabold tracking-tight text-white">
                      {currentTrack.title}
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate({
                          kind: 'AlbumDetail',
                          album: currentTrack.album,
                          artist: currentTrack.artist,
                        })
                      }
                      className="mt-0.5 block max-w-full truncate text-left text-[13px] font-medium text-[#b3b3b3] hover:text-white hover:underline"
                    >
                      {currentTrack.artist}
                    </button>
                  </div>

                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => onOpenAddToPlaylist(currentTrack.id)}
                      title="Añadir a playlist"
                      aria-label="Añadir a playlist"
                      className="surco-transition flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#b3b3b3] hover:scale-110 hover:text-white"
                    >
                      <CirclePlus className="h-4.5 w-4.5" strokeWidth={2} />
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleFavorite(currentTrack.id)}
                      title={
                        currentTrack.favorite
                          ? 'Quitar de Tus me gusta'
                          : 'Guardar en Tus me gusta'
                      }
                      aria-label="Me gusta"
                      className="surco-transition flex h-8 w-8 cursor-pointer items-center justify-center rounded-full hover:scale-110"
                    >
                      <Heart
                        className="h-4.5 w-4.5"
                        strokeWidth={2.1}
                        style={{
                          color: currentTrack.favorite ? 'var(--accent)' : '#b3b3b3',
                          fill: currentTrack.favorite ? 'var(--accent)' : 'none',
                        }}
                      />
                    </button>
                  </div>
                </div>

                {shuffleMode === 'Thematic' && (
                  <span
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold"
                    style={{
                      backgroundColor: 'rgba(var(--accent-rgb), 0.14)',
                      color: 'var(--accent)',
                    }}
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>Temático{activeTheme ? ` • ${activeTheme}` : ''}</span>
                  </span>
                )}

                {editingTheme && (
                  <div className="space-y-1.5 rounded-lg bg-white/[0.06] p-2.5">
                    <input
                      type="text"
                      value={themeGenre}
                      onChange={(e) => setThemeGenre(e.target.value)}
                      placeholder="Género / temática (ej. Jazz Nocturno)"
                      className="w-full rounded bg-black/40 px-2 py-1 text-[11.5px] text-white outline-none ring-1 ring-white/10 focus:ring-white/35"
                    />
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={themeMood}
                        onChange={(e) => setThemeMood(e.target.value)}
                        placeholder="Atmósfera (ej. Nocturno)"
                        className="min-w-0 flex-1 rounded bg-black/40 px-2 py-1 text-[11.5px] text-white outline-none ring-1 ring-white/10 focus:ring-white/35"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateTrackTheme(currentTrack.id, themeGenre, themeMood);
                          setEditingTheme(false);
                        }}
                        className="cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold text-black"
                        style={{ backgroundColor: 'var(--accent)' }}
                      >
                        Guardar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-[12.5px] text-[#a7a7a7]">
                Selecciona una canción de tu biblioteca local para iniciar la reproducción.
              </p>
            )}

            {/* Tarjeta Siguiente en la cola */}
            {nextTrack && (
              <div
                onClick={() => onPlayTrack(nextTrack.id)}
                className="surco-transition group cursor-pointer rounded-xl p-3 hover:bg-white/[0.08]"
                style={{ backgroundColor: 'var(--card-bg)' }}
              >
                <p className="mb-2 text-[11.5px] font-bold tracking-wide text-[#b3b3b3]">
                  Siguiente en la cola
                </p>
                <div className="flex items-center gap-2.5">
                  {covers[nextTrack.cover_key]?.data_url ? (
                    <img
                      src={covers[nextTrack.cover_key].data_url}
                      alt={nextTrack.album}
                      className="h-10 w-10 shrink-0 rounded-md object-cover shadow"
                    />
                  ) : (
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#2a2a2a]">
                      <Disc3 className="h-5 w-5 text-[#9a9a9a]" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-bold text-white group-hover:underline">
                      {nextTrack.title}
                    </p>
                    <p className="mt-0.5 truncate text-[11.5px] text-[#a7a7a7]">
                      {nextTrack.artist}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'VinylEditor' && (
          <VinylEditorContent
            vinyl={vinyl}
            coverInfo={coverInfo}
            accentColor={appearance.accent_color}
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            progress={progress}
            onTogglePlayPause={onTogglePlayPause}
            onChange={onVinylChange}
            onReset={onResetVinyl}
          />
        )}

        {activeTab === 'InterfaceStyle' && (
          <AppearanceEditorContent
            appearance={appearance}
            builtinPresets={builtinPresets}
            customPresets={customPresets}
            presetName={presetName}
            onPresetNameChange={setPresetName}
            onChange={onAppearanceChange}
            onReset={onResetAppearance}
            onSavePreset={() => {
              if (!presetName.trim()) return;
              onSavePreset(presetName.trim());
              setPresetName('');
            }}
            onDeletePreset={onDeletePreset}
          />
        )}
      </div>
    </aside>
  );
}

// -----------------------------------------------------------------------------
// Editor del disco de vinilo (8 estilos + funda lateral + etiqueta + surcos)
// -----------------------------------------------------------------------------
function VinylEditorContent({
  vinyl,
  coverInfo,
  accentColor,
  currentTrack,
  isPlaying,
  progress,
  onTogglePlayPause,
  onChange,
  onReset,
}: {
  vinyl: VinylConfig;
  coverInfo?: CoverPayload;
  accentColor: [number, number, number];
  currentTrack: Track | null;
  isPlaying: boolean;
  progress: number;
  onTogglePlayPause: () => void;
  onChange: (cfg: VinylConfig) => void;
  onReset: () => void;
}) {
  const dom = coverInfo?.dominant_color ?? ([64, 118, 152] as [number, number, number]);

  const materials: Array<{ id: VinylMaterial; label: string }> = [
    { id: 'ClassicBlack', label: 'Clásico negro' },
    { id: 'Translucent', label: 'Translúcido' },
    { id: 'Colored', label: 'De color' },
    { id: 'Splatter', label: 'Splatter' },
    { id: 'Marble', label: 'Mármol' },
    { id: 'GoldEdition', label: 'Edición Oro' },
    { id: 'Holographic', label: 'Holográfico' },
    { id: 'PictureDisc', label: 'Picture Disc' },
  ];

  const vinylSwatches: Array<[number, number, number]> = [
    [214, 62, 74],
    [52, 134, 214],
    [30, 215, 96],
    [232, 164, 62],
    [168, 98, 220],
    [235, 228, 214],
  ];

  const needsPrimaryColor =
    vinyl.material === 'Colored' ||
    vinyl.material === 'Translucent' ||
    vinyl.material === 'Splatter' ||
    vinyl.material === 'Marble';
  const needsSecondaryColor =
    vinyl.material === 'Splatter' || vinyl.material === 'Marble';

  return (
    <div className="space-y-2.5">
      <div
        className="flex justify-center rounded-xl p-2"
        style={{ backgroundColor: 'var(--card-bg)' }}
      >
        <VinylTurntable
          maxSize={174}
          config={vinyl}
          coverUrl={coverInfo?.data_url}
          dominantColor={dom}
          accentColor={accentColor}
          trackTitle={currentTrack?.title ?? 'Vista previa'}
          trackArtist={currentTrack?.artist ?? 'Tu biblioteca'}
          isPlaying={isPlaying}
          progress={progress}
          onTogglePlayPause={onTogglePlayPause}
        />
      </div>

      {/* Presets rápidos de vinilo */}
      <EditorCard title="ESTILOS RÁPIDOS DE VINILO">
        <div className="grid grid-cols-2 gap-1.5">
          {materials.map((m) => {
            const active = vinyl.material === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onChange({ ...vinyl, material: m.id })}
                className="surco-transition cursor-pointer rounded-full px-2.5 py-1.5 text-[11.5px] font-semibold"
                style={{
                  backgroundColor: active ? '#ffffff' : 'var(--pill-bg)',
                  color: active ? '#000000' : '#f0f0f0',
                }}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-[12px] text-[#e5e5e5]">
          <input
            type="checkbox"
            checked={vinyl.show_sleeve}
            onChange={(e) => onChange({ ...vinyl, show_sleeve: e.target.checked })}
            className="h-4 w-4 accent-[var(--accent)]"
          />
          <span>Mostrar funda del álbum (Sleeve)</span>
        </label>

        {needsPrimaryColor && (
          <div className="mt-2.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11.5px] text-[#c7c7c7]">Color principal</span>
              <input
                type="color"
                value={rgbToHex(vinyl.disc_color)}
                onChange={(e) =>
                  onChange({ ...vinyl, disc_color: hexToRgb(e.target.value) })
                }
                className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent"
              />
            </div>
            <ColorSwatchRow
              swatches={vinylSwatches}
              current={vinyl.disc_color}
              onPick={(c) => onChange({ ...vinyl, disc_color: c })}
            />
          </div>
        )}

        {needsSecondaryColor && (
          <div className="mt-2.5 space-y-2 border-t border-white/10 pt-2">
            <div className="flex items-center justify-between">
              <span className="text-[11.5px] text-[#c7c7c7]">
                {vinyl.material === 'Splatter'
                  ? 'Color de salpicadura'
                  : 'Color de veta mármol'}
              </span>
              <input
                type="color"
                value={rgbToHex(vinyl.secondary_color)}
                onChange={(e) =>
                  onChange({ ...vinyl, secondary_color: hexToRgb(e.target.value) })
                }
                className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent"
              />
            </div>
            <ColorSwatchRow
              swatches={vinylSwatches}
              current={vinyl.secondary_color}
              onPick={(c) => onChange({ ...vinyl, secondary_color: c })}
            />
          </div>
        )}

        {vinyl.material === 'Translucent' && (
          <div className="mt-2.5">
            <EditorSlider
              label="Opacidad del vinilo"
              value={vinyl.disc_opacity}
              min={0.35}
              max={0.95}
              step={0.01}
              format={(v) => `${Math.round(v * 100)}%`}
              onChange={(v) => onChange({ ...vinyl, disc_opacity: v })}
            />
          </div>
        )}
      </EditorCard>

      {/* Etiqueta central */}
      <EditorCard title="ETIQUETA CENTRAL">
        <label className="flex cursor-pointer items-center gap-2 text-[12px] text-[#e5e5e5]">
          <input
            type="checkbox"
            checked={vinyl.label_use_cover}
            onChange={(e) => onChange({ ...vinyl, label_use_cover: e.target.checked })}
            className="h-4 w-4 accent-[var(--accent)]"
          />
          <span>Mostrar carátula en la etiqueta</span>
        </label>

        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="text-[11.5px] text-[#c7c7c7]">Color etiqueta</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onChange({ ...vinyl, label_color: dom })}
              className="surco-transition cursor-pointer rounded-full bg-white/[0.08] px-2.5 py-0.5 text-[10.5px] font-medium text-[#e5e5e5] hover:bg-white/[0.16]"
            >
              Usar carátula
            </button>
            <input
              type="color"
              value={rgbToHex(vinyl.label_color)}
              onChange={(e) =>
                onChange({ ...vinyl, label_color: hexToRgb(e.target.value) })
              }
              className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent"
            />
          </div>
        </div>

        <input
          type="text"
          value={vinyl.label_custom_text}
          onChange={(e) => onChange({ ...vinyl, label_custom_text: e.target.value })}
          placeholder="Texto personalizado (opcional)"
          className="mt-2 w-full rounded-md bg-black/35 px-2.5 py-1.5 text-[11.5px] text-white placeholder-[#8a8a8a] outline-none ring-1 ring-white/10 focus:ring-white/35"
        />

        <div className="mt-2">
          <EditorSlider
            label="Tamaño de etiqueta"
            value={vinyl.label_size}
            min={0.24}
            max={0.44}
            step={0.01}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => onChange({ ...vinyl, label_size: v })}
          />
        </div>
      </EditorCard>

      {/* Surcos, brillo y escala */}
      <EditorCard title="SURCOS, BRILLO Y BRAZO">
        <div className="space-y-2">
          <EditorSlider
            label="Textura del surco"
            value={vinyl.groove_intensity}
            min={0}
            max={1}
            step={0.01}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => onChange({ ...vinyl, groove_intensity: v })}
          />
          <EditorSlider
            label="Brillo especular"
            value={vinyl.sheen_intensity}
            min={0}
            max={1}
            step={0.01}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => onChange({ ...vinyl, sheen_intensity: v })}
          />
          <EditorSlider
            label="Tamaño del disco"
            value={vinyl.scale}
            min={0.68}
            max={1.15}
            step={0.01}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => onChange({ ...vinyl, scale: v })}
          />
          <label className="flex cursor-pointer items-center gap-2 pt-0.5 text-[12px] text-[#e5e5e5]">
            <input
              type="checkbox"
              checked={vinyl.show_tonearm}
              onChange={(e) => onChange({ ...vinyl, show_tonearm: e.target.checked })}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            <span>Mostrar brazo y aguja</span>
          </label>
        </div>

        <button
          type="button"
          onClick={onReset}
          className="surco-transition mt-2.5 flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white/[0.08] py-1.5 text-[11.5px] font-semibold text-[#e0e0e0] hover:bg-white/[0.15] hover:text-white"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Restaurar vinilo</span>
        </button>
      </EditorCard>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Editor de Apariencia: Opacidad / Transparencia real + 8 Paletas de Color
// -----------------------------------------------------------------------------
function AppearanceEditorContent({
  appearance,
  builtinPresets,
  customPresets,
  presetName,
  onPresetNameChange,
  onChange,
  onReset,
  onSavePreset,
  onDeletePreset,
}: {
  appearance: AppearanceConfig;
  builtinPresets: VisualPreset[];
  customPresets: VisualPreset[];
  presetName: string;
  onPresetNameChange: (v: string) => void;
  onChange: (cfg: AppearanceConfig) => void;
  onReset: () => void;
  onSavePreset: () => void;
  onDeletePreset: (name: string) => void;
}) {
  const tintSwatches: Array<[number, number, number]> = [
    [18, 22, 32],
    [13, 27, 42],
    [20, 34, 28],
    [36, 26, 21],
    [34, 16, 24],
    [26, 20, 40],
  ];

  const darkSwatches: Array<[number, number, number]> = [
    [18, 18, 18],
    [27, 16, 21],
    [13, 22, 34],
    [22, 18, 33],
    [15, 24, 20],
    [8, 8, 10],
  ];

  const accentSwatches: Array<[number, number, number]> = [
    [30, 215, 96],
    [244, 63, 94],
    [56, 189, 248],
    [245, 158, 11],
    [168, 85, 247],
    [96, 165, 250],
    [251, 146, 60],
    [244, 244, 245],
  ];

  const opacityValue =
    appearance.mode === 'Translucent'
      ? appearance.translucent_opacity
      : appearance.panel_opacity;

  return (
    <div className="space-y-2.5">
      {/* Control directo de opacidad y transparencia real */}
      <EditorCard title="OPACIDAD Y TRANSPARENCIA">
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                ['DarkOpaque', 'Oscuro Opaco'],
                ['Translucent', 'Translúcido'],
              ] as const
            ).map(([mode, label]) => {
              const active = appearance.mode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() =>
                    onChange({
                      ...appearance,
                      mode,
                      panel_opacity:
                        mode === 'Translucent'
                          ? Math.min(0.84, appearance.translucent_opacity)
                          : appearance.panel_opacity,
                    })
                  }
                  className="surco-transition cursor-pointer rounded-full px-2.5 py-1.5 text-[11.5px] font-bold"
                  style={{
                    backgroundColor: active ? '#ffffff' : 'var(--pill-bg)',
                    color: active ? '#000000' : '#f0f0f0',
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <EditorSlider
            label="Opacidad de la interfaz"
            value={opacityValue}
            min={0.25}
            max={1.0}
            step={0.01}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) =>
              onChange({
                ...appearance,
                panel_opacity: v,
                translucent_opacity: v,
              })
            }
          />

          <EditorSlider
            label="Desenfoque (Blur / Cristal)"
            value={appearance.translucent_blur}
            min={0}
            max={1}
            step={0.01}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => onChange({ ...appearance, translucent_blur: v })}
          />

          <label className="flex cursor-pointer items-center gap-2 pt-0.5 text-[11.5px] text-[#e5e5e5]">
            <input
              type="checkbox"
              checked={appearance.window_transparency}
              onChange={(e) =>
                onChange({
                  ...appearance,
                  window_transparency: e.target.checked,
                  panel_opacity:
                    e.target.checked && appearance.panel_opacity > 0.85
                      ? 0.68
                      : appearance.panel_opacity,
                  translucent_opacity:
                    e.target.checked && appearance.translucent_opacity > 0.85
                      ? 0.68
                      : appearance.translucent_opacity,
                })
              }
              className="h-4 w-4 accent-[var(--accent)]"
            />
            <span>Ventana transparente (ver escritorio)</span>
          </label>
        </div>
      </EditorCard>

      {/* Selector visual de 8 paletas completas */}
      <EditorCard title="PALETAS DE COLOR">
        <div className="grid grid-cols-2 gap-1.5">
          {builtinPresets.map((preset) => {
            const active = appearancesEqual(appearance, preset.appearance);
            const bgColor =
              preset.appearance.mode === 'DarkOpaque'
                ? preset.appearance.opaque_bg
                : preset.appearance.translucent_tint;
            return (
              <button
                key={preset.name}
                type="button"
                onClick={() => onChange({ ...preset.appearance })}
                className="surco-transition flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left ring-1"
                style={{
                  backgroundColor: active
                    ? 'rgba(var(--accent-rgb), 0.16)'
                    : 'rgba(255,255,255,0.04)',
                  borderColor: active ? 'var(--accent)' : 'rgba(255,255,255,0.08)',
                  color: active ? '#ffffff' : '#dcdcdc',
                }}
              >
                <span className="flex shrink-0 -space-x-1">
                  <span
                    className="h-3.5 w-3.5 rounded-full ring-1 ring-white/25"
                    style={{ backgroundColor: rgbToHex(bgColor) }}
                  />
                  <span
                    className="h-3.5 w-3.5 rounded-full ring-1 ring-black/40"
                    style={{ backgroundColor: rgbToHex(preset.appearance.accent_color) }}
                  />
                </span>
                <span className="truncate text-[11px] font-semibold">
                  {preset.name}
                </span>
              </button>
            );
          })}
        </div>
      </EditorCard>

      {/* Colores personalizados */}
      <EditorCard title="PERSONALIZAR COLORES">
        <div className="space-y-2.5">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11.5px] text-[#c7c7c7]">
                {appearance.mode === 'Translucent'
                  ? 'Tinte cristalino'
                  : 'Fondo principal'}
              </span>
              <input
                type="color"
                value={rgbToHex(
                  appearance.mode === 'Translucent'
                    ? appearance.translucent_tint
                    : appearance.opaque_bg
                )}
                onChange={(e) => {
                  const rgb = hexToRgb(e.target.value);
                  onChange(
                    appearance.mode === 'Translucent'
                      ? { ...appearance, translucent_tint: rgb }
                      : { ...appearance, opaque_bg: rgb }
                  );
                }}
                className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent"
              />
            </div>
            <ColorSwatchRow
              swatches={
                appearance.mode === 'Translucent' ? tintSwatches : darkSwatches
              }
              current={
                appearance.mode === 'Translucent'
                  ? appearance.translucent_tint
                  : appearance.opaque_bg
              }
              onPick={(c) =>
                onChange(
                  appearance.mode === 'Translucent'
                    ? { ...appearance, translucent_tint: c }
                    : { ...appearance, opaque_bg: c }
                )
              }
            />
          </div>

          <div className="border-t border-white/10 pt-2">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11.5px] text-[#c7c7c7]">Color de acento</span>
              <input
                type="color"
                value={rgbToHex(appearance.accent_color)}
                onChange={(e) =>
                  onChange({ ...appearance, accent_color: hexToRgb(e.target.value) })
                }
                className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent"
              />
            </div>
            <ColorSwatchRow
              swatches={accentSwatches}
              current={appearance.accent_color}
              onPick={(c) => onChange({ ...appearance, accent_color: c })}
            />
          </div>
        </div>
      </EditorCard>

      {/* Guardar presets propios y restaurar */}
      <EditorCard title="MIS PRESETS">
        {customPresets.length > 0 && (
          <div className="mb-2 space-y-1">
            {customPresets.map((preset) => {
              const active = appearancesEqual(appearance, preset.appearance);
              return (
                <div key={preset.name} className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onChange({ ...preset.appearance })}
                    className="surco-transition flex flex-1 cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-left text-[12px] font-medium hover:bg-white/[0.08]"
                    style={{
                      backgroundColor: active
                        ? 'rgba(var(--accent-rgb), 0.16)'
                        : undefined,
                      color: active ? 'var(--accent)' : '#efefef',
                    }}
                  >
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{
                        backgroundColor: rgbToHex(preset.appearance.accent_color),
                      }}
                    />
                    <span className="truncate">{preset.name}</span>
                  </button>
                  <button
                    type="button"
                    title="Eliminar preset"
                    onClick={() => onDeletePreset(preset.name)}
                    className="surco-transition flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[#9c9c9c] hover:bg-white/10 hover:text-white"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={presetName}
            onChange={(e) => onPresetNameChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onSavePreset();
            }}
            placeholder="Guardar estilo actual…"
            className="min-w-0 flex-1 rounded-md bg-black/35 px-2.5 py-1.5 text-[11.5px] text-white placeholder-[#8a8a8a] outline-none ring-1 ring-white/10 focus:ring-white/35"
          />
          <button
            type="button"
            onClick={onSavePreset}
            disabled={!presetName.trim()}
            className="surco-transition shrink-0 cursor-pointer rounded-full px-3 py-1.5 text-[11px] font-bold text-black disabled:cursor-default disabled:opacity-40"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            Guardar
          </button>
        </div>

        <button
          type="button"
          onClick={onReset}
          className="surco-transition mt-2 flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white/[0.08] py-1.5 text-[11.5px] font-semibold text-[#e0e0e0] hover:bg-white/[0.15] hover:text-white"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Restaurar tema por defecto</span>
        </button>
      </EditorCard>
    </div>
  );
}

function EditorCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section
      className="rounded-xl p-2.5 xl:p-3"
      style={{ backgroundColor: 'var(--card-bg)' }}
    >
      <p className="mb-2 text-[10px] font-bold tracking-[0.09em] text-[#8e8e8e] uppercase xl:text-[10.5px]">
        {title}
      </p>
      {children}
    </section>
  );
}

function EditorSlider({
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-[11.5px]">
        <span className="text-[#c7c7c7]">{label}</span>
        <span className="tabular-nums font-semibold text-white">{format(value)}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="editor-range"
      />
    </div>
  );
}

function ColorSwatchRow({
  swatches,
  current,
  onPick,
}: {
  swatches: Array<[number, number, number]>;
  current: [number, number, number];
  onPick: (c: [number, number, number]) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {swatches.map((sw, idx) => {
        const selected =
          sw[0] === current[0] && sw[1] === current[1] && sw[2] === current[2];
        return (
          <button
            key={idx}
            type="button"
            onClick={() => onPick(sw)}
            className="surco-transition h-5 w-5 cursor-pointer rounded-full ring-1 ring-white/25 hover:scale-110"
            style={{
              backgroundColor: rgbToHex(sw),
              boxShadow: selected ? '0 0 0 2px #000, 0 0 0 3.5px #fff' : 'none',
            }}
            aria-label={`Color ${rgbToHex(sw)}`}
          />
        );
      })}
    </div>
  );
}
