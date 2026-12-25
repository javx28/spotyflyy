// Tarjeta central principal: Hero responsive con portada editable, Aleatorio temático, tabla limpia e indicador de video.

import {
  Check,
  CirclePlus,
  Clock,
  Disc3,
  Film,
  Heart,
  ImagePlus,
  ListFilter,
  ListPlus,
  Music,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  Search,
  Shuffle,
  Trash2,
} from 'lucide-react';
import { memo, useMemo, useRef, useState } from 'react';
import type {
  AlbumGroup,
  CoverPayload,
  MainView,
  Playlist,
  ShuffleMode,
  SortBy,
  Track,
} from '../types/surco';
import { useDismiss } from '../utils/dismiss';
import { Equalizer } from './Equalizer';
import { formatTime, formatTotalDuration, albumArtist, byName, fold, inAlbum, sameData } from '../utils/format';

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
  onDeleteTrack: (track: Track) => void;
  onRenamePlaylist: (playlistId: number, name: string) => void;
  /// Lleva la búsqueda actual a la biblioteca entera.
  onSearchEverywhere: () => void;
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

export const MainContent = memo(function MainContent({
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
  onRenamePlaylist,
  onSearchEverywhere,
  onChangeCover,
  onResetCover,
  onNavigate,
  onImportFolder,
}: MainContentProps) {
  const [sortOpen, setSortOpen] = useState(false);
  const [newName, setNewName] = useState<string | null>(null);
  const sortRef = useRef<HTMLDivElement>(null);

  useDismiss(sortRef, sortOpen, () => setSortOpen(false));

  const collection = useMemo(() => {
    const q = fold(searchQuery.trim());

    const filterAndSort = (list: Track[], preserveOrder: boolean) => {
      const filtered = q
        ? list.filter(
            (t) =>
              fold(t.title).includes(q) ||
              fold(t.artist).includes(q) ||
              fold(t.album).includes(q) ||
              fold(t.genre).includes(q) ||
              fold(t.format).includes(q)
          )
        : [...list];

      if (!preserveOrder) {
        filtered.sort((a, b) => {
          switch (sortBy) {
            case 'Title':
              return byName(a.title, b.title);
            case 'Artist':
              return (
                byName(albumArtist(a), albumArtist(b)) ||
                byName(a.album, b.album) ||
                (a.track_number ?? 0) - (b.track_number ?? 0)
              );
            case 'Album':
              return (
                byName(a.album, b.album) ||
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
        heroKind: 'cover' as const,
        coverKey: plCoverKey,
        coverUrl: chosen?.data_url,
        items: list,
        playlistId: pl?.id,
      };
    }

    if (mainView.kind === 'AlbumDetail') {
      const raw = tracks
        .filter((t) => inAlbum(t, mainView.album, mainView.artist))
        .sort((a, b) => (a.track_number ?? 0) - (b.track_number ?? 0));
      const list = filterAndSort(raw, true);
      const albumCoverKey =
        raw[0]?.cover_key ??
        `album::${mainView.album.toLowerCase()}::${mainView.artist.toLowerCase()}`;
      const firstCover = covers[albumCoverKey];
      return {
        title: mainView.album,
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
      heroKind: 'allsongs' as const,
      coverKey: undefined as string | undefined,
      coverUrl: undefined,
      items: list,
      playlistId: undefined,
    };
  }, [mainView, tracks, playlists, covers, searchQuery, sortBy]);

  if (mainView.kind === 'Albums') {
    const q = fold(searchQuery.trim());
    const visibleAlbums = q
      ? albums.filter(
          (a) =>
            fold(a.name).includes(q) || fold(a.artist).includes(q)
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
          <p className="mt-1 text-[13px] text-white/75">
            {visibleAlbums.length} {visibleAlbums.length === 1 ? 'álbum' : 'álbumes'}
          </p>
        </div>

        <div className="px-6 pb-8">
          {visibleAlbums.length === 0 ? (
            <EmptyNotice view={mainView} search={searchQuery} onImportFolder={onImportFolder} onSearchEverywhere={onSearchEverywhere} />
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
                    role="button"
                    tabIndex={0}
                    aria-label={`${al.name}, ${al.artist}`}
                    onClick={() =>
                      onNavigate({ kind: 'AlbumDetail', album: al.name, artist: al.artist })
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && e.target === e.currentTarget) e.currentTarget.click();
                    }}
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
                    <p className="mt-0.5 truncate text-[12.5px] text-white/65">
                      {al.artist}
                      {al.year ? `, ${al.year}` : ''}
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
  // Con cuatro portadas distintas, un mosaico; con menos, la primera.
  const heroCovers =
    collection.heroKind === 'allsongs'
      ? [...new Set(tracks.map((t) => covers[t.cover_key]?.data_url).filter(Boolean))].slice(0, 4)
      : [];
  const mosaic = heroCovers.length === 4 ? heroCovers : [];
  const heroCover = collection.coverUrl ?? heroCovers[0];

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
            ) : heroCover ? (
              <img
                src={heroCover}
                alt={collection.title}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-white/8">
                <Music className="h-12 w-12 text-white/70" strokeWidth={1.8} />
              </div>
            )}

            {/* Overlay editable en álbumes y playlists */}
            {collection.coverKey && (
              <div className="surco-transition absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-black/62 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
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
            {newName !== null && collection.playlistId !== undefined ? (
              <input
                autoFocus
                value={newName}
                maxLength={100}
                aria-label="Nombre de la playlist"
                onChange={(e) => setNewName(e.target.value)}
                onFocus={(e) => e.target.select()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                  if (e.key === 'Escape') setNewName(null);
                }}
                onBlur={() => {
                  const name = newName.trim();
                  if (name && name !== collection.title) {
                    onRenamePlaylist(collection.playlistId!, name);
                  }
                  setNewName(null);
                }}
                className="-mx-2 w-full rounded-lg bg-black/30 px-2 text-[34px] leading-[1.2] font-bold tracking-[-0.025em] text-white ring-1 ring-white/25 outline-none focus:ring-white/60 @max-[560px]:text-[24px]"
              />
            ) : (
              <h1 className="line-clamp-2 text-[34px] leading-[1.08] font-bold tracking-[-0.025em] text-balance text-white @max-[560px]:text-[24px]">
                {collection.title}
              </h1>
            )}
            {mainView.kind === 'AlbumDetail' && (
              <p className="mt-1 truncate text-[17px] font-medium text-white/90 @max-[560px]:text-[15px]">
                {mainView.artist}
              </p>
            )}
            <p className="mt-1.5 text-[13px] text-white/75">
              {collection.items.length === 0 ? (
                'Sin canciones'
              ) : (
                <>
                  {collection.items.length} {collection.items.length === 1 ? 'canción' : 'canciones'},{' '}
                  <span className="whitespace-nowrap">{formatTotalDuration(totalSecs)}</span>
                </>
              )}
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

        {collection.playlistId !== undefined && (
          <button
            type="button"
            title="Cambiar el nombre"
            aria-label="Cambiar el nombre de la playlist"
            onClick={() => setNewName(collection.title)}
            className="surco-transition absolute top-3 right-4 z-10 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-white/75 hover:bg-white/12 hover:text-white"
          >
            <Pencil className="h-4 w-4" strokeWidth={2} />
          </button>
        )}

        {/* Un álbum o una playlist ya tienen su propio orden */}
        <div
          className="absolute top-3 right-4 z-10"
          hidden={mainView.kind === 'PlaylistDetail' || mainView.kind === 'AlbumDetail'}
        >
          <div className="relative" ref={sortRef}>
            <button
              type="button"
              onClick={() => setSortOpen((v) => !v)}
              aria-expanded={sortOpen}
              aria-label={`Ordenar por: ${SORT_LABELS[sortBy]}`}
              className="surco-transition flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[12.5px] font-medium text-[#d4d4d4] hover:text-white xl:text-[13px]"
            >
              <span className="@max-[560px]:sr-only">{SORT_LABELS[sortBy]}</span>
              <ListFilter className="h-4 w-4" strokeWidth={2} />
            </button>

            {sortOpen && (
              <div className="animate-pop-in absolute top-9 right-0 z-30 w-44 surco-pop rounded-lg p-1.5">
                <p className="px-2.5 pt-1 pb-1.5 text-[12px] font-medium text-[#a7a7a7]">Ordenar por</p>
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
                      {selected && <Check className="h-4 w-4" strokeWidth={2.2} />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Cabecera de la tabla sin # innecesario */}
        <div hidden={collection.items.length === 0} className="mx-6 grid grid-cols-[34px_minmax(150px,1.7fr)_minmax(96px,1fr)_124px] items-center gap-3 border-b border-white/8 px-2 pb-2 text-[12px] text-white/65 @max-[460px]:mx-4 @max-[460px]:grid-cols-[24px_minmax(0,1fr)_66px] @max-[300px]:hidden">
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
          <EmptyNotice view={mainView} search={searchQuery} onImportFolder={onImportFolder} onSearchEverywhere={onSearchEverywhere} />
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
                        <Equalizer isPlaying className="h-3.5 gap-[2.5px]" barClass="w-[3px] rounded-[1.5px] bg-(--accent)" />
                      ) : (
                        <span
                          className="tabular-nums text-[13px] font-medium xl:text-[13.5px]"
                          style={{ color: isCurrent ? 'var(--accent)' : 'rgba(255, 255, 255, 0.65)' }}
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
                        alt=""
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
                          <span title="Tiene video" className="shrink-0 text-[#a7a7a7]">
                            <Film className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[12.5px] text-white/65 group-hover:text-white/85">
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
                        artist: albumArtist(track),
                      })
                    }
                    className="cursor-pointer truncate text-left text-[12.5px] text-white/65 transition-colors @max-[460px]:hidden hover:text-white hover:underline xl:text-[13px]"
                  >
                    {track.album}
                  </button>

                  {/* Acciones (+, corazón) solo en hover salvo favorito activo + duración */}
                  <div className="flex items-center justify-end gap-1 pr-1 @max-[300px]:hidden xl:gap-1.5">
                    <button
                      type="button"
                      title="Añadir a playlist"
                      onClick={() => onOpenAddToPlaylist(track.id)}
                      className="surco-transition flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-white/70 opacity-0 @max-[460px]:hidden group-hover:opacity-100 focus-visible:opacity-100 hover:scale-110 hover:text-white"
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
                          : 'text-white/70 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:text-white'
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
                        className="surco-transition flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-white/70 opacity-0 @max-[460px]:hidden group-hover:opacity-100 focus-visible:opacity-100 hover:text-white"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        title="Quitar de la biblioteca"
                        onClick={() => onDeleteTrack(track)}
                        className="surco-transition flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-white/70 opacity-0 @max-[460px]:hidden group-hover:opacity-100 focus-visible:opacity-100 hover:text-white"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}

                    <span className="tabular-nums w-9 text-right text-[12.5px] text-white/65 xl:w-10">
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
}, sameData);

/// Qué decir cuando no hay nada que mostrar, según dónde se esté.
function EmptyNotice({
  view,
  search,
  onImportFolder,
  onSearchEverywhere,
}: {
  view: MainView;
  search: string;
  onImportFolder: () => void;
  onSearchEverywhere: () => void;
}) {
  const query = search.trim();
  let Icon = Disc3;
  let title = 'Tu biblioteca está vacía';
  let body = 'Arrastra aquí canciones o carpetas, o elige una carpeta de tu equipo.';
  let action: { label: string; run: () => void } | null = { label: 'Importar carpeta', run: onImportFolder };

  if (query) {
    Icon = Search;
    title = `Nada con «${query}»`;
    body = 'Prueba con otra palabra: busca en títulos, artistas y álbumes.';
    action = view.kind === 'AllSongs' ? null : { label: 'Buscar en toda tu biblioteca', run: onSearchEverywhere };
  } else if (view.kind === 'Favorites') {
    Icon = Heart;
    title = 'Aún no tienes favoritas';
    body = 'Pulsa el corazón de una canción y aparecerá aquí.';
    action = null;
  } else if (view.kind === 'PlaylistDetail') {
    Icon = ListPlus;
    title = 'Esta playlist está vacía';
    body = 'En cualquier canción, pulsa el botón + para añadirla.';
    action = null;
  }

  return (
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
      <Icon className="mb-3.5 h-9 w-9 text-white/55" strokeWidth={1.6} />
      <p className="text-[16px] font-semibold text-balance text-white">{title}</p>
      <p className="mt-1 max-w-xs text-[13px] text-pretty text-white/70">{body}</p>
      {action && (
        <button type="button" onClick={action.run} className="surco-pill mt-5 bg-white text-black hover:bg-white/88">
          {action.label}
        </button>
      )}
    </div>
  );
}
