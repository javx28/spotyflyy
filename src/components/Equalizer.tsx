// Tres barritas que indican qué canción suena.

import { useEffect, useRef } from 'react';

/// Se mueven a saltos, 8 por segundo: una animación de CSS aquí obliga a repintar la ventana entera
/// 60 veces por segundo y gasta un tercio de núcleo.
export function Equalizer({
  isPlaying,
  className,
  barClass,
}: {
  isPlaying: boolean;
  className: string;
  barClass: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!isPlaying || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const bars = Array.from(ref.current!.children) as HTMLElement[];
    const timer = window.setInterval(() => {
      for (const bar of bars) bar.style.transform = `scaleY(${(0.25 + Math.random() * 0.75).toFixed(2)})`;
    }, 125);
    return () => {
      window.clearInterval(timer);
      for (const bar of bars) bar.style.transform = '';
    };
  }, [isPlaying]);

  return (
    <span ref={ref} aria-hidden className={`flex items-end ${className}`}>
      <span className={`h-full origin-bottom scale-y-40 ${barClass}`} />
      <span className={`h-full origin-bottom scale-y-75 ${barClass}`} />
      <span className={`h-full origin-bottom scale-y-55 ${barClass}`} />
    </span>
  );
}
