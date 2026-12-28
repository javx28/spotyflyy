// Tocadiscos: el disco gira debajo de una luz quieta, con brazo o asomando de la funda.
// El dibujo está en `utils/vinylArt.ts`. Aquí solo se mueven capas ya pintadas, sin redibujar en cada cuadro.

import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { CSSProperties, Ref } from 'react';
import type { VinylConfig } from '../types/surco';
import { rgbToHex } from '../utils/format';
import { loadCover, paintDisc, paintLight } from '../utils/vinylArt';

export interface VinylTurntableHandle {
  captureDiscPng: () => string | null;
}

interface VinylTurntableProps {
  maxSize?: number;
  config: VinylConfig;
  coverUrl?: string;
  dominantColor: [number, number, number];
  accentColor: [number, number, number];
  trackTitle: string;
  trackArtist: string;
  isPlaying: boolean;
  progress: number;
  onTogglePlayPause: () => void;
  turntableRef?: Ref<VinylTurntableHandle>;
}

/// Milisegundos que tarda el disco en dar una vuelta.
const TURN_MS = 3400;

// Medidas en tantos por ciento del recuadro.
const PIVOT = { x: 91.5, y: 10 };
const SLEEVE = 62;
const SLIDE = 'transform 900ms var(--ease-out)';

/// Giro del brazo para que la aguja caiga justo a esa distancia del centro del disco.
function armAngle(disc: { x: number; y: number }, arm: number, radius: number) {
  const dx = disc.x - PIVOT.x;
  const dy = disc.y - PIVOT.y;
  const reach = Math.hypot(dx, dy);
  const open = Math.acos((reach ** 2 + arm ** 2 - radius ** 2) / (2 * reach * arm));
  // Redondeado: cambia una vez por segundo, no siete.
  return Math.round(((Math.atan2(dy, dx) - open) * 1800) / Math.PI) / 10;
}

export function VinylTurntable({
  maxSize = 248,
  config,
  coverUrl,
  dominantColor,
  accentColor,
  trackTitle,
  trackArtist,
  isPlaying,
  progress,
  onTogglePlayPause,
  turntableRef,
}: VinylTurntableProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const discRef = useRef<HTMLCanvasElement>(null);
  const lightRef = useRef<HTMLCanvasElement>(null);
  const spinRef = useRef<Animation | null>(null);
  const coverRef = useRef<HTMLImageElement | null>(null);
  const [boxSize, setBoxSize] = useState(Math.min(maxSize, 224));

  useImperativeHandle(turntableRef, () => ({
    captureDiscPng: () => {
      const canvas = document.createElement('canvas');
      paintDisc(canvas, 1080, config, coverRef.current, trackTitle, trackArtist);
      return canvas.toDataURL('image/png');
    },
  }));

  // Medimos el contenedor real para que el vinilo jamás se recorte en pantallas de 1280×800.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const w = el.clientWidth;
      if (w > 0) {
        setBoxSize(Math.max(140, Math.min(maxSize, Math.floor(w))));
      }
    };
    updateSize();

    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [maxSize]);

  const withSleeve = config.show_sleeve;
  const withArm = config.show_tonearm && !withSleeve;
  const disc = withArm ? { x: 46, y: 53 } : { x: 50, y: 50 };
  const radius = withSleeve
    ? Math.min(30, 28 * config.scale)
    : Math.min(withArm ? 45 : 47, (withArm ? 43 : 45) * config.scale);

  // Un punto del lienzo por punto de pantalla, de 64 en 64 para no repintar al estirar la ventana.
  const px = Math.ceil(((boxSize * radius) / 50) * (window.devicePixelRatio || 1) / 64) * 64;
  const tint = rgbToHex(dominantColor);

  useEffect(() => {
    let current = true;
    loadCover(coverUrl).then((cover) => {
      if (!current || !discRef.current) return;
      coverRef.current = cover;
      paintDisc(discRef.current, px, config, cover, trackTitle, trackArtist);
    });
    return () => {
      current = false;
    };
  }, [coverUrl, px, config, trackTitle, trackArtist]);

  // `dominantColor` puede llegar como una lista nueva en cada repintado: cuenta su valor, `tint`.
  useEffect(() => paintLight(lightRef.current!, px, config, dominantColor), [px, config, tint]);

  useEffect(() => {
    const spin = discRef.current!.animate(
      [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }],
      { duration: TURN_MS, iterations: Infinity }
    );
    spin.pause();
    spin.playbackRate = 0;
    spinRef.current = spin;
    return () => spin.cancel();
  }, []);

  // Coge velocidad y frena poco a poco, como un plato con peso.
  useEffect(() => {
    const spin = spinRef.current!;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const target = isPlaying ? 1 : 0;
    if (isPlaying) spin.play();
    let raf = 0;
    const ramp = () => {
      const left = target - spin.playbackRate;
      if (Math.abs(left) > 0.01) {
        spin.playbackRate += left * 0.06;
        raf = requestAnimationFrame(ramp);
      } else {
        spin.playbackRate = target;
        if (!isPlaying) spin.pause();
      }
    };
    ramp();
    return () => cancelAnimationFrame(raf);
  }, [isPlaying]);

  const box = (percent: number) => (boxSize * percent) / 100;
  const layer: CSSProperties = { position: 'absolute', inset: 0, width: '100%', height: '100%' };
  const action = isPlaying ? 'Pausar' : 'Reproducir';

  return (
    <div ref={containerRef} className="flex w-full justify-center">
      <button
        type="button"
        onClick={onTogglePlayPause}
        title={action}
        aria-label={action}
        style={{ width: boxSize, height: boxSize }}
        className="relative shrink-0 cursor-pointer rounded-[5%]"
      >
        <span
          className="absolute rounded-full"
          style={{
            left: box(disc.x - radius),
            top: box(disc.y - radius),
            width: box(radius * 2),
            height: box(radius * 2),
            boxShadow: `0 ${box(3)}px ${box(7)}px rgb(0 0 0 / 0.5)`,
            transform: withSleeve ? `translateX(${box(isPlaying ? 18 : 7)}px)` : undefined,
            transition: SLIDE,
          }}
        >
          <canvas ref={discRef} style={layer} />
          <canvas ref={lightRef} style={layer} />
        </span>

        {withSleeve && (
          <span
            className="absolute bg-cover"
            style={{
              left: box(50 - SLEEVE / 2),
              top: box(50 - SLEEVE / 2),
              width: box(SLEEVE),
              height: box(SLEEVE),
              borderRadius: box(2.4),
              backgroundColor: tint,
              backgroundImage: coverUrl ? `url("${coverUrl}")` : undefined,
              boxShadow: `0 ${box(3)}px ${box(8)}px rgb(0 0 0 / 0.5), inset 0 0 0 1px rgb(255 255 255 / 0.1)`,
              transform: `translateX(${box(isPlaying ? -16 : -6)}px)`,
              transition: SLIDE,
            }}
          />
        )}

        {withArm && (
          <Tonearm
            disc={disc}
            radius={
              isPlaying
                ? radius * (0.955 - Math.min(1, Math.max(0, progress)) * (0.88 - config.label_size))
                : radius * 1.14
            }
            lifted={!isPlaying}
            accent={rgbToHex(accentColor)}
          />
        )}
      </button>
    </div>
  );
}

