// Barra superior minimalista con buscador píldora y botones-icono discretos.

import {
  ChevronLeft,
  ChevronRight,
  Disc3,
  FolderInput,
  Maximize2,
  PictureInPicture2,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { RefObject } from 'react';
import type { RightTab } from '../types/surco';
import { YouTubeButton } from './YouTubeImport';

interface TopBarProps {
  canGoBack: boolean;
  canGoForward: boolean;
  onBack: () => void;
  onForward: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  searchInputRef: RefObject<HTMLInputElement | null>;
  onImportFolder: () => void;
  youtubeActive: number;
  onOpenYouTube: () => void;
  rightPanelOpen: boolean;
  activeRightTab: RightTab;
  onToggleRightTab: (tab: RightTab) => void;
  onEnterCompact: () => void;
  onOpenFocusMode: () => void;
  onLogoClick: () => void;
}

export function TopBar({
  canGoBack,
  canGoForward,
  onBack,
  onForward,
  searchQuery,
  onSearchChange,
  searchInputRef,
  onImportFolder,
  youtubeActive,
  onOpenYouTube,
  rightPanelOpen,
  activeRightTab,
  onToggleRightTab,
  onEnterCompact,
  onOpenFocusMode,
  onLogoClick,
}: TopBarProps) {
  const vinylActive = rightPanelOpen && activeRightTab === 'VinylEditor';
  const styleActive = rightPanelOpen && activeRightTab === 'InterfaceStyle';

  const navBtnClass =
    'surco-transition flex h-8 w-8 items-center justify-center rounded-full bg-transparent text-[#a7a7a7] hover:bg-white/[0.08] hover:text-white disabled:cursor-default disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-[#a7a7a7]';

  const iconActionBtnClass =
    'surco-transition flex h-8 w-8 cursor-pointer items-center justify-center rounded-full hover:bg-white/[0.08] hover:text-white';

  return (
    <header className="relative z-20 flex h-14 shrink-0 items-center justify-between gap-2 px-3">
      {/* Izquierda: emblema circular Surco + flechas de historial limpias */}
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={onLogoClick}
          title="Surco — Ir a todas tus canciones"
          className="surco-play-scale flex h-8 w-8 cursor-pointer items-center justify-center rounded-full"
        >
          <Disc3 className="h-5.5 w-5.5 text-white" strokeWidth={2} />
        </button>

        <div className="ml-0.5 flex items-center gap-0.5">
          <button
            type="button"
            disabled={!canGoBack}
            onClick={onBack}
            title="Atrás"
            className={navBtnClass}
          >
            <ChevronLeft className="h-4.5 w-4.5" strokeWidth={2.2} />
          </button>
          <button
            type="button"
            disabled={!canGoForward}
            onClick={onForward}
            title="Adelante"
            className={navBtnClass}
          >
            <ChevronRight className="h-4.5 w-4.5" strokeWidth={2.2} />
          </button>
        </div>
      </div>

      {/* Centro: buscador tipo píldora estilo Spotify Desktop + botón importar carpeta */}
      <div className="mx-2 flex min-w-0 flex-1 max-w-[360px] items-center xl:max-w-[440px]">
        <div
          className="surco-transition group flex h-9 w-full items-center rounded-full px-3 ring-1 ring-transparent focus-within:ring-white/30 xl:h-10 xl:px-3.5"
          style={{ backgroundColor: 'rgba(255, 255, 255, 0.09)' }}
        >
          <Search
            className="mr-2 h-4 w-4 shrink-0 text-[#b3b3b3] transition-colors group-focus-within:text-white xl:mr-2.5 xl:h-4.5 xl:w-4.5"
            strokeWidth={2}
          />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Buscar"
            aria-label="Buscar en tu biblioteca local"
            className="min-w-0 w-full bg-transparent text-[13px] font-medium text-white placeholder-[#9c9c9c] outline-none xl:text-[13.5px]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              title="Limpiar búsqueda"
              className="surco-transition mr-1 flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#b3b3b3] hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <span className="mx-1.5 h-4.5 w-px shrink-0 bg-white/15 xl:mx-2 xl:h-5" />
          <button
            type="button"
            onClick={onImportFolder}
            title="Importar carpeta de música o video local"
            className="surco-transition flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#b3b3b3] hover:scale-105 hover:text-white"
          >
            <FolderInput className="h-4 w-4 xl:h-4.5 xl:w-4.5" strokeWidth={1.9} />
          </button>
        </div>
      </div>

      {/* Derecha: 5 botones circulares solo icono sin etiquetas recargadas */}
      <div className="flex shrink-0 items-center gap-1">
        <YouTubeButton active={youtubeActive} className={iconActionBtnClass} onClick={onOpenYouTube} />

        <button
          type="button"
          onClick={() => onToggleRightTab('VinylEditor')}
          title="Personalizar vinilo"
          aria-label="Personalizar vinilo"
          className={iconActionBtnClass}
          style={{ color: vinylActive ? 'var(--accent)' : '#b3b3b3' }}
        >
          <Disc3 className="h-4 w-4" strokeWidth={2} />
        </button>

        <button
          type="button"
          onClick={() => onToggleRightTab('InterfaceStyle')}
          title="Estilo y colores"
          aria-label="Estilo y colores"
          className={iconActionBtnClass}
          style={{ color: styleActive ? 'var(--accent)' : '#b3b3b3' }}
        >
          <SlidersHorizontal className="h-4 w-4" strokeWidth={2} />
        </button>

        <button
          type="button"
          onClick={onEnterCompact}
          title="Modo compacto"
          aria-label="Modo compacto"
          className={iconActionBtnClass}
          style={{ color: '#b3b3b3' }}
        >
          <PictureInPicture2 className="h-4 w-4" strokeWidth={2} />
        </button>

        <button
          type="button"
          onClick={onOpenFocusMode}
          title="Vista inmersiva"
          aria-label="Vista inmersiva"
          className={iconActionBtnClass}
          style={{ color: '#b3b3b3' }}
        >
          <Maximize2 className="h-4 w-4" strokeWidth={2} />
        </button>
      </div>
    </header>
  );
}
