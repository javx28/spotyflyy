// Panel lateral izquierdo "Tu biblioteca" 100% local con modo expandido y modo colapsado en carátulas.

import {
  Disc3,
  FileAudio,
  FolderPlus,
  Heart,
  Library,
  ListPlus,
  Music,
  Plus,
  Trash2,
  Youtube,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  AlbumGroup,
  CoverPayload,
  LibraryFilter,
  MainView,
  Playlist,
  Track,
} from '../types/surco';

interface LeftSidebarProps {
  tracks: Track[];
  playlists: Playlist[];
  albums: AlbumGroup[];
  covers: Record<string, CoverPayload>;
  mainView: MainView;
  libFilter: LibraryFilter;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onFilterChange: (f: LibraryFilter) => void;
  onNavigate: (view: MainView) => void;
  onImportFolder: () => void;
  onImportFiles: () => void;
  onOpenYouTube: () => void;
  onCreatePlaylist: (name: string) => void;
  onDeletePlaylist: (id: number) => void;
}

export function LeftSidebar({
  tracks,
  playlists,
  albums,
  covers,
  mainView,
  libFilter,
  collapsed,
  onToggleCollapse,
  onFilterChange,
  onNavigate,
  onImportFolder,
  onImportFiles,
  onOpenYouTube,
  onCreatePlaylist,
  onDeletePlaylist,
}: LeftSidebarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [creatingPlaylist, setCreatingPlaylist] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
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

  const favoriteCount = tracks.filter((t) => t.favorite).length;

  const submitPlaylist = () => {
    const clean = newPlaylistName.trim();
    if (!clean) return;
    onCreatePlaylist(clean);
    setNewPlaylistName('');
    setCreatingPlaylist(false);
  };

  // Menú contextual compartido para crear playlist o importar carpeta/archivos
  const renderLibraryMenu = (positionClass: string) =>
    menuOpen && (
      <div
        className={`animate-pop-in absolute z-40 w-52 surco-pop rounded-lg p-1.5 ${positionClass}`}
      >
        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            if (collapsed) onToggleCollapse();
            setCreatingPlaylist(true);
          }}
          className="surco-transition flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[12.5px] font-medium text-white hover:bg-white/10"
        >
          <ListPlus className="h-4 w-4 text-[#b3b3b3]" />
          <span>Crear nueva playlist</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            onImportFolder();
          }}
          className="surco-transition flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[12.5px] font-medium text-white hover:bg-white/10"
        >
          <FolderPlus className="h-4 w-4 text-[#b3b3b3]" />
          <span>Importar carpeta</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            onImportFiles();
          }}
          className="surco-transition flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[12.5px] font-medium text-white hover:bg-white/10"
        >
          <FileAudio className="h-4 w-4 text-[#b3b3b3]" />
          <span>Importar audio o video</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            onOpenYouTube();
          }}
          className="surco-transition flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[12.5px] font-medium text-white hover:bg-white/10"
        >
          <Youtube className="h-4 w-4 text-[#b3b3b3]" />
          <span>Añadir de YouTube o Spotify</span>
        </button>
      </div>
    );

  // Construimos las entradas visibles de forma uniforme para reutilizarlas entre colapsado y expandido
  const getPlaylistArt = (pl: Playlist, compact: boolean) => {
    const customPlCover = covers[`playlist::${pl.id}`]?.data_url;
    const firstTrack = pl.track_ids
      .map((id) => tracks.find((t) => t.id === id))
      .find(Boolean);
    const cover =
      customPlCover ??
      (firstTrack ? covers[firstTrack.cover_key]?.data_url : undefined);
    const sizeClass = compact ? 'h-11 w-11' : 'h-10 w-10 xl:h-11 xl:w-11';
    if (cover) {
      return (
        <img
          src={cover}
          alt={pl.name}
          className={`${sizeClass} shrink-0 rounded-md object-cover`}
        />
      );
    }
    return (
      <div className={`${sizeClass} flex shrink-0 items-center justify-center rounded-md bg-white/10`}>
        <Music className="h-4 w-4 text-[#b3b3b3]" />
      </div>
    );
  };

  const getAlbumArt = (al: AlbumGroup, compact: boolean) => {
    const cover = covers[al.cover_key]?.data_url;
    const sizeClass = compact ? 'h-11 w-11' : 'h-10 w-10 xl:h-11 xl:w-11';
    if (cover) {
      return (
        <img
          src={cover}
          alt={al.name}
          className={`${sizeClass} shrink-0 rounded-md object-cover`}
        />
      );
    }
    return (
      <div className={`${sizeClass} flex shrink-0 items-center justify-center rounded-md bg-white/10`}>
        <Disc3 className="h-4 w-4 text-[#b3b3b3]" />
      </div>
    );
  };

  if (collapsed) {
    return (
      <aside className="surco-panel relative flex h-full w-[72px] shrink-0 flex-col items-center overflow-visible">
        <div
          className="relative flex w-full flex-col items-center gap-2 px-2 pt-3 pb-2.5"
          ref={menuRef}
        >
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Expandir biblioteca"
            aria-label="Expandir biblioteca"
            className="surco-transition flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[#b3b3b3] hover:bg-white/[0.08] hover:text-white"
          >
            <Library className="h-5 w-5" strokeWidth={2.1} />
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            title="Crear playlist o importar música local"
            aria-label="Crear playlist o importar música"
            className="surco-transition flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white/[0.07] text-[#b3b3b3] hover:bg-white/[0.14] hover:text-white"
          >
            <Plus className="h-4.5 w-4.5" strokeWidth={2.2} />
          </button>

          {renderLibraryMenu('left-14 top-12')}
        </div>

        <div className="surco-scroll flex w-full flex-1 flex-col items-center gap-1.5 overflow-y-auto px-2 pb-3">
          {libFilter !== 'Albums' && (
            <>
              <CollapsedSidebarItem
                active={mainView.kind === 'Favorites'}
                title="Tus me gusta"
                onClick={() => onNavigate({ kind: 'Favorites' })}
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-md bg-white/10">
                  <Heart className="h-4.5 w-4.5 fill-white text-white" />
                </div>
              </CollapsedSidebarItem>

              <CollapsedSidebarItem
                active={mainView.kind === 'AllSongs'}
                title="Todas tus canciones"
                onClick={() => onNavigate({ kind: 'AllSongs' })}
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-md bg-white/10">
                  <Music className="h-5 w-5 text-white" strokeWidth={2.2} />
                </div>
              </CollapsedSidebarItem>
            </>
          )}

          {libFilter === 'All' && (
            <CollapsedSidebarItem
              active={mainView.kind === 'Albums'}
              title="Álbumes"
              onClick={() => onNavigate({ kind: 'Albums' })}
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-md bg-white/10">
                <Disc3 className="h-5 w-5 text-[#e4e6eb]" strokeWidth={2} />
              </div>
            </CollapsedSidebarItem>
          )}

          {(libFilter === 'All' || libFilter === 'Playlists') &&
            playlists.map((pl) => (
              <CollapsedSidebarItem
                key={pl.id}
                active={mainView.kind === 'PlaylistDetail' && mainView.playlistId === pl.id}
                title={pl.name}
                onClick={() => onNavigate({ kind: 'PlaylistDetail', playlistId: pl.id })}
              >
                {getPlaylistArt(pl, true)}
              </CollapsedSidebarItem>
            ))}

          {libFilter === 'Albums' &&
            albums.map((al) => (
              <CollapsedSidebarItem
                key={`${al.name}::${al.artist}`}
                active={
                  mainView.kind === 'AlbumDetail' &&
                  mainView.album === al.name &&
                  mainView.artist === al.artist
                }
                title={`${al.name} — ${al.artist}`}
                onClick={() =>
                  onNavigate({ kind: 'AlbumDetail', album: al.name, artist: al.artist })
                }
              >
                {getAlbumArt(al, true)}
              </CollapsedSidebarItem>
            ))}
        </div>
      </aside>
    );
  }

  return (
    <aside className="surco-panel flex h-full w-[232px] shrink-0 flex-col overflow-hidden xl:w-[248px]">
      {/* Cabecera de Tu biblioteca + botón colapsar y botón + con menú contextual */}
      <div
        className="relative flex items-center justify-between px-3.5 pt-3 pb-2 xl:px-4 xl:pt-3.5 xl:pb-2.5"
        ref={menuRef}
      >
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Contraer biblioteca"
          className="surco-transition flex cursor-pointer items-center gap-2 text-[#b3b3b3] hover:text-white"
        >
          <Library className="h-4.5 w-4.5 xl:h-5 xl:w-5" strokeWidth={2.1} />
          <span className="text-[14px] font-bold tracking-tight text-white xl:text-[15px]">
            Tu biblioteca
          </span>
        </button>

        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          title="Crear playlist o importar música local"
          className="surco-transition flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#b3b3b3] hover:bg-white/[0.09] hover:text-white xl:h-8 xl:w-8"
        >
          <Plus className="h-4.5 w-4.5" strokeWidth={2.2} />
        </button>

        {renderLibraryMenu('top-11 right-2.5')}
      </div>

      {/* Píldoras de filtro con ajuste cómodo */}
      <div className="flex items-center gap-1.5 px-3.5 pb-2.5 xl:gap-2 xl:px-4 xl:pb-3">
        {(
          [
            ['All', 'Todo'],
            ['Playlists', 'Playlists'],
            ['Albums', 'Álbumes'],
          ] as const
        ).map(([key, label]) => {
          const active = libFilter === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onFilterChange(key)}
              className="surco-transition shrink-0 cursor-pointer whitespace-nowrap rounded-full px-2.5 py-1 text-[11.5px] font-semibold xl:px-3 xl:py-1.5 xl:text-[12px]"
              style={{
                backgroundColor: active ? '#ffffff' : 'var(--pill-bg)',
                color: active ? '#000000' : '#eaeaea',
              }}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* Formulario rápido inline para crear playlist */}
      {creatingPlaylist && (
        <div className="mx-3 mb-2 rounded-lg bg-white/[0.06] p-2.5">
          <input
            type="text"
            autoFocus
            value={newPlaylistName}
            onChange={(e) => setNewPlaylistName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submitPlaylist();
              if (e.key === 'Escape') setCreatingPlaylist(false);
            }}
            placeholder="Nombre de la playlist..."
            className="mb-2 w-full rounded-md bg-black/40 px-2.5 py-1.5 text-[12px] text-white placeholder-[#8a8a8a] outline-none ring-1 ring-white/15 focus:ring-white/40"
          />
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setCreatingPlaylist(false)}
              className="surco-transition cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold text-[#b3b3b3] hover:text-white"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={submitPlaylist}
              className="surco-transition cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold text-black"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              Crear
            </button>
          </div>
        </div>
      )}

      {/* Lista scrolleable de colecciones locales */}
      <div className="surco-scroll flex-1 space-y-0.5 overflow-y-auto px-2 pb-3">
        {libFilter !== 'Albums' && (
          <>
            <SidebarItem
              active={mainView.kind === 'Favorites'}
              title="Tus me gusta"
              subtitle={`Lista, ${favoriteCount} ${favoriteCount === 1 ? 'canción' : 'canciones'}`}
              onClick={() => onNavigate({ kind: 'Favorites' })}
              art={
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-white/10 xl:h-11 xl:w-11">
                  <Heart className="h-4.5 w-4.5 fill-white text-white" />
                </div>
              }
            />

            <SidebarItem
              active={mainView.kind === 'AllSongs'}
              title="Todas tus canciones"
              subtitle={`Local, ${tracks.length} ${tracks.length === 1 ? 'pista' : 'pistas'}`}
              onClick={() => onNavigate({ kind: 'AllSongs' })}
              art={
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-white/10 xl:h-11 xl:w-11">
                  <Music className="h-4.5 w-4.5 text-white xl:h-5 xl:w-5" strokeWidth={2.2} />
                </div>
              }
            />
          </>
        )}

        {libFilter === 'All' && (
          <SidebarItem
            active={mainView.kind === 'Albums'}
            title="Álbumes"
            subtitle={`Colección, ${albums.length} ${albums.length === 1 ? 'disco' : 'discos'}`}
            onClick={() => onNavigate({ kind: 'Albums' })}
            art={
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-white/10 xl:h-11 xl:w-11">
                <Disc3 className="h-4.5 w-4.5 text-[#e4e6eb] xl:h-5 xl:w-5" strokeWidth={2} />
              </div>
            }
          />
        )}

        {(libFilter === 'All' || libFilter === 'Playlists') &&
          playlists.map((pl) => (
            <SidebarItem
              key={pl.id}
              active={mainView.kind === 'PlaylistDetail' && mainView.playlistId === pl.id}
              title={pl.name}
              subtitle={`Playlist, ${pl.track_ids.length} ${pl.track_ids.length === 1 ? 'canción' : 'canciones'}`}
              onClick={() => onNavigate({ kind: 'PlaylistDetail', playlistId: pl.id })}
              onDelete={() => onDeletePlaylist(pl.id)}
              art={getPlaylistArt(pl, false)}
            />
          ))}

        {libFilter === 'Albums' &&
          albums.map((al) => (
            <SidebarItem
              key={`${al.name}::${al.artist}`}
              active={
                mainView.kind === 'AlbumDetail' &&
                mainView.album === al.name &&
                mainView.artist === al.artist
              }
              title={al.name}
              subtitle={`Álbum, ${al.artist}`}
              onClick={() =>
                onNavigate({ kind: 'AlbumDetail', album: al.name, artist: al.artist })
              }
              art={getAlbumArt(al, false)}
            />
          ))}
      </div>
    </aside>
  );
}

