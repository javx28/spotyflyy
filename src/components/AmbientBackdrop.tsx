// Fondo ambiental reactivo detrás de las tres tarjetas flotantes con soporte real de opacidad y transparencia.

import type { AppearanceConfig } from '../types/surco';
import { shiftRgb } from '../utils/format';

interface AmbientBackdropProps {
  appearance: AppearanceConfig;
  dominantCover: [number, number, number];
}

export function AmbientBackdrop({ appearance, dominantCover }: AmbientBackdropProps) {
  const panelOp = Math.max(0.2, Math.min(1, appearance.panel_opacity ?? 1));
  const [cr, cg, cb] = dominantCover;
  const [ar, ag, ab] = appearance.accent_color;

  // En modo Oscuro Opaco con opacidad al 100% y sin transparencia real, es fondo sólido puro.
  if (appearance.mode === 'DarkOpaque' && !appearance.window_transparency && panelOp >= 0.99) {
    const [r, g, b] = shiftRgb(appearance.opaque_bg, -18);
    return (
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 z-0 transition-colors duration-300"
        style={{ backgroundColor: `rgb(${r}, ${g}, ${b})` }}
      />
    );
  }

  // En modo transparente o con opacidad reducida, reducimos el alfa del lienzo base para revelar el escritorio detrás.
  const baseTint =
    appearance.mode === 'DarkOpaque'
      ? shiftRgb(appearance.opaque_bg, -14)
      : appearance.translucent_tint;
  const [tr, tg, tb] = baseTint;
  const effectiveOp =
    appearance.mode === 'DarkOpaque'
      ? panelOp
      : Math.max(0.2, Math.min(0.96, appearance.translucent_opacity));
  const blur = Math.max(0, Math.min(1, appearance.translucent_blur));

  const baseAlpha = appearance.window_transparency
    ? Math.max(0.06, effectiveOp * 0.42)
    : panelOp < 0.99
      ? Math.max(0.18, effectiveOp * 0.72)
      : 1;

  const orbStrength = appearance.window_transparency
    ? (0.18 + (1 - effectiveOp) * 0.18).toFixed(3)
    : (0.34 + (1 - effectiveOp) * 0.36).toFixed(3);
  const accentStrength = appearance.window_transparency
    ? (0.1 + blur * 0.1).toFixed(3)
    : (0.18 + blur * 0.16).toFixed(3);

  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden transition-all duration-300"
      style={{
        backgroundColor: `rgba(${tr}, ${tg}, ${tb}, ${baseAlpha.toFixed(3)})`,
        backgroundImage: `
          radial-gradient(62% 58% at 82% 34%, rgba(${cr}, ${cg}, ${cb}, ${orbStrength}) 0%, transparent 72%),
          radial-gradient(52% 48% at 22% 18%, rgba(${ar}, ${ag}, ${ab}, ${accentStrength}) 0%, transparent 70%)
        `,
      }}
    />
  );
}
