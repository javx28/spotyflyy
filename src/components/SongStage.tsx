// Cómo se ve la canción: portada, disco, letra y los estilos tipo Instagram, con su selector.
// Lo usan el panel derecho, la vista inmersiva y el modo compacto.

import { FileText, Film, ImagePlus, Loader2, Music } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode, Ref } from 'react';
import type { CoverPayload, StageViewMode, Track, VinylConfig } from '../types/surco';
import { inkFor, lightenRgb, rgbToHex } from '../utils/format';
import { findActiveLyricIndex, parseLyrics, splitWords, sungProgress } from '../utils/lyrics';
import type { LyricLine } from '../utils/lyrics';
import { Equalizer } from './Equalizer';
import { VinylTurntable, type VinylTurntableHandle } from './VinylTurntable';

export type SongTone = 'glass' | 'white' | 'cover' | 'accent';

type Rgb = [number, number, number];

const STYLES: Array<{ id: StageViewMode; label: string; tones?: SongTone[] }> = [
  { id: 'Cover', label: 'Portada' },
  { id: 'Vinyl', label: 'Disco' },
  { id: 'Lyrics', label: 'Letra' },
  { id: 'Card', label: 'Tarjeta', tones: ['glass', 'white', 'cover', 'accent'] },
  { id: 'Sticker', label: 'Etiqueta', tones: ['glass', 'white', 'cover', 'accent'] },
  { id: 'Karaoke', label: 'Karaoke', tones: ['white', 'cover', 'accent'] },
  { id: 'Word', label: 'Palabra', tones: ['white', 'cover', 'accent'] },
  { id: 'Typewriter', label: 'Máquina', tones: ['white', 'cover', 'accent'] },
  { id: 'Blocks', label: 'Cinta', tones: ['white', 'cover', 'accent'] },
  { id: 'Video', label: 'Video' },
];

const TONE_LABELS: Record<SongTone, string> = {
  glass: 'Cristal',
  white: 'Blanco',
  cover: 'Color de la portada',
  accent: 'Color de la app',
};

export const LYRIC_MODES: StageViewMode[] = ['Lyrics', 'Karaoke', 'Word', 'Typewriter', 'Blocks'];

const styleFor = (mode: StageViewMode, hasVideo: boolean) =>
  STYLES.find((s) => s.id === mode && (s.id !== 'Video' || hasVideo)) ?? STYLES[0];

const toneFor = (style: (typeof STYLES)[number], tone: SongTone): SongTone =>
  style.tones?.includes(tone) ? tone : 'white';

const toneColor = (tone: SongTone, cover: CoverPayload | undefined, accent: Rgb): Rgb =>
  tone === 'cover'
    ? lightenRgb(dominantOf(cover))
    : tone === 'accent'
      ? lightenRgb(accent)
      : [255, 255, 255];

const dominantOf = (cover?: CoverPayload): Rgb => cover?.dominant_color ?? [64, 118, 152];

interface SongStageProps {
  mode: StageViewMode;
  tone: SongTone;
  track: Track | null;
  cover?: CoverPayload;
  videoUrl: string | null;
  vinyl: VinylConfig;
  accentColor: Rgb;
  isPlaying: boolean;
  positionSecs: number;
  durationSecs: number;
  turntableRef?: Ref<VinylTurntableHandle>;
  onTogglePlayPause: () => void;
  onSeek: (secs: number) => void;
  onPickTrackCover: (trackId: number) => void;
  onEditLyrics: (trackId: number) => void;
}