function CollapsedSidebarItem({
  active,
  title,
  onClick,
  children,
}: {
  active: boolean;
  title: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className={`surco-transition flex h-13 w-13 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-white/[0.1] ${
        active ? 'bg-white/14' : ''
      }`}
    >
      {children}
    </button>
  );
}

interface SidebarItemProps {
  active: boolean;
  title: string;
  subtitle: string;
  art: React.ReactNode;
  onClick: () => void;
  onDelete?: () => void;
}

function SidebarItem({ active, title, subtitle, art, onClick, onDelete }: SidebarItemProps) {
  return (
    <div
      className="surco-transition group relative flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 xl:gap-3"
      style={{
        backgroundColor: active ? 'rgba(255, 255, 255, 0.11)' : 'transparent',
      }}
      onClick={onClick}
    >
      <div className="pointer-events-none absolute inset-0 rounded-lg bg-white/[0.06] opacity-0 transition-opacity duration-150 group-hover:opacity-100" />
      <div className="relative z-10 shrink-0">{art}</div>
      <div className="relative z-10 min-w-0 flex-1">
        <p
          className="truncate text-[13.5px] font-medium leading-tight"
          style={{ color: '#ffffff' }}
        >
          {title}
        </p>
        <p className="mt-0.5 truncate text-[11px] text-[#a7a7a7] xl:text-[11.5px]">{subtitle}</p>
      </div>
      {onDelete && (
        <button
          type="button"
          title="Eliminar playlist"
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          className="surco-transition relative z-10 flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#a7a7a7] opacity-0 group-hover:opacity-100 hover:bg-white/10 hover:text-white"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
