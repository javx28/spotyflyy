// Fondo detrás de los paneles: la portada que suena, muy difuminada, es lo que se ve a través del cristal.

import type { AppearanceConfig, CoverPayload } from '../types/surco';
import { shiftRgb } from '../utils/format';
import { SoftCover } from './SoftCover';

interface AmbientBackdropProps {
  appearance: AppearanceConfig;
  cover?: CoverPayload;
}

export function AmbientBackdrop({ appearance, cover }: AmbientBackdropProps) {
  const solid = appearance.mode === 'DarkOpaque';

  // En Sólido con opacidad al 100% y sin ver el escritorio, es un color liso.
  if (solid && !appearance.window_transparency && appearance.panel_opacity >= 0.99) {
    return (
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 z-0 transition-colors duration-300"
        style={{ backgroundColor: `rgb(${shiftRgb(appearance.opaque_bg, -18).join(' ')})` }}
      />
    );
  }

  const seeDesktop = appearance.window_transparency;
  const tint = solid ? shiftRgb(appearance.opaque_bg, -14) : shiftRgb(appearance.translucent_tint, -8);
  const opacity = solid ? appearance.panel_opacity : appearance.translucent_opacity;

  // Con un escritorio claro detrás, por debajo de este mínimo los textos grises no se leen.
  const desktopTint = 0.6 + opacity * 0.3;

  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden transition-colors duration-300"
      style={{
        backgroundColor: `rgb(${tint.join(' ')} / ${seeDesktop ? desktopTint : 1})`,
      }}
    >
      <SoftCover
        url={cover?.data_url}
        amount={appearance.translucent_blur}
        opacity={seeDesktop ? 0.22 : 0.38}
      />
    </div>
  );
}