/// Brazo recto. Se dibuja tumbado, con el eje en (0, 0) y la aguja en la punta, y luego se gira.
function Tonearm({
  disc,
  radius,
  lifted,
  accent,
}: {
  disc: { x: number; y: number };
  radius: number;
  lifted: boolean;
  accent: string;
}) {
  const length = Math.hypot(disc.x - PIVOT.x, disc.y - PIVOT.y) * 0.9;
  const head = length - 7;
  const shape = (
    <>
      <path d={`M-8 -.6 L${head} -.45 L${head} .45 L-8 .6 Z`} />
      <rect x={head - 0.6} y={-1.1} width={8} height={2.2} rx={1.1} />
      <rect x={-9.5} y={-1.7} width={5} height={3.4} rx={1.1} />
    </>
  );
  return (
    <svg viewBox="0 0 100 100" aria-hidden className="pointer-events-none absolute inset-0 overflow-visible">
      <defs>
        <linearGradient id="brazo" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#dcdcde" />
          <stop offset="1" stopColor="#b4b5b9" />
        </linearGradient>
      </defs>
      <circle cx={PIVOT.x} cy={PIVOT.y + 1.4} r={6.6} fill="#000" opacity={0.35} />
      <circle cx={PIVOT.x} cy={PIVOT.y} r={6.2} fill="#242427" />
      <g
        style={{
          transform: `translate(${PIVOT.x}px, ${PIVOT.y}px) rotate(${armAngle(disc, length, radius)}deg)`,
          transition: SLIDE,
        }}
      >
        <g
          fill="#000"
          opacity={lifted ? 0.22 : 0.38}
          style={{ transform: lifted ? 'translate(2.6px, -2.4px)' : 'translate(1.1px, -1px)', transition: SLIDE }}
        >
          {shape}
        </g>
        <g fill="url(#brazo)">{shape}</g>
        <circle cx={length - 0.9} cy={0} r={0.6} fill={accent} />
      </g>
      <circle cx={PIVOT.x} cy={PIVOT.y} r={1.9} fill="#c8c9cc" />
    </svg>
  );
}