export function SongStage({
  mode: wantedMode,
  tone: wantedTone,
  track,
  cover,
  videoUrl,
  vinyl,
  accentColor,
  isPlaying,
  positionSecs,
  durationSecs,
  turntableRef,
  onTogglePlayPause,
  onSeek,
  onPickTrackCover,
  onEditLyrics,
}: SongStageProps) {
  const style = styleFor(wantedMode, videoUrl !== null);
  const mode = style.id;
  const tone = toneFor(style, wantedTone);
  const paint = toneColor(tone, cover, accentColor);
  const ratio = durationSecs > 0 ? Math.min(1, positionSecs / durationSecs) : 0;

  const lyrics = useMemo(() => parseLyrics(track?.lyrics), [track?.lyrics]);
  const active = lyrics.synced ? findActiveLyricIndex(lyrics.lines, positionSecs) : -1;
  const lyricProps = {
    lines: lyrics.lines,
    active,
    progress: sungProgress(lyrics.lines, active, positionSecs),
    color: rgbToHex(paint),
    fallback: track?.title ?? '',
  };

  const boxStyle: CSSProperties =
    tone === 'glass'
      ? { color: '#ffffff' }
      : { backgroundColor: rgbToHex(paint), color: inkFor(paint) };
  const boxClass = tone === 'glass' ? 'song-glass' : 'shadow-[0_18px_44px_rgba(0,0,0,0.42)]';

  let content: ReactNode;
  if (mode === 'Vinyl') {
    content = (
      <VinylTurntable
        maxSize={520}
        turntableRef={turntableRef}
        config={vinyl}
        coverUrl={cover?.data_url}
        dominantColor={dominantOf(cover)}
        accentColor={accentColor}
        trackTitle={track?.title ?? 'Sin pista'}
        trackArtist={track?.artist ?? 'Tu biblioteca'}
        isPlaying={isPlaying}
        progress={ratio}
        onTogglePlayPause={onTogglePlayPause}
      />
    );
  } else if (mode === 'Cover') {
    content = (
      <div className="group relative h-full w-full overflow-hidden rounded-[5cqw] shadow-[0_18px_44px_rgba(0,0,0,0.45)]">
        <PlayArea isPlaying={isPlaying} onClick={onTogglePlayPause}>
          <CoverImage cover={cover} />
        </PlayArea>
        {track && (
          <button
            type="button"
            onClick={() => onPickTrackCover(track.id)}
            className="surco-transition absolute right-3 bottom-3 flex cursor-pointer items-center gap-1.5 rounded-full bg-black/75 px-3 py-1.5 text-[11.5px] font-semibold text-white opacity-0 group-hover:opacity-100 hover:bg-black focus-visible:opacity-100"
          >
            <ImagePlus className="h-3.5 w-3.5" />
            <span>Cambiar portada</span>
          </button>
        )}
      </div>
    );
  } else if (mode === 'Video' && videoUrl) {
    content = (
      <PlayArea isPlaying={isPlaying} onClick={onTogglePlayPause}>
        <SyncedVideo url={videoUrl} isPlaying={isPlaying} positionSecs={positionSecs} />
      </PlayArea>
    );
  } else if (mode === 'Card') {
    content = (
      <PlayArea isPlaying={isPlaying} onClick={onTogglePlayPause}>
        <div className={`song-in w-[70cqw] rounded-[6cqw] p-[4cqw] text-left ${boxClass}`} style={boxStyle}>
          <div className="aspect-square w-full overflow-hidden rounded-[3.5cqw]">
            <CoverImage cover={cover} />
          </div>
          <p className="mt-[3cqw] truncate text-[max(13px,5.4cqw)] leading-tight font-bold">
            {track?.title ?? 'Sin pista'}
          </p>
          <p className="truncate text-[max(11px,4.2cqw)] leading-snug font-medium opacity-80">
            {track?.artist ?? 'Tu biblioteca'}
          </p>
          <div className="relative mt-[3cqw] mb-[1cqw] h-[max(3px,1cqw)] overflow-hidden rounded-full">
            <span className="absolute inset-0 bg-current opacity-25" />
            <span
              className="absolute inset-0 origin-left rounded-full bg-current"
              style={{ transform: `scaleX(${ratio})` }}
            />
          </div>
        </div>
      </PlayArea>
    );
  } else if (mode === 'Sticker') {
    content = (
      <PlayArea isPlaying={isPlaying} onClick={onTogglePlayPause}>
        <div
          className={`song-in flex max-w-[94cqw] items-center gap-[3.5cqw] rounded-[5cqw] p-[3cqw] pr-[5cqw] text-left ${boxClass}`}
          style={boxStyle}
        >
          <div className="h-[17cqw] w-[17cqw] shrink-0 overflow-hidden rounded-[3cqw]">
            <CoverImage cover={cover} />
          </div>
          <div className="min-w-0">
            <p className="truncate text-[max(13px,5.2cqw)] leading-tight font-bold">
              {track?.title ?? 'Sin pista'}
            </p>
            <p className="truncate text-[max(11px,4.3cqw)] leading-snug font-medium opacity-80">
              {track?.artist ?? 'Tu biblioteca'}
            </p>
          </div>
          <Equalizer isPlaying={isPlaying} className="h-[6cqw] shrink-0 gap-[1cqw]" barClass="w-[1.2cqw] rounded-full bg-current" />
        </div>
      </PlayArea>
    );
  } else if (lyrics.lines.length === 0 || (mode !== 'Lyrics' && !lyrics.synced)) {
    content = (
      <div className="flex max-w-[260px] flex-col items-center text-center">
        <FileText className="mb-2.5 h-8 w-8 text-white/60" strokeWidth={1.6} />
        <p className="text-[14px] font-bold text-white">
          {lyrics.lines.length === 0 ? 'Esta canción no tiene letra' : 'La letra no tiene tiempos'}
        </p>
        <p className="mt-1 text-[12px] text-white/75">
          {lyrics.lines.length === 0
            ? 'Búscala en internet, pégala o carga un archivo.'
            : 'Este estilo necesita una letra sincronizada.'}
        </p>
        {track && (
          <button
            type="button"
            onClick={() => onEditLyrics(track.id)}
            className="surco-play-scale mt-3 cursor-pointer rounded-full bg-white px-4 py-1.5 text-[12.5px] font-bold text-black"
          >
            Añadir letra
          </button>
        )}
      </div>
    );
  } else if (mode === 'Lyrics') {
    content = <LyricsList key={track?.id} lines={lyrics.lines} active={active} onSeek={onSeek} />;
  } else {
    content = (
      <PlayArea isPlaying={isPlaying} onClick={onTogglePlayPause}>
        {mode === 'Karaoke' && <Karaoke key={track?.id} {...lyricProps} />}
        {mode === 'Word' && <BigWord {...lyricProps} />}
        {mode === 'Typewriter' && <Typewriter {...lyricProps} isPlaying={isPlaying} />}
        {mode === 'Blocks' && <Blocks {...lyricProps} ink={inkFor(paint)} />}
      </PlayArea>
    );
  }

  return (
    <div
      key={mode}
      className="song-in flex aspect-square w-full items-center justify-center [container-type:inline-size]"
    >
      {content}
    </div>
  );
}

