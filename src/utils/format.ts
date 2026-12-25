// Utilidades de formato de tiempo, conversión RGB/Hex y respaldo de carátulas geométricas.

import type { AppearanceConfig, CoverPayload, Track, VinylConfig } from '../types/surco';

/// Formatea segundos en MM:SS.
export function formatTime(secs: number): string {
  const total = Math.max(0, Math.round(Number.isFinite(secs) ? secs : 0));
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

/// Formatea duración total en minutos/horas legibles para encabezados de colección.
export function formatTotalDuration(secs: number): string {
  const totalMin = Math.round(Math.max(0, secs) / 60);
  if (totalMin < 60) {
    return `${totalMin} min`;
  }
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m > 0 ? `${h} h ${m} min` : `${h} h`;
}

export function rgbToHex([r, g, b]: [number, number, number]): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [30, 215, 96];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) return [30, 215, 96];
  return [r, g, b];
}

export function rgbTupleStr([r, g, b]: [number, number, number]): string {
  return `${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}`;
}

export function shiftRgb(
  [r, g, b]: [number, number, number],
  delta: number
): [number, number, number] {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v + delta)));
  return [clamp(r), clamp(g), clamp(b)];
}

/// Luminancia relativa WCAG, de 0 (negro) a 1 (blanco).
function luminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/// Tinta negra o blanca, la que mejor se lea sobre ese color.
export function inkFor(rgb: [number, number, number]): string {
  return luminance(rgb) > 0.18 ? '#0b0d10' : '#ffffff';
}

/// Aclara un color hasta que se lea como texto sobre un fondo oscuro.
export function lightenRgb(rgb: [number, number, number]): [number, number, number] {
  let out = rgb;
  while (luminance(out) < 0.42) {
    out = out.map((v) => v + (255 - v) * 0.12 + 1) as [number, number, number];
  }
  return out;
}

export function appearancesEqual(a: AppearanceConfig, b: AppearanceConfig): boolean {
  return (
    a.mode === b.mode &&
    Math.abs(a.translucent_opacity - b.translucent_opacity) < 0.02 &&
    Math.abs((a.panel_opacity ?? 1) - (b.panel_opacity ?? 1)) < 0.02 &&
    Math.abs(a.translucent_blur - b.translucent_blur) < 0.02 &&
    a.translucent_tint[0] === b.translucent_tint[0] &&
    a.translucent_tint[1] === b.translucent_tint[1] &&
    a.translucent_tint[2] === b.translucent_tint[2] &&
    a.window_transparency === b.window_transparency &&
    a.opaque_bg[0] === b.opaque_bg[0] &&
    a.opaque_bg[1] === b.opaque_bg[1] &&
    a.opaque_bg[2] === b.opaque_bg[2] &&
    a.accent_color[0] === b.accent_color[0] &&
    a.accent_color[1] === b.accent_color[1] &&
    a.accent_color[2] === b.accent_color[2]
  );
}

export function defaultVinylConfig(): VinylConfig {
  return {
    material: 'ClassicBlack',
    disc_color: [214, 69, 80],
    secondary_color: [245, 200, 92],
    disc_opacity: 0.72,
    label_color: [226, 152, 72],
    label_use_cover: true,
    label_custom_text: '',
    label_size: 0.34,
    groove_intensity: 0.72,
    sheen_intensity: 0.68,
    scale: 1.0,
    show_tonearm: true,
    show_sleeve: false,
  };
}

export function defaultAppearanceConfig(): AppearanceConfig {
  return {
    mode: 'DarkOpaque',
    translucent_opacity: 0.78,
    translucent_blur: 0.68,
    translucent_tint: [18, 22, 32],
    window_transparency: false,
    opaque_bg: [18, 18, 18],
    accent_color: [30, 215, 96],
    panel_opacity: 1.0,
  };
}

