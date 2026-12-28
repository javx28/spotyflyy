// Dibuja el disco de vinilo: `paintDisc` es lo que gira (material, surcos y etiqueta) y `paintLight`,
// la luz que le cae encima, que se queda quieta. Todo se mide en radios del disco: 0 es el centro y 1, el borde.

import type { VinylConfig, VinylMaterial } from '../types/surco';
import { inkFor, lightenRgb } from './format';

type Rgb = [number, number, number];

const HOLE = 0.026;
/// Franja lisa entre la etiqueta y el primer surco.
const DEAD_WAX = 0.07;
const LAST_GROOVE = 0.968;
/// Separaciones entre canciones.
const GAPS = [0.52, 0.65, 0.77, 0.88];

/// Cómo refleja cada material: `sharp` estrecha el brillo, `power` lo aviva y `shade` oscurece lo que no brilla.
const GLOSS: Record<VinylMaterial, { sharp: number; power: number; shade: number }> = {
  ClassicBlack: { sharp: 26, power: 0.3, shade: 0 },
  Translucent: { sharp: 26, power: 0.26, shade: 0 },
  Colored: { sharp: 20, power: 0.24, shade: 0.12 },
  PictureDisc: { sharp: 30, power: 0.2, shade: 0.1 },
  Splatter: { sharp: 20, power: 0.24, shade: 0.12 },
  Marble: { sharp: 20, power: 0.24, shade: 0.12 },
  GoldEdition: { sharp: 9, power: 0.6, shade: 0.34 },
  Holographic: { sharp: 6, power: 0.62, shade: 0.24 },
};

const css = ([r, g, b]: Rgb, alpha = 1) => `rgb(${r} ${g} ${b} / ${alpha})`;
const mix = (a: Rgb, b: Rgb, t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * t)) as Rgb;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (from: number, to: number, v: number) => {
  const t = clamp01((v - from) / (to - from));
  return t * t * (3 - 2 * t);
};
const BLACK: Rgb = [0, 0, 0];
const WHITE: Rgb = [255, 255, 255];

/// Azar que siempre da lo mismo: las manchas no cambian de sitio al redibujar.
function seeded(seed: number) {
  let x = seed;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 4294967296;
  };
}

function lattice(x: number, y: number) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/// Ruido suave con tres niveles de detalle, de 0 a 1.
function clouds(x: number, y: number) {
  let sum = 0;
  for (let octave = 0, weight = 0.57; octave < 3; octave++, weight /= 2) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const u = smooth(0, 1, x - xi);
    const v = smooth(0, 1, y - yi);
    const top = lattice(xi, yi) * (1 - u) + lattice(xi + 1, yi) * u;
    const low = lattice(xi, yi + 1) * (1 - u) + lattice(xi + 1, yi + 1) * u;
    sum += (top * (1 - v) + low * v) * weight;
    x = x * 2.1 + 9.2;
    y = y * 2.1 + 3.7;
  }
  return sum;
}

function circle(ctx: CanvasRenderingContext2D, r: number, hole = 0) {
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  if (hole > 0) ctx.arc(0, 0, hole, 0, Math.PI * 2, true);
}

/// Prepara el lienzo con el centro del disco en (0, 0) y su borde en 1.
function start(canvas: HTMLCanvasElement, size: number) {
  canvas.width = canvas.height = size; // también lo borra
  const ctx = canvas.getContext('2d')!;
  ctx.translate(size / 2, size / 2);
  ctx.scale(size / 2, size / 2);
  ctx.imageSmoothingQuality = 'high';
  return ctx;
}