export interface LyricsLanguage {
  spanish: boolean;
  translating: boolean;
  onChange: (spanish: boolean) => void;
}

/// Letra original o en español.
export function LyricsLanguageSwitch({ spanish, translating, onChange }: LyricsLanguage) {
  return (
    <div role="group" aria-label="Idioma de la letra" className="flex shrink-0 rounded-full bg-white/8 p-0.5">
      {[false, true].map((es) => (
        <button
          key={String(es)}
          type="button"
          aria-pressed={es === spanish}
          onClick={() => onChange(es)}
          className={`surco-transition flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-medium ${
            es === spanish ? 'bg-white/16 text-white' : 'text-white/70 hover:text-white'
          }`}
        >
          {es && translating && <Loader2 className="h-3 w-3 animate-spin" />}
          {!es ? 'Original' : translating ? 'Traduciendo…' : 'Español'}
        </button>
      ))}
    </div>
  );
}

/// Tira para elegir cómo se ve la canción y, si el estilo lo admite, su color.
export function SongStylePicker({
  mode,
  onModeChange,
  tone,
  onToneChange,
  cover,
  accentColor,
  hasVideo,
  language,
}: {
  mode: StageViewMode;
  onModeChange: (mode: StageViewMode) => void;
  tone: SongTone;
  onToneChange: (tone: SongTone) => void;
  cover?: CoverPayload;
  accentColor: Rgb;
  hasVideo: boolean;
  language: LyricsLanguage | null;
}) {
  const styles = STYLES.filter((s) => s.id !== 'Video' || hasVideo);
  const style = styleFor(mode, hasVideo);
  const active = toneFor(style, tone);
  return (
    <div className="flex w-full flex-col items-center gap-2">
      <StyleStrip styles={styles} mode={style.id} coverUrl={cover?.data_url} onPick={onModeChange} />
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 empty:hidden">
        {style.tones && (
          <div className="flex items-center gap-1" role="group" aria-label="Color">
            {style.tones.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={t === active}
                aria-label={TONE_LABELS[t]}
                title={TONE_LABELS[t]}
                onClick={() => onToneChange(t)}
                className="group flex h-7 w-7 cursor-pointer items-center justify-center rounded-full"
              >
                <span
                  className={`surco-transition h-3.5 w-3.5 rounded-full ring-offset-2 ring-offset-black/40 group-hover:scale-115 ${
                    t === active ? 'ring-[1.5px] ring-white' : 'ring-1 ring-white/30'
                  }`}
                  style={{
                    background:
                      t === 'glass'
                        ? 'linear-gradient(135deg, rgba(255,255,255,0.6), rgba(255,255,255,0.08))'
                        : rgbToHex(toneColor(t, cover, accentColor)),
                  }}
                />
              </button>
            ))}
          </div>
        )}
        {language && <LyricsLanguageSwitch {...language} />}
      </div>
    </div>
  );
}

