// Tarjeta central principal: Hero responsive con portada editable, Aleatorio temático, tabla limpia e indicador de video.

import {
  CirclePlus,
  Clock,
  Disc3,
  Film,
  Heart,
  ImagePlus,
  ListFilter,
  Music,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  AlbumGroup,
  CoverPayload,
  MainView,
  Playlist,
  ShuffleMode,
  SortBy,
  Track,
} from '../types/surco';
import { formatTime, formatTotalDuration } from '../utils/format';

interface MainContentProps {
  mainView: MainView;
  tracks: Track[];
  playlists: Playlist[];
  albums: AlbumGroup[];
  covers: Record<string, CoverPayload>;
  currentTrackId: number | null;
  isPlaying: boolean;
  shuffleMode: ShuffleMode;
  searchQuery: string;
  sortBy: SortBy;
  onSortChange: (sort: SortBy) => void;
  onPlayQueue: (trackIds: number[], startId?: number) => void;
  onTogglePlayPause: () => void;
  onCycleShuffleMode: () => void;
  onToggleFavorite: (trackId: number) => void;
  onOpenAddToPlaylist: (trackId: number) => void;
  onRemoveFromPlaylist: (playlistId: number, trackId: number) => void;
  onDeleteTrack: (trackId: number) => void;
  onChangeCover: (coverKey: string) => void;
  onResetCover: (coverKey: string) => void;
  onNavigate: (view: MainView) => void;
  onImportFolder: () => void;
}

const SORT_LABELS: Record<SortBy, string> = {
  Title: 'Título',
  Artist: 'Artista',
  Album: 'Álbum',
  Duration: 'Duración',
};