/// Lienzo pintado punto a punto. Es pequeño y se amplía: lo que pinta es suave y así tarda poco.
function perPixel(side: number, paint: (x: number, y: number) => [number, number, number, number]) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(side, side);
  for (let i = 0; i < side * side; i++) {
    const x = (((i % side) + 0.5) / side) * 2 - 1;
    const y = ((Math.floor(i / side) + 0.5) / side) * 2 - 1;
    if (x * x + y * y < 1.03) image.data.set(paint(x, y), i * 4);
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

export async function loadCover(url?: string): Promise<HTMLImageElement | null> {
  if (!url) return null;
  const img = new Image();
  img.src = url;
  return img.decode().then(
    () => img,
    () => null // una portada ilegible deja la etiqueta lisa
  );
}

export function paintDisc(
  canvas: HTMLCanvasElement,
  size: number,
  config: VinylConfig,
  cover: HTMLImageElement | null,
  title: string,
  artist: string
) {
  const ctx = start(canvas, size);
  const label = config.label_size;
  const base = config.disc_color;
  const second = config.secondary_color;
  const fill = (stops: Array<[number, string]>) => {
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    stops.forEach(([at, color]) => g.addColorStop(at, color));
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
  };

  ctx.save();
  circle(ctx, 0.995);
  ctx.clip();

  switch (config.material) {
    case 'ClassicBlack':
      fill([[label, '#161618'], [1, '#101011']]);
      break;
    case 'Colored':
      fill([[label, css(mix(base, BLACK, 0.08))], [1, css(base)]]);
      break;
    case 'Translucent': {
      // La luz se acumula en el borde, como en el acrílico.
      const alpha = config.disc_opacity;
      const lit = mix(base, WHITE, 0.18);
      fill([[label, css(mix(base, BLACK, 0.25), alpha)], [0.86, css(base, alpha * 0.82)], [1, css(lit, alpha)]]);
      break;
    }
    case 'PictureDisc':
      if (cover) ctx.drawImage(cover, -1, -1, 2, 2);
      else fill([[0, css(base)], [1, css(mix(base, BLACK, 0.3))]]);
      break;
    case 'GoldEdition':
      fill([[label, '#b2937a'], [1, '#a38469']]);
      break;
    case 'Holographic':
      fill([[label, '#b9b9be'], [1, '#aaabb2']]);
      break;
    case 'Marble': {
      const marble = perPixel(Math.min(360, size), (x, y) => {
        // Se retuerce un poco hacia fuera, como la pasta de vinilo al prensarla.
        const turn = 0.9 * Math.hypot(x, y);
        const px = x * Math.cos(turn) - y * Math.sin(turn);
        const py = x * Math.sin(turn) + y * Math.cos(turn);
        const wx = clouds(px * 1.4 + 4, py * 1.4);
        const wy = clouds(px * 1.4, py * 1.4 + 8);
        const n = clouds(px * 1.2 + wx * 2.2, py * 1.2 + wy * 2.2);
        return [...mix(mix(base, BLACK, 0.28), mix(base, second, 0.42), smooth(0.34, 0.66, n)), 255];
      });
      ctx.drawImage(marble, -1, -1, 2, 2);
      break;
    }
    case 'Splatter': {
      fill([[0, css(base)], [1, css(mix(base, BLACK, 0.12))]]);
      // Motas finas, casi todas diminutas, como en una piedra pulida.
      const rnd = seeded(71337);
      ctx.fillStyle = css(second, 0.8);
      for (let i = 0; i < 260; i++) {
        const angle = rnd() * Math.PI * 2;
        const r = Math.sqrt(label ** 2 + rnd() * (1 - label ** 2));
        const dot = 0.003 + rnd() ** 5 * 0.022;
        ctx.beginPath();
        ctx.ellipse(Math.cos(angle) * r, Math.sin(angle) * r, dot * (1 + rnd() * 0.6), dot, angle, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Un velo desigual apenas visible: sin él, un disco liso no parece que gire.
  const veil = ctx.createConicGradient(0, 0, 0);
  [0, 0.03, 0.005, 0.035, 0.01, 0.028, 0].forEach((a, i) => veil.addColorStop(i / 6, `rgb(255 255 255 / ${a})`));
  ctx.fillStyle = veil;
  ctx.fillRect(-1, -1, 2, 2);

  grooves(ctx, size, label, (r, width, depth) => {
    ctx.lineWidth = width;
    ctx.strokeStyle = `rgb(0 0 0 / ${(0.16 * depth * config.groove_intensity).toFixed(3)})`;
    circle(ctx, r);
    ctx.stroke();
    ctx.strokeStyle = `rgb(255 255 255 / ${(0.03 * depth * config.groove_intensity).toFixed(3)})`;
    circle(ctx, r + width);
    ctx.stroke();
  });
  ctx.restore();

  // El disco con imagen ya es la portada: repetirla en la etiqueta sobra.
  const text = config.label_custom_text.trim();
  if (config.material !== 'PictureDisc' || !config.label_use_cover) {
    paintLabel(ctx, size, config, cover, text || title, artist);
  } else if (text) {
    paintTag(ctx, size, label, text);
  }

  ctx.globalCompositeOperation = 'destination-out';
  circle(ctx, HOLE);
  ctx.fill();
}

/// Recorre los surcos. Van a una distancia fija en píxeles: más juntos harían aguas.
function grooves(
  ctx: CanvasRenderingContext2D,
  size: number,
  label: number,
  draw: (r: number, width: number, depth: number) => void
) {
  const rnd = seeded(4242);
  const step = 6 / size;
  ctx.save();
  for (let r = label + DEAD_WAX; r < LAST_GROOVE; r += step) {
    if (!GAPS.some((gap) => Math.abs(r - gap) < step * 1.1)) draw(r, step / 2, 0.35 + 0.65 * rnd());
  }
  ctx.restore();
}

function paintLabel(
  ctx: CanvasRenderingContext2D,
  size: number,
  config: VinylConfig,
  cover: HTMLImageElement | null,
  title: string,
  artist: string
) {
  const r = config.label_size;
  const withCover = config.label_use_cover && cover;
  ctx.save();
  circle(ctx, r);
  ctx.clip();
  if (withCover) {
    ctx.drawImage(cover, -r, -r, r * 2, r * 2);
  } else {
    ctx.fillStyle = css(config.label_color);
    ctx.fillRect(-r, -r, r * 2, r * 2);
  }
  ctx.restore();
  ctx.strokeStyle = 'rgb(0 0 0 / 0.4)';
  ctx.lineWidth = 0.007;
  circle(ctx, r);
  ctx.stroke();

  if (withCover) {
    if (config.label_custom_text.trim()) paintTag(ctx, size, r, title);
    return;
  }
  const ink = inkFor(config.label_color);
  line(ctx, size, title, -r * 0.42, r * 0.2, r * 1.56, `650`, ink);
  ctx.globalAlpha = 0.75;
  line(ctx, size, artist, r * 0.44, r * 0.16, r * 1.45, `500`, ink);
  ctx.globalAlpha = 1;
}

/// Texto propio sobre una portada: en una pastilla oscura, para que se lea con cualquier imagen.
function paintTag(ctx: CanvasRenderingContext2D, size: number, r: number, text: string) {
  ctx.fillStyle = 'rgb(0 0 0 / 0.62)';
  ctx.beginPath();
  ctx.roundRect(-r * 0.76, r * 0.33, r * 1.52, r * 0.34, r * 0.17);
  ctx.fill();
  line(ctx, size, text, r * 0.5, r * 0.18, r * 1.34, `650`, '#ffffff');
}

/// Una línea centrada. Si no cabe, primero encoge un poco y luego se recorta.
function line(
  ctx: CanvasRenderingContext2D,
  size: number,
  text: string,
  y: number,
  height: number,
  room: number,
  weight: string,
  color: string
) {
  const unit = size / 2;
  ctx.save();
  ctx.scale(1 / unit, 1 / unit); // las letras se miden en píxeles
  const setFont = (scale: number) => (ctx.font = `${weight} ${height * unit * scale}px "Adwaita Sans", sans-serif`);
  setFont(1);
  setFont(Math.min(1, Math.max(0.7, (room * unit) / ctx.measureText(text).width)));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  let shown = text;
  while (shown.length > 1 && ctx.measureText(shown).width > room * unit) {
    shown = `${shown.replace(/…$/, '').slice(0, -1).trimEnd()}…`;
  }
  ctx.fillText(shown, 0, y * unit);
  ctx.restore();
}

/// La luz sobre los surcos forma dos abanicos enfrentados. La segunda toma el color de la portada.
export function paintLight(canvas: HTMLCanvasElement, size: number, config: VinylConfig, tint: Rgb) {
  const ctx = start(canvas, size);
  const { sharp, power, shade } = GLOSS[config.material];
  const metal: Rgb | null = config.material === 'GoldEdition' ? [244, 224, 204] : null;
  const nacre = config.material === 'Holographic';
  const lights: Array<{ at: [number, number, number]; color: Rgb; k: number }> = [
    { at: [-1.25, -1.5, 1.5], color: metal ?? [240, 244, 255], k: 1 },
    { at: [1.7, -0.55, 1.2], color: metal ?? mix(lightenRgb(tint), WHITE, 0.35), k: 0.5 },
  ];

  const glow = perPixel(Math.min(360, size), (x, y) => {
    const rho = Math.hypot(x, y) || 1e-6;
    let [r, g, b, total] = [0, 0, 0, 0];
    for (const { at, color, k } of lights) {
      const lx = at[0] - x;
      const ly = at[1] - y;
      const far = Math.hypot(lx, ly, at[2]);
      const hz = at[2] / far + 1;
      const half = Math.hypot(lx / far, ly / far, hz);
      // Cuánto se aparta el reflejo de la perpendicular al surco: ahí es donde brilla.
      const off = (lx * -y + ly * x) / (rho * far * half);
      const lobe = (1 - off * off) ** (sharp * 6) * 0.7 + (1 - off * off) ** sharp * 0.3;
      const force = lobe * k * (4.2 / (far * far));
      const spread = Math.abs(lx * x + ly * y) / (rho * far);
      const shine = nacre ? pearl(spread) : color;
      r += shine[0] * force;
      g += shine[1] * force;
      b += shine[2] * force;
      total += force;
    }
    const bright = clamp01(total * power * config.sheen_intensity);
    const dark = shade * (1 - clamp01(total * 1.6));
    const alpha = bright + dark * (1 - bright);
    if (alpha < 0.002) return [0, 0, 0, 0];
    const keep = bright / alpha / Math.max(total, 1e-6);
    return [r * keep, g * keep, b * keep, alpha * 255];
  });

  ctx.save();
  circle(ctx, 0.995, config.material === 'PictureDisc' ? HOLE : config.label_size);
  ctx.clip();
  ctx.drawImage(glow, -1, -1, 2, 2);
  // Los surcos también rompen el brillo en hilos finos.
  ctx.globalCompositeOperation = 'destination-out';
  grooves(ctx, size, config.label_size, (r, width, depth) => {
    ctx.lineWidth = width;
    ctx.strokeStyle = `rgb(0 0 0 / ${(0.4 * depth * config.groove_intensity).toFixed(3)})`;
    circle(ctx, r);
    ctx.stroke();
  });
  ctx.restore();

  // Etiqueta de papel satinado y canto del disco, con la luz desde arriba a la izquierda.
  const diagonal = (stops: Array<[number, string]>, r: number) => {
    const g = ctx.createLinearGradient(-r * 0.7, -r * 0.7, r * 0.7, r * 0.7);
    stops.forEach(([at, color]) => g.addColorStop(at, color));
    return g;
  };
  if (config.material !== 'PictureDisc') {
    ctx.fillStyle = diagonal([[0, 'rgb(255 255 255 / 0.07)'], [0.5, 'rgb(255 255 255 / 0)'], [1, 'rgb(0 0 0 / 0.12)']], config.label_size);
    circle(ctx, config.label_size, HOLE);
    ctx.fill();
  }
  ctx.strokeStyle = diagonal([[0, 'rgb(255 255 255 / 0.26)'], [0.45, 'rgb(255 255 255 / 0.05)'], [1, 'rgb(255 255 255 / 0.12)']], 1);
  ctx.lineWidth = 0.009;
  circle(ctx, 0.989);
  ctx.stroke();
}

/// Reflejo de nácar: tonos pastel que cambian despacio según el ángulo de la luz.
const pearl = (spread: number) =>
  [0, 0.36, 0.64].map((phase) => 214 + 41 * Math.cos(Math.PI * 2 * (spread * 1.5 + phase))) as Rgb;