/// Letra completa al lado de la portada, como en Apple Music. Nada si no hay o si el estilo ya la muestra.
export function SongLyrics({
  mode,
  track,
  positionSecs,
  onSeek,
}: {
  mode: StageViewMode;
  track: Track | null;
  positionSecs: number;
  onSeek: (secs: number) => void;
}) {
  const { synced, lines } = useMemo(() => parseLyrics(track?.lyrics), [track?.lyrics]);
  if (LYRIC_MODES.includes(mode) || lines.length === 0) return null;
  return (
    <div className="song-in h-[min(66vh,640px)] w-[min(46vw,600px)] [container-type:inline-size] max-[860px]:hidden">
      <LyricsList
        key={track?.id}
        lines={lines}
        active={synced ? findActiveLyricIndex(lines, positionSecs) : -1}
        onSeek={onSeek}
      />
    </div>
  );
}

function PlayArea({
  isPlaying,
  onClick,
  children,
}: {
  isPlaying: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
      className="flex h-full w-full cursor-pointer items-center justify-center rounded-[5cqw]"
    >
      {children}
    </button>
  );
}

function CoverImage({ cover }: { cover?: CoverPayload }) {
  return cover?.data_url ? (
    <img key={cover.data_url} src={cover.data_url} alt="" className="song-in h-full w-full object-cover" />
  ) : (
    <span className="flex h-full w-full items-center justify-center bg-[#1f232b] text-white/60">
      <Music className="h-[28%] w-[28%]" />
    </span>
  );
}

function SyncedVideo({
  url,
  isPlaying,
  positionSecs,
}: {
  url: string;
  isPlaying: boolean;
  positionSecs: number;
}) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (isPlaying) ref.current?.play().catch(() => {});
    else ref.current?.pause();
  }, [isPlaying, url]);

  useEffect(() => {
    const v = ref.current;
    if (!v || !Number.isFinite(v.duration) || v.duration <= 0) return;
    const expected = positionSecs % v.duration;
    if (Math.abs(v.currentTime - expected) > 1.2) v.currentTime = expected;
  }, [positionSecs]);

  return <video ref={ref} src={url} muted loop playsInline className="h-full w-full rounded-[5cqw] object-cover" />;
}

// --- Letra -------------------------------------------------------------------

interface LyricStyleProps {
  lines: LyricLine[];
  active: number;
  /// Parte ya cantada de la línea activa, de 0 a 1.
  progress: number;
  color: string;
  /// Se muestra antes de la primera línea.
  fallback: string;
}

/// Reparte la línea en palabras e indica cuántas se han cantado ya.
function wordsAt(text: string, progress: number) {
  const words = splitWords(text);
  const total = words.reduce((n, w) => n + w.length, 0);
  let before = 0;
  const sung = words.filter((w) => {
    const started = before / total <= progress;
    before += w.length;
    return started;
  }).length;
  return { words, sung };
}