export function MainContent({
  mainView,
  tracks,
  playlists,
  albums,
  covers,
  currentTrackId,
  isPlaying,
  shuffleMode,
  searchQuery,
  sortBy,
  onSortChange,
  onPlayQueue,
  onTogglePlayPause,
  onCycleShuffleMode,
  onToggleFavorite,
  onOpenAddToPlaylist,
  onRemoveFromPlaylist,
  onDeleteTrack,
  onChangeCover,
  onResetCover,
  onNavigate,
  onImportFolder,
}: MainContentProps) {
  const [sortOpen, setSortOpen] = useState(false);
  const sortRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!sortOpen) return;
    const onDown = (e: MouseEvent) => {
      if (sortRef.current && !sortRef.current.contains(e.target as Node)) {
        setSortOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [sortOpen]);

  const collection = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filterAndSort = (list: Track[], preserveOrder: boolean) => {
      const filtered = q
        ? list.filter(
            (t) =>
              t.title.toLowerCase().includes(q) ||
              t.artist.toLowerCase().includes(q) ||
              t.album.toLowerCase().includes(q) ||
              t.genre.toLowerCase().includes(q) ||
              t.format.toLowerCase().includes(q)
          )
        : [...list];

      if (!preserveOrder) {
        filtered.sort((a, b) => {
          switch (sortBy) {
            case 'Title':
              return a.title.localeCompare(b.title);
            case 'Artist':
              return (
                a.artist.localeCompare(b.artist) ||
                a.album.localeCompare(b.album)
              );
            case 'Album':
              return (
                a.album.localeCompare(b.album) ||
                (a.track_number ?? 0) - (b.track_number ?? 0)
              );
            case 'Duration':
              return a.duration_secs - b.duration_secs;
          }
        });
      }
      return filtered;
    };

    if (mainView.kind === 'Favorites') {
      const list = filterAndSort(
        tracks.filter((t) => t.favorite),
        false
      );
      return {
        title: 'Tus me gusta',
        metaPrefix: 'Lista',
        heroKind: 'favorites' as const,
        coverKey: undefined as string | undefined,
        coverUrl: undefined,
        items: list,
        playlistId: undefined,
      };
    }

    if (mainView.kind === 'PlaylistDetail') {
      const pl = playlists.find((p) => p.id === mainView.playlistId);
      const raw = pl
        ? pl.track_ids
            .map((id) => tracks.find((t) => t.id === id))
            .filter((t): t is Track => Boolean(t))
        : [];
      const list = filterAndSort(raw, true);
      const plCoverKey = pl ? `playlist::${pl.id}` : undefined;
      const customCover = plCoverKey ? covers[plCoverKey] : undefined;
      const firstCover = raw[0] ? covers[raw[0].cover_key] : undefined;
      const chosen = customCover ?? firstCover;
      return {
        title: pl?.name ?? 'Playlist',
        metaPrefix: 'Playlist',
        heroKind: 'cover' as const,
        coverKey: plCoverKey,
        coverUrl: chosen?.data_url,
        items: list,
        playlistId: pl?.id,
      };
    }

    if (mainView.kind === 'AlbumDetail') {
      const raw = tracks
        .filter((t) => t.album === mainView.album && t.artist === mainView.artist)
        .sort((a, b) => (a.track_number ?? 0) - (b.track_number ?? 0));
      const list = filterAndSort(raw, true);
      const albumCoverKey =
        raw[0]?.cover_key ??
        `album::${mainView.album.toLowerCase()}::${mainView.artist.toLowerCase()}`;
      const firstCover = covers[albumCoverKey];
      return {
        title: mainView.album,
        metaPrefix: mainView.artist,
        heroKind: 'cover' as const,
        coverKey: albumCoverKey,
        coverUrl: firstCover?.data_url,
        items: list,
        playlistId: undefined,
      };
    }

    const list = filterAndSort(tracks, false);
    return {
      title: 'Tus canciones',
      metaPrefix: 'Biblioteca',
      heroKind: 'allsongs' as const,
      coverKey: undefined as string | undefined,
      coverUrl: undefined,
      items: list,
      playlistId: undefined,
    };
  }, [mainView, tracks, playlists, covers, searchQuery, sortBy]);

  if (mainView.kind === 'Albums') {
    const q = searchQuery.trim().toLowerCase();
    const visibleAlbums = q
      ? albums.filter(
          (a) =>
            a.name.toLowerCase().includes(q) || a.artist.toLowerCase().includes(q)
        )
      : albums;

    return (
      <main className="surco-main surco-scroll @container relative flex h-full min-w-0 flex-1 flex-col overflow-y-auto">
        <div
          className="px-6 pt-6 pb-5"
        >
          <h1 className="text-[34px] leading-tight font-bold tracking-[-0.025em] text-white">
            Álbumes
          </h1>
          <p className="mt-1 text-[12.5px] text-[#c7c7c7] xl:text-[13px]">
            {visibleAlbums.length} {visibleAlbums.length === 1 ? 'álbum' : 'álbumes'}
          </p>
        </div>

        <div className="px-6 pb-8">
          {visibleAlbums.length === 0 ? (
            <EmptyLibraryNotice onImportFolder={onImportFolder} />
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(148px,1fr))] gap-x-5 gap-y-6 xl:grid-cols-[repeat(auto-fill,minmax(176px,1fr))]">
              {visibleAlbums.map((al) => {
                const cover = covers[al.cover_key]?.data_url;
                const albumPlaying =
                  isPlaying &&
                  currentTrackId !== null &&
                  al.track_ids.includes(currentTrackId);

                return (
                  <div
                    key={`${al.name}::${al.artist}`}
                    onClick={() =>
                      onNavigate({ kind: 'AlbumDetail', album: al.name, artist: al.artist })
                    }
                    className="surco-transition group relative cursor-pointer rounded-xl"
                  >
                    <div
                      className="relative mb-2.5 aspect-square w-full overflow-hidden rounded-xl bg-white/8 shadow-[0_8px_24px_rgba(0,0,0,0.45)] xl:mb-3">
                      {cover ? (
                        <img
                          src={cover}
                          alt={al.name}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <Disc3 className="h-11 w-11 text-[#808080]" />
                        </div>
                      )}

                      {/* Botón rápido para cambiar imagen del álbum */}
                      <button
                        type="button"
                        title="Cambiar imagen de portada del álbum"
                        onClick={(e) => {
                          e.stopPropagation();
                          onChangeCover(al.cover_key);
                        }}
                        className="surco-transition absolute top-2 right-2 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-black/75 text-white opacity-0 backdrop-blur-xs group-hover:opacity-100 hover:scale-105 hover:bg-black/90"
                      >
                        <ImagePlus className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        aria-label={`Reproducir ${al.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (albumPlaying) {
                            onTogglePlayPause();
                          } else if (al.track_ids.length > 0) {
                            onPlayQueue(al.track_ids, al.track_ids[0]);
                          }
                        }}
                        className={`surco-play-scale absolute right-2 bottom-2 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-black shadow-[0_8px_18px_rgba(0,0,0,0.55)] transition-all duration-200 xl:h-11 xl:w-11 ${
                          albumPlaying
                            ? 'translate-y-0 opacity-100'
                            : 'translate-y-2 opacity-0 group-hover:translate-y-0 group-hover:opacity-100'
                        }`}
                        style={{ backgroundColor: '#ffffff' }}
                      >
                        {albumPlaying ? (
                          <Pause className="h-4.5 w-4.5 fill-black xl:h-5 xl:w-5" />
                        ) : (
                          <Play className="ml-0.5 h-4.5 w-4.5 fill-black xl:h-5 xl:w-5" />
                        )}
                      </button>
                    </div>
                    <p className="truncate text-[14px] font-medium text-white">
                      {al.name}
                    </p>
                    <p className="mt-0.5 truncate text-[11.5px] text-[#a7a7a7] xl:text-[12.5px]">
                      {al.year ? `${al.year} • ` : ''}
                      {al.artist}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>
    );
  }

  const totalSecs = collection.items.reduce((acc, t) => acc + t.duration_secs, 0);
  const viewTrackIds = collection.items.map((t) => t.id);
  const collectionActive =
    isPlaying && currentTrackId !== null && viewTrackIds.includes(currentTrackId);
  const mosaic =
    collection.heroKind === 'allsongs'
      ? [...new Set(tracks.map((t) => covers[t.cover_key]?.data_url).filter(Boolean))].slice(0, 4)
      : [];

  return (
    <main className="surco-main surco-scroll @container relative flex h-full min-w-0 flex-1 flex-col overflow-y-auto">
      <div className="relative">
        {/* Cabecera estilo Apple Music: portada, título y botones en un mismo bloque */}
        <div className="flex items-end gap-6 px-6 pt-5 pb-6 @max-[560px]:pr-12 @max-[460px]:gap-4 @max-[460px]:pl-4 @max-[300px]:flex-col @max-[300px]:items-start">
          <div
            className="group relative h-[188px] w-[188px] shrink-0 overflow-hidden rounded-xl shadow-[0_20px_50px_rgba(0,0,0,0.45)] @max-[560px]:h-[128px] @max-[560px]:w-[128px] @max-[380px]:h-[92px] @max-[380px]:w-[92px]">
            {collection.heroKind === 'favorites' ? (
              <div className="flex h-full w-full items-center justify-center bg-white/8">
                <Heart className="h-12 w-12 fill-white text-white xl:h-16 xl:w-16" />
              </div>
            ) : mosaic.length === 4 ? (
              <div className="grid h-full w-full grid-cols-2">
                {mosaic.map((url) => (
                  <img key={url} src={url} alt="" className="h-full w-full object-cover" />
                ))}
              </div>
            ) : collection.heroKind === 'allsongs' ? (
              <div className="flex h-full w-full items-center justify-center bg-white/8">
                <Music className="h-12 w-12 text-white xl:h-16 xl:w-16" strokeWidth={2.2} />
              </div>
            ) : collection.coverUrl ? (
              <img
                src={collection.coverUrl}
                alt={collection.title}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-[#282828]">
                <Music className="h-12 w-12 text-[#b3b3b3]" />
              </div>
            )}

            {/* Overlay editable en álbumes y playlists */}
            {collection.coverKey && (
              <div className="surco-transition absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-black/62 opacity-0 group-hover:opacity-100">
                <button
                  type="button"
                  onClick={() => onChangeCover(collection.coverKey!)}
                  className="flex cursor-pointer items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[11px] font-bold text-black hover:scale-105"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>Cambiar portada</span>
                </button>
                <button
                  type="button"
                  onClick={() => onResetCover(collection.coverKey!)}
                  className="flex cursor-pointer items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[10.5px] font-medium text-white hover:bg-white/25"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Restaurar</span>
                </button>
              </div>
            )}
          </div>

          <div className="max-w-full min-w-0 flex-1 pb-1">
            <h1 className="line-clamp-2 text-[34px] leading-[1.08] font-bold tracking-[-0.025em] text-white @max-[560px]:text-[24px]">
              {collection.title}
            </h1>
            <p className="mt-1.5 text-[13px] text-white/75">
              {collection.metaPrefix}, {collection.items.length}{' '}
              {collection.items.length === 1 ? 'canción' : 'canciones'},{' '}
              {formatTotalDuration(totalSecs)}
            </p>
            <div className="mt-5 flex flex-wrap gap-2.5 @max-[560px]:mt-3">
              <button
                type="button"
                disabled={collection.items.length === 0}
                onClick={() => {
                  if (collectionActive) {
                    onTogglePlayPause();
                  } else {
                    onPlayQueue(viewTrackIds, viewTrackIds[0]);
                  }
                }}
                className="surco-pill bg-white text-black hover:bg-white/88"
              >
                {collectionActive ? (
                  <Pause className="h-4 w-4 fill-current" />
                ) : (
                  <Play className="h-4 w-4 fill-current" />
                )}
                <span>{collectionActive ? 'Pausar' : 'Reproducir'}</span>
              </button>
              <button
                type="button"
                disabled={collection.items.length === 0}
                onClick={() => {
                  if (shuffleMode === 'Off') onCycleShuffleMode();
                  onPlayQueue(
                    viewTrackIds,
                    viewTrackIds[Math.floor(Math.random() * viewTrackIds.length)]
                  );
                }}
                className="surco-pill bg-white/12 text-white hover:bg-white/20"
              >
                <Shuffle className="h-4 w-4" strokeWidth={2.2} />
                <span className="@max-[460px]:sr-only">Aleatorio</span>
              </button>
            </div>
          </div>
        </div>

        <div className="absolute top-3 right-4 z-10">
          {/* Botón plano transparente de ordenación */}
          <div className="relative" ref={sortRef}>
            <button
              type="button"
              onClick={() => setSortOpen((v) => !v)}
              className="surco-transition flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[12.5px] font-medium text-[#d4d4d4] hover:text-white xl:text-[13px]"
            >
              <span className="@max-[560px]:sr-only">{SORT_LABELS[sortBy]}</span>
              <ListFilter className="h-4 w-4" strokeWidth={2} />
            </button>

            {sortOpen && (
              <div className="animate-pop-in absolute top-9 right-0 z-30 w-44 surco-pop rounded-lg p-1.5">
                <p className="px-2.5 py-1 text-[10.5px] font-bold tracking-wider text-[#8e8e8e] uppercase">
                  Ordenar por
                </p>
                {(['Title', 'Artist', 'Album', 'Duration'] as SortBy[]).map((opt) => {
                  const selected = sortBy === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        onSortChange(opt);
                        setSortOpen(false);
                      }}
                      className="surco-transition flex w-full cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-left text-[12.5px] font-medium hover:bg-white/10"
                      style={{ color: selected ? 'var(--accent)' : '#ffffff' }}
                    >
                      <span>{SORT_LABELS[opt]}</span>
                      {selected && (
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: 'var(--accent)' }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Cabecera de la tabla sin # innecesario */}
        <div className="mx-6 grid grid-cols-[34px_minmax(150px,1.7fr)_minmax(96px,1fr)_124px] items-center gap-3 border-b border-white/8 px-2 pb-2 text-[12px] text-white/65 @max-[460px]:mx-4 @max-[460px]:grid-cols-[24px_minmax(0,1fr)_66px] @max-[300px]:hidden">
          <span aria-hidden="true" />
          <span>Título</span>
          <span className="@max-[460px]:hidden">Álbum</span>
          <span className="flex justify-end pr-2">
            <Clock className="h-4 w-4" strokeWidth={1.9} />
          </span>
        </div>
      </div>

      {/* Filas de canciones */}
      <div className="flex-1 px-6 pt-1.5 pb-6 @max-[460px]:px-4">
        {collection.items.length === 0 ? (
          <EmptyLibraryNotice onImportFolder={onImportFolder} />
        ) : (
          <div className="space-y-0.5">
            {collection.items.map((track, idx) => {
              const isCurrent = track.id === currentTrackId;
              const isCurrentPlaying = isCurrent && isPlaying;
              const cover = covers[track.cover_key]?.data_url;

              return (
                <div
                  key={track.id}
                  onDoubleClick={() => onPlayQueue(viewTrackIds, track.id)}
                  className="surco-transition row-in group grid h-[56px] cursor-default grid-cols-[34px_minmax(150px,1.7fr)_minmax(96px,1fr)_124px] items-center gap-3 rounded-lg px-2 hover:bg-white/[0.07] @max-[460px]:grid-cols-[24px_minmax(0,1fr)_66px] @max-[300px]:grid-cols-[18px_minmax(0,1fr)] @max-[300px]:gap-2"
                  style={{
                    backgroundColor: isCurrent ? 'rgba(255, 255, 255, 0.09)' : undefined,
                    animationDelay: `${Math.min(idx, 14) * 22}ms`,
                  }}
                >
                  {/* Columna # */}
                  <div className="flex items-center justify-center">
                    <div className="flex items-center justify-center group-hover:hidden">
                      {isCurrentPlaying ? (
                        <div className="flex h-3.5 items-end gap-[2.5px]">
                          <span className="eq-bar eq-bar-1 h-full w-[3px]" />
                          <span className="eq-bar eq-bar-2 h-full w-[3px]" />
                          <span className="eq-bar eq-bar-3 h-full w-[3px]" />
                        </div>
                      ) : (
                        <span
                          className="tabular-nums text-[13px] font-medium xl:text-[13.5px]"
                          style={{ color: isCurrent ? 'var(--accent)' : '#b3b3b3' }}
                        >
                          {idx + 1}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-label={isCurrentPlaying ? 'Pausar' : 'Reproducir'}
                      onClick={() => {
                        if (isCurrent) {
                          onTogglePlayPause();
                        } else {
                          onPlayQueue(viewTrackIds, track.id);
                        }
                      }}
                      className="hidden cursor-pointer items-center justify-center text-white group-hover:flex"
                    >
                      {isCurrentPlaying ? (
                        <Pause className="h-4 w-4 fill-white" />
                      ) : (
                        <Play className="h-4 w-4 fill-white" />
                      )}
                    </button>
                  </div>

                  {/* Columna Título */}
                  <div className="flex min-w-0 items-center gap-2.5 xl:gap-3">
                    {cover ? (
                      <img
                        src={cover}
                        alt={track.album}
                        className="h-10 w-10 shrink-0 rounded-md object-cover"
                      />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-white/8">
                        <Music className="h-4 w-4 text-[#999]" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p
                          className="truncate text-[14px] font-medium leading-snug"
                          style={{ color: isCurrent ? 'var(--accent)' : '#ffffff' }}
                        >
                          {track.title}
                        </p>
                        {track.video_path && (
                          <span title="Tiene video / Canvas asociado" className="shrink-0 text-[#a7a7a7]">
                            <Film className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[11.5px] text-[#a7a7a7] group-hover:text-[#d0d0d0] xl:text-[12.5px]">
                        {track.artist}
                      </p>
                    </div>
                  </div>

                  {/* Columna Álbum clicable */}
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate({
                        kind: 'AlbumDetail',
                        album: track.album,
                        artist: track.artist,
                      })
                    }
                    className="truncate text-left text-[12.5px] text-[#a7a7a7] transition-colors @max-[460px]:hidden hover:text-white hover:underline xl:text-[13px]"
                  >
                    {track.album}
                  </button>

                  {/* Acciones (+, corazón) solo en hover salvo favorito activo + duración */}
                  <div className="flex items-center justify-end gap-1 pr-1 @max-[300px]:hidden xl:gap-1.5">
                    <button
                      type="button"
                      title="Añadir a playlist"
                      onClick={() => onOpenAddToPlaylist(track.id)}
                      className="surco-transition flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[#b3b3b3] opacity-0 @max-[460px]:hidden group-hover:opacity-100 hover:scale-110 hover:text-white"
                    >
                      <CirclePlus className="h-4 w-4" strokeWidth={2} />
                    </button>

                    <button
                      type="button"
                      title={track.favorite ? 'Quitar de Tus me gusta' : 'Guardar en Tus me gusta'}
                      onClick={() => onToggleFavorite(track.id)}
                      className={`surco-transition flex h-6 w-6 cursor-pointer items-center justify-center rounded-full hover:scale-110 ${
                        track.favorite
                          ? 'opacity-100'
                          : 'text-[#b3b3b3] opacity-0 group-hover:opacity-100 hover:text-white'
                      }`}
                    >
                      <Heart
                        className="h-4 w-4"
                        strokeWidth={2}
                        style={{
                          color: track.favorite ? 'rgba(255, 255, 255, 0.75)' : undefined,
                          fill: track.favorite ? 'currentColor' : 'none',
                        }}
                      />
                    </button>

                    {collection.playlistId !== undefined ? (
                      <button
                        type="button"
                        title="Quitar de esta playlist"
                        onClick={() =>
                          onRemoveFromPlaylist(collection.playlistId!, track.id)
                        }
                        className="surco-transition flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[#b3b3b3] opacity-0 @max-[460px]:hidden group-hover:opacity-100 hover:text-white"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        title="Quitar de la biblioteca"
                        onClick={() => onDeleteTrack(track.id)}
                        className="surco-transition flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[#b3b3b3] opacity-0 @max-[460px]:hidden group-hover:opacity-100 hover:text-white"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}

                    <span className="tabular-nums w-9 text-right text-[12px] font-medium text-[#b3b3b3] xl:w-10 xl:text-[12.5px]">
                      {formatTime(track.duration_secs)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}

function EmptyLibraryNotice({ onImportFolder }: { onImportFolder: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl bg-white/[0.03] px-6 py-14 text-center">
      <Disc3 className="mb-3 h-10 w-10 text-[#8e8e8e]" strokeWidth={1.7} />
      <p className="text-[16px] font-bold text-white">No hay canciones en esta vista</p>
      <p className="mt-1 max-w-sm text-[13px] text-[#a7a7a7]">
        Arrastra archivos o carpetas MP3, FLAC, WAV, OGG, M4A o MP4 aquí, o importa una carpeta local.
      </p>
      <button
        type="button"
        onClick={onImportFolder}
        className="surco-play-scale mt-4 cursor-pointer rounded-full px-5 py-2 text-[13px] font-bold text-black"
        style={{ backgroundColor: 'var(--accent)' }}
      >
        Importar carpeta local
      </button>
    </div>
  );
}
