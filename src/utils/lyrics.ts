// Parser de letras sincronizadas (.lrc / texto plano) y formateador de especificaciones audiófilas.

import type { Track } from '../types/surco';

export interface LyricLine {
  timeSecs: number | null;
  text: string;
}

export interface ParsedLyrics {
  synced: boolean;
  lines: LyricLine[];
}

const LRC_TAG_RE = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

/// Parsea letras con marcas temporales LRC `[mm:ss.xx]` o texto plano línea por línea.
export function parseLyrics(raw: string | null | undefined): ParsedLyrics {
  if (!raw || !raw.trim()) {
    return { synced: false, lines: [] };
  }

  const timed: LyricLine[] = [];
  const plain: LyricLine[] = [];

  for (const rawLine of raw.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // Ignorar cabeceras de metadatos LRC como [ar:...], [ti:...], [al:...], [by:...]
    if (/^\[[a-zA-Z]+:.*\]$/.test(trimmed)) continue;

    const matches = Array.from(trimmed.matchAll(LRC_TAG_RE));
    if (matches.length > 0) {
      const cleanText = trimmed.replace(LRC_TAG_RE, '').trim();
      if (!cleanText) continue;
      for (const m of matches) {
        const mins = parseInt(m[1], 10);
        const secs = parseInt(m[2], 10);
        const fracRaw = m[3] ?? '0';
        const frac = parseInt(fracRaw.padEnd(3, '0').slice(0, 3), 10) / 1000;
        timed.push({ timeSecs: mins * 60 + secs + frac, text: cleanText });
      }
    } else {
      plain.push({ timeSecs: null, text: trimmed });
    }
  }

  if (timed.length > 0) {
    timed.sort((a, b) => (a.timeSecs ?? 0) - (b.timeSecs ?? 0));
    return { synced: true, lines: timed };
  }
  return { synced: false, lines: plain };
}

/// Encuentra el índice de la línea activa según el segundo actual de reproducción.
export function findActiveLyricIndex(lines: LyricLine[], positionSecs: number): number {
  let active = -1;
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].timeSecs;
    if (t !== null && t <= positionSecs + 0.25) {
      active = i;
    } else if (t !== null && t > positionSecs + 0.25) {
      break;
    }
  }
  return active;
}

/// Construye la línea técnica audiófila (ej. "FLAC | 96.0 kHz | 24-bit | 2840 kbps") y la insignia HQ / Hi-Res.
export function formatAudioSpecs(track: Track | null): {
  summary: string;
  badge: 'Hi-Res' | 'HQ' | null;
} {
  if (!track) {
    return { summary: '', badge: null };
  }

  const parts: string[] = [track.format || 'AUDIO'];
  if (track.sample_rate_hz) {
    const khz = (track.sample_rate_hz / 1000).toFixed(1).replace(/\.0$/, '.0');
    parts.push(`${khz} kHz`);
  }
  if (track.bit_depth) {
    parts.push(`${track.bit_depth}-bit`);
  }
  if (track.bitrate_kbps) {
    parts.push(`${track.bitrate_kbps} kbps`);
  }

  let badge: 'Hi-Res' | 'HQ' | null = null;
  if ((track.bit_depth ?? 0) >= 24 || (track.sample_rate_hz ?? 0) > 48000) {
    badge = 'Hi-Res';
  } else if (
    track.format === 'FLAC' ||
    track.format === 'WAV' ||
    (track.bitrate_kbps ?? 0) >= 256
  ) {
    badge = 'HQ';
  }

  return {
    summary: parts.join(' | '),
    badge,
  };
}