function LyricsList({
  lines,
  active,
  onSeek,
}: {
  lines: LyricLine[];
  active: number;
  onSeek: (secs: number) => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);

  // Se mueve solo esta lista: scrollIntoView arrastraría también el panel que la contiene.
  useEffect(() => {
    const box = boxRef.current;
    const line = box?.children[active] as HTMLElement | undefined;
    if (!box || !line) return;
    box.scrollTo({
      top: line.offsetTop - (box.clientHeight - line.clientHeight) / 2,
      behavior: 'smooth',
    });
  }, [active]);

  return (
    <div
      ref={boxRef}
      className="surco-scroll song-fade relative h-full w-full overflow-y-auto py-[30cqw]"
    >
      {lines.map((line, i) => (
        <button
          key={i}
          type="button"
          disabled={line.timeSecs === null}
          onClick={() => line.timeSecs !== null && onSeek(line.timeSecs)}
          className={`block w-full rounded-lg px-3 py-1.5 text-left text-[max(15px,5.4cqw)] leading-snug font-bold transition-[color,background-color] duration-300 enabled:cursor-pointer enabled:hover:bg-white/10 ${
            active < 0 || i === active ? 'text-white' : 'text-white/60'
          }`}
        >
          {line.text}
        </button>
      ))}
    </div>
  );
}

function Karaoke({ lines, active, progress, color }: LyricStyleProps) {
  const columnRef = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(0);

  useLayoutEffect(() => {
    const line = columnRef.current?.children[Math.max(0, active)] as HTMLElement | undefined;
    if (line) setOffset(line.offsetTop + line.clientHeight / 2);
  }, [active]);

  return (
    <div className="song-fade relative h-full w-full overflow-hidden text-left" style={{ color }}>
      <div
        ref={columnRef}
        className="absolute inset-x-0 top-1/2 px-[4cqw] transition-transform duration-700 ease-(--ease-out)"
        style={{ transform: `translateY(${-offset}px)` }}
      >
        {lines.map((line, i) => {
          const { words, sung } = wordsAt(line.text, i === active ? progress : 0);
          return (
            <p key={i} className="py-[2.4cqw] text-[max(19px,8.6cqw)] leading-[1.14] font-extrabold tracking-tight">
              {i === active
                ? words.map((w, n) => (
                    <span
                      key={n}
                      className="transition-opacity duration-300"
                      style={{ opacity: n < sung ? 1 : 0.4 }}
                    >
                      {w}
                    </span>
                  ))
                : <span className="opacity-40">{line.text}</span>}
            </p>
          );
        })}
      </div>
    </div>
  );
}

function BigWord({ lines, active, progress, color, fallback }: LyricStyleProps) {
  const { words, sung } = wordsAt(lines[active]?.text ?? fallback, active < 0 ? 1 : progress);
  const word = active < 0 ? fallback : words[Math.max(0, sung - 1)].trim();
  // Los caracteres japoneses o chinos ocupan casi el doble que los latinos.
  const width = Array.from(word).reduce((n, ch) => n + (ch > '\u2e80' ? 1.7 : 1), 0);
  return (
    <span
      key={`${active}-${sung}`}
      className="song-word font-display px-[3cqw] text-center leading-none font-black tracking-tight break-words"
      style={{ color, fontSize: `${Math.max(9, Math.min(26, 150 / width))}cqw` }}
    >
      {word}
    </span>
  );
}

function Typewriter({
  lines,
  active,
  progress,
  color,
  fallback,
  isPlaying,
}: LyricStyleProps & { isPlaying: boolean }) {
  const chars = Array.from(lines[active]?.text ?? fallback);
  const typed = active < 0 ? chars.length : Math.ceil(chars.length * Math.min(1, progress * 1.15));
  return (
    <p
      className="w-full px-[6cqw] text-left font-mono text-[max(16px,7cqw)] leading-[1.35] font-medium break-words"
      style={{ color }}
    >
      {chars.slice(0, typed).join('')}
      <span className={`-mr-[1ch] inline-block w-[1ch] ${isPlaying ? 'song-caret' : ''}`} aria-hidden>
        ▍
      </span>
      {/* El resto ocupa su sitio para que el texto no salte al escribirse */}
      <span className="opacity-0">{chars.slice(typed).join('')}</span>
    </p>
  );
}

function Blocks({ lines, active, color, ink, fallback }: LyricStyleProps & { ink: string }) {
  return (
    <p
      key={active}
      className="song-word px-[6cqw] text-center text-[max(17px,7.6cqw)] leading-[1.62] font-extrabold"
    >
      <span
        className="box-decoration-clone rounded-[2cqw] px-[3cqw] py-[1.2cqw]"
        style={{ backgroundColor: color, color: ink }}
      >
        {lines[active]?.text ?? fallback}
      </span>
    </p>
  );
}