/// Genera una carátula geométrica procedural en Canvas para el modo demo web.
export function generateProceduralCoverUrl(key: string, size = 256): CoverPayload {
  let hash = 2166136261 >>> 0;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }

  const palettes: Array<[[number, number, number], [number, number, number], [number, number, number]]> = [
    [[18, 32, 58], [88, 158, 226], [224, 240, 255]],
    [[24, 38, 68], [224, 122, 95], [242, 204, 143]],
    [[20, 48, 46], [64, 178, 146], [220, 236, 214]],
    [[46, 24, 52], [186, 88, 134], [244, 184, 140]],
    [[34, 26, 22], [206, 132, 62], [240, 222, 194]],
    [[18, 30, 56], [72, 149, 239], [168, 218, 220]],
    [[54, 22, 30], [218, 74, 84], [246, 206, 180]],
    [[26, 24, 46], [134, 98, 224], [216, 202, 255]],
  ];

  const keyIndex: Record<string, number> = {
    'demo::t1': 0,
    'demo::t2': 1,
    'demo::sesiones': 1,
    'demo::t3': 2,
    'demo::cuaderno': 2,
    'demo::t4': 3,
    'demo::t5': 4,
    'demo::silencio': 4,
    'demo::t6': 5,
    'demo::t7': 6,
    'demo::archivo': 6,
    'demo::t8': 7,
  };
  const idx = keyIndex[key] ?? hash % palettes.length;
  const [bg, mid, hi] = palettes[idx];
  const variantMap: Record<string, number> = {
    'demo::t1': 0,
    'demo::t2': 2,
    'demo::t3': 1,
    'demo::t4': 0,
    'demo::t5': 2,
    'demo::t6': 1,
    'demo::t7': 0,
    'demo::t8': 1,
  };
  const variant = variantMap[key] ?? (hash >>> 8) % 3;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { data_url: '', dominant_color: mid };
  }

  const grad = ctx.createLinearGradient(0, 0, size * 0.8, size);
  grad.addColorStop(0, `rgb(${bg[0]}, ${bg[1]}, ${bg[2]})`);
  grad.addColorStop(1, `rgb(${mid[0]}, ${mid[1]}, ${mid[2]})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  if (variant === 0) {
    ctx.strokeStyle = `rgba(${mid[0]}, ${mid[1]}, ${mid[2]}, 0.55)`;
    ctx.lineWidth = 1.5;
    for (let r = size * 0.18; r <= size * 0.46; r += size * 0.06) {
      ctx.beginPath();
      ctx.arc(size * 0.5, size * 0.5, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = `rgba(${hi[0]}, ${hi[1]}, ${hi[2]}, 0.94)`;
    ctx.beginPath();
    ctx.arc(size * 0.62, size * 0.38, size * 0.27, 0, Math.PI * 2);
    ctx.fill();
  } else if (variant === 1) {
    ctx.fillStyle = `rgba(${mid[0]}, ${mid[1]}, ${mid[2]}, 0.72)`;
    ctx.beginPath();
    ctx.moveTo(0, size * 0.58);
    for (let x = 0; x <= size; x += 6) {
      const wave = Math.sin((x / size) * 9 + 1.5) * size * 0.06 + size * 0.58;
      ctx.lineTo(x, wave);
    }
    ctx.lineTo(size, size);
    ctx.lineTo(0, size);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = `rgba(${hi[0]}, ${hi[1]}, ${hi[2]}, 0.92)`;
    ctx.beginPath();
    ctx.arc(size * 0.34, size * 0.34, size * 0.18, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const drawDisc = (r: number, color: [number, number, number], alpha: number) => {
      ctx.fillStyle = `rgba(${color[0]}, ${color[1]}, ${color[2]}, ${alpha})`;
      ctx.beginPath();
      ctx.arc(size * 0.5, size * 0.52, size * r, 0, Math.PI * 2);
      ctx.fill();
    };
    drawDisc(0.4, mid, 0.8);
    drawDisc(0.24, hi, 0.85);
    drawDisc(0.1, bg, 0.9);
  }

  const dom: [number, number, number] = [
    Math.round(bg[0] * 0.3 + mid[0] * 0.55 + hi[0] * 0.15),
    Math.round(bg[1] * 0.3 + mid[1] * 0.55 + hi[1] * 0.15),
    Math.round(bg[2] * 0.3 + mid[2] * 0.55 + hi[2] * 0.15),
  ];

  return {
    data_url: canvas.toDataURL('image/png'),
    dominant_color: dom,
  };
}

/// Artista con el que se agrupa el álbum de una canción.
export const albumArtist = (t: Track): string => t.album_artist ?? t.artist;

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export const inAlbum = (t: Track, album: string, artist: string): boolean =>
  same(t.album, album) && same(albumArtist(t), artist);

/// Para buscar sin que importen mayúsculas ni tildes.
export const fold = (s: string): string =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/// Orden alfabético en español que además cuenta bien: «Parte 2» va antes que «Parte 10».
export const byName = new Intl.Collator('es', { numeric: true, sensitivity: 'base' }).compare;

/// Comparador para `memo`: el reloj repinta la app 7 veces por segundo y crea funciones nuevas cada
/// vez, pero esas funciones solo usan datos que también llegan como propiedad.
export function sameData<P extends object>(prev: P, next: P): boolean {
  return (Object.keys(next) as Array<keyof P>).every(
    (k) => typeof next[k] === 'function' || Object.is(prev[k], next[k])
  );
}

/// Agrupa pistas en álbumes locales ordenados alfabéticamente (usado en modo preview web).
export function groupAlbumsFromTracks(tracks: Track[]) {
  const map = new Map<
    string,
    {
      name: string;
      artist: string;
      year: number | null;
      cover_key: string;
      track_ids: number[];
      total_duration: number;
    }
  >();

  for (const t of tracks) {
    const k = `${t.album.toLowerCase()}:::${albumArtist(t).toLowerCase()}`;
    let group = map.get(k);
    if (!group) {
      group = {
        name: t.album,
        artist: albumArtist(t),
        year: t.year,
        cover_key: t.cover_key,
        track_ids: [],
        total_duration: 0,
      };
      map.set(k, group);
    }
    group.track_ids.push(t.id);
    group.total_duration += t.duration_secs;
    if (group.year === null && t.year !== null) {
      group.year = t.year;
    }
  }

  return Array.from(map.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([, v]) => v);
}