// --- Selector ----------------------------------------------------------------

function StyleStrip({
  styles,
  mode,
  coverUrl,
  onPick,
}: {
  styles: typeof STYLES;
  mode: StageViewMode;
  coverUrl?: string;
  onPick: (mode: StageViewMode) => void;
}) {
  const stripRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const strip = stripRef.current;
    const chosen = strip?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!strip || !chosen) return;
    strip.scrollTo({
      left: chosen.offsetLeft - (strip.clientWidth - chosen.clientWidth) / 2,
      behavior: 'smooth',
    });
  }, [mode]);

  return (
    <div
      ref={stripRef}
      role="group"
      aria-label="Cómo se ve la canción"
      onWheel={(e) => {
        // La rueda del ratón mueve la tira en horizontal.
        e.stopPropagation(); // en la vista grande la rueda también cambia de canción
        if (e.deltaY) e.currentTarget.scrollLeft += e.deltaY;
      }}
      className="song-strip relative flex w-full gap-1.5 overflow-x-auto px-1 py-1"
    >
      {styles.map((s) => (
        <button
          key={s.id}
          type="button"
          aria-pressed={s.id === mode}
          onClick={() => onPick(s.id)}
          className="group flex w-[54px] shrink-0 cursor-pointer flex-col items-center gap-1.5 rounded-xl first:ml-auto last:mr-auto"
        >
          <span
            aria-hidden
            className={`surco-transition relative flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl text-white group-hover:bg-white/16 group-active:scale-95 ${
              s.id === mode ? 'bg-white/14 ring-[1.5px] ring-white' : 'bg-white/8'
            }`}
          >
            <span className="flex">{thumbFor(s.id, coverUrl)}</span>
          </span>
          <span
            className={`text-[11px] leading-none font-medium ${
              s.id === mode ? 'text-white' : 'text-white/70 group-hover:text-white'
            }`}
          >
            {s.label}
          </span>
        </button>
      ))}
    </div>
  );
}

/// Dibujo en miniatura de cada estilo.
function thumbFor(id: StageViewMode, coverUrl?: string): ReactNode {
  const art = { backgroundImage: coverUrl ? `url(${coverUrl})` : undefined };
  switch (id) {
    case 'Cover':
      return <span className="h-7 w-7 rounded-md bg-white/70 bg-cover" style={art} />;
    case 'Vinyl':
      return (
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0c0c0e] ring-1 ring-white/25">
          <span className="h-3 w-3 rounded-full bg-white/70 bg-cover" style={art} />
        </span>
      );
    case 'Lyrics':
      return (
        <span className="flex flex-col gap-1">
          <span className="h-[3px] w-5 rounded-full bg-white/50" />
          <span className="h-[3px] w-7 rounded-full bg-white" />
          <span className="h-[3px] w-4 rounded-full bg-white/50" />
        </span>
      );
    case 'Card':
      return (
        <span className="flex flex-col gap-0.5 rounded-[5px] bg-white p-[3px]">
          <span className="h-5 w-5 rounded-[3px] bg-[#8b8f98] bg-cover" style={art} />
          <span className="h-[2px] w-3.5 rounded-full bg-black/70" />
        </span>
      );
    case 'Sticker':
      return (
        <span className="flex items-center gap-1 rounded-[5px] bg-white p-[3px] pr-1.5">
          <span className="h-3 w-3 rounded-[2px] bg-[#8b8f98] bg-cover" style={art} />
          <span className="h-[2px] w-3 rounded-full bg-black/70" />
        </span>
      );
    case 'Karaoke':
      return (
        <span className="text-[17px] leading-none font-extrabold">
          A<span className="opacity-45">a</span>
        </span>
      );
    case 'Word':
      return <span className="font-display text-[30px] leading-none font-black">A</span>;
    case 'Typewriter':
      return <span className="font-mono text-[16px] leading-none">A▍</span>;
    case 'Blocks':
      return (
        <span className="rounded-[4px] bg-white px-1.5 py-0.5 text-[13px] leading-none font-extrabold text-black">
          Aa
        </span>
      );
    case 'Video':
      return <Film className="h-5 w-5" strokeWidth={1.9} />;
  }
}
