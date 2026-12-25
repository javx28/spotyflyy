// Tocadiscos animado en Canvas HiDPI responsivo con 8 estilos de vinilo, funda lateral opcional y exportación de disco.

import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { Ref } from 'react';
import type { VinylConfig } from '../types/surco';
import { rgbToHex } from '../utils/format';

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

function contrastingText([r, g, b]: [number, number, number]): string {
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  return lum > 135 ? '#14161a' : '#f5f6fa';
}

function truncateChars(s: string, max: number): string {
  return s.length <= max ? s : `${s.slice(0, max - 1)}…`;
}

/// Generador pseudoaleatorio determinista para manchas Splatter / vetas Marble sin parpadeo entre renders.
function seededRand(seed: number) {
  let x = seed >>> 0;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 4294967296;
  };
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
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const discOffscreenRef = useRef<HTMLCanvasElement | null>(null);
  const coverImageRef = useRef<HTMLImageElement | null>(null);
  const [boxSize, setBoxSize] = useState(Math.min(maxSize, 224));
  /// Vuelve a dibujar: en pausa el disco se queda quieto y no gasta procesador.
  const wakeRef = useRef<() => void>(() => {});

  useImperativeHandle(turntableRef, () => ({
    captureDiscPng: () => {
      if (!discOffscreenRef.current) return null;
      return discOffscreenRef.current.toDataURL('image/png');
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

  const animRef = useRef({
    angle: 0.42,
    velocity: isPlaying ? 1.85 : 0,
    armProgress: isPlaying ? 0.18 + progress * 0.82 : 0,
    lift: isPlaying ? 0 : 1,
    sleevePull: isPlaying ? 1 : 0.35,
    lastTs: performance.now(),
  });

  const propsRef = useRef({
    boxSize,
    config,
    dominantColor,
    accentColor,
    isPlaying,
    progress,
  });
  propsRef.current = {
    boxSize,
    config,
    dominantColor,
    accentColor,
    isPlaying,
    progress,
  };

  // Construye la textura offscreen del disco para los 8 estilos disponibles.
  useEffect(() => {
    let cancelled = false;

    const buildDiscTexture = (img: HTMLImageElement | null) => {
      if (cancelled) return;
      const texSize = 512;
      const half = texSize / 2;
      // Se dibuja en medidas de 512 sobre un lienzo del doble: en la vista grande no se ve borroso.
      const off = document.createElement('canvas');
      off.width = texSize * 2;
      off.height = texSize * 2;
      const ctx = off.getContext('2d');
      if (!ctx) return;
      ctx.scale(2, 2);

      const labelR = Math.max(0.22, Math.min(0.45, config.label_size)) * half;
      const holeR = 0.044 * half;
      const outerR = half * 0.985;
      const grooveAmt = Math.max(0, Math.min(1, config.groove_intensity));
      const [dr, dg, db] = config.disc_color;
      const [sr, sg, sb] = config.secondary_color ?? [245, 200, 92];
      const [lr, lg, lb] = config.label_color;

      ctx.save();
      ctx.beginPath();
      ctx.arc(half, half, outerR, 0, Math.PI * 2);
      ctx.arc(half, half, holeR, 0, Math.PI * 2, true);
      ctx.clip();

      // 1. Material base
      if (config.material === 'ClassicBlack') {
        const g = ctx.createRadialGradient(half, half, labelR, half, half, outerR);
        g.addColorStop(0, '#121316');
        g.addColorStop(0.55, '#191b1f');
        g.addColorStop(1, '#101114');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, texSize, texSize);
      } else if (config.material === 'Colored') {
        const g = ctx.createRadialGradient(half, half, labelR, half, half, outerR);
        g.addColorStop(
          0,
          `rgb(${Math.round(dr * 0.85)}, ${Math.round(dg * 0.85)}, ${Math.round(db * 0.85)})`
        );
        g.addColorStop(0.65, `rgb(${dr}, ${dg}, ${db})`);
        g.addColorStop(
          1,
          `rgb(${Math.max(0, dr - 24)}, ${Math.max(0, dg - 24)}, ${Math.max(0, db - 24)})`
        );
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, texSize, texSize);
      } else if (config.material === 'Translucent') {
        const op = Math.max(0.32, Math.min(0.95, config.disc_opacity));
        const g = ctx.createRadialGradient(half, half, labelR, half, half, outerR);
        g.addColorStop(0, `rgba(${dr}, ${dg}, ${db}, ${(op * 0.84).toFixed(3)})`);
        g.addColorStop(0.82, `rgba(${dr}, ${dg}, ${db}, ${op.toFixed(3)})`);
        g.addColorStop(
          1,
          `rgba(${Math.min(255, dr + 40)}, ${Math.min(255, dg + 40)}, ${Math.min(255, db + 40)}, ${Math.min(0.96, op + 0.1).toFixed(3)})`
        );
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, texSize, texSize);
      } else if (config.material === 'PictureDisc') {
        if (img) {
          ctx.drawImage(img, 0, 0, texSize, texSize);
        } else {
          ctx.fillStyle = rgbToHex(config.disc_color);
          ctx.fillRect(0, 0, texSize, texSize);
        }
        ctx.strokeStyle = 'rgba(18, 20, 24, 0.88)';
        ctx.lineWidth = texSize * 0.032;
        ctx.beginPath();
        ctx.arc(half, half, outerR - texSize * 0.014, 0, Math.PI * 2);
        ctx.stroke();
      } else if (config.material === 'Splatter') {
        // Base traslúcida/coloreada + rayos y gotas radiales en color secundario
        ctx.fillStyle = `rgb(${dr}, ${dg}, ${db})`;
        ctx.fillRect(0, 0, texSize, texSize);
        const rnd = seededRand(71337);
        for (let i = 0; i < 42; i++) {
          const ang = rnd() * Math.PI * 2;
          const r0 = labelR * 0.92 + rnd() * (outerR - labelR) * 0.45;
          const r1 = r0 + 24 + rnd() * (outerR - r0);
          const width = 3 + rnd() * 14;
          ctx.save();
          ctx.translate(half, half);
          ctx.rotate(ang);
          ctx.fillStyle =
            i % 4 === 0
              ? `rgba(255, 255, 255, ${(0.35 + rnd() * 0.35).toFixed(2)})`
              : `rgba(${sr}, ${sg}, ${sb}, ${(0.72 + rnd() * 0.28).toFixed(2)})`;
          ctx.beginPath();
          ctx.ellipse((r0 + r1) * 0.5, 0, (r1 - r0) * 0.5, width * 0.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      } else if (config.material === 'Marble') {
        // Prensa marmolada orgánica mezclando color primario, secundario y sombras suaves
        ctx.fillStyle = `rgb(${dr}, ${dg}, ${db})`;
        ctx.fillRect(0, 0, texSize, texSize);
        const conic = ctx.createConicGradient(0.4, half, half);
        conic.addColorStop(0, `rgba(${sr}, ${sg}, ${sb}, 0.72)`);
        conic.addColorStop(0.18, `rgba(${dr}, ${dg}, ${db}, 0.2)`);
        conic.addColorStop(0.36, `rgba(${sr}, ${sg}, ${sb}, 0.62)`);
        conic.addColorStop(0.55, `rgba(14, 14, 18, 0.35)`);
        conic.addColorStop(0.76, `rgba(${sr}, ${sg}, ${sb}, 0.68)`);
        conic.addColorStop(1, `rgba(${sr}, ${sg}, ${sb}, 0.72)`);
        ctx.fillStyle = conic;
        ctx.fillRect(0, 0, texSize, texSize);

        const rnd = seededRand(9921);
        for (let i = 0; i < 14; i++) {
          const ang = rnd() * Math.PI * 2;
          const rad = labelR + rnd() * (outerR - labelR);
          ctx.strokeStyle =
            i % 2 === 0
              ? `rgba(${sr}, ${sg}, ${sb}, 0.45)`
              : `rgba(255, 255, 255, 0.16)`;
          ctx.lineWidth = 6 + rnd() * 14;
          ctx.beginPath();
          ctx.arc(half, half, rad, ang, ang + 1.4 + rnd() * 1.6);
          ctx.stroke();
        }
      } else if (config.material === 'GoldEdition') {
        // Disco metálico dorado cepillado
        const g = ctx.createRadialGradient(half, half, labelR, half, half, outerR);
        g.addColorStop(0, '#c89e2e');
        g.addColorStop(0.45, '#f4d97b');
        g.addColorStop(0.82, '#b98b24');
        g.addColorStop(1, '#7a5912');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, texSize, texSize);

        const conic = ctx.createConicGradient(-0.5, half, half);
        conic.addColorStop(0, 'rgba(255,250,220,0.34)');
        conic.addColorStop(0.25, 'rgba(80,55,10,0.16)');
        conic.addColorStop(0.5, 'rgba(255,250,220,0.34)');
        conic.addColorStop(0.75, 'rgba(80,55,10,0.16)');
        conic.addColorStop(1, 'rgba(255,250,220,0.34)');
        ctx.fillStyle = conic;
        ctx.fillRect(0, 0, texSize, texSize);
      } else if (config.material === 'Holographic') {
        // Base grafito oscuro + espectro prismático iridiscente
        ctx.fillStyle = '#16181f';
        ctx.fillRect(0, 0, texSize, texSize);
        const holo = ctx.createConicGradient(0, half, half);
        holo.addColorStop(0.0, 'rgba(255, 92, 168, 0.55)');
        holo.addColorStop(0.17, 'rgba(255, 210, 82, 0.55)');
        holo.addColorStop(0.34, 'rgba(72, 239, 178, 0.55)');
        holo.addColorStop(0.52, 'rgba(56, 189, 248, 0.60)');
        holo.addColorStop(0.7, 'rgba(168, 85, 247, 0.58)');
        holo.addColorStop(0.86, 'rgba(244, 63, 94, 0.55)');
        holo.addColorStop(1.0, 'rgba(255, 92, 168, 0.55)');
        ctx.fillStyle = holo;
        ctx.fillRect(0, 0, texSize, texSize);
      }

      // 2. Surcos concéntricos
      if (grooveAmt > 0.02) {
        const startR = labelR + 10;
        const step = 2.6;
        for (let r = startR; r < outerR - 4; r += step) {
          const norm = r / half;
          const isGap =
            Math.abs(norm - 0.56) < 0.012 ||
            Math.abs(norm - 0.74) < 0.012 ||
            Math.abs(norm - 0.88) < 0.01;
          const wave = Math.sin(r * 0.75) * 0.5 + 0.5;
          ctx.beginPath();
          ctx.arc(half, half, r, 0, Math.PI * 2);
          if (isGap) {
            ctx.strokeStyle = `rgba(0, 0, 0, ${(0.42 * grooveAmt).toFixed(3)})`;
            ctx.lineWidth = 2.0;
          } else {
            const light = wave > 0.5;
            const alpha = (light ? 0.085 : 0.17) * grooveAmt;
            ctx.strokeStyle = light
              ? `rgba(255, 255, 255, ${alpha.toFixed(3)})`
              : `rgba(0, 0, 0, ${alpha.toFixed(3)})`;
            ctx.lineWidth = 1.0;
          }
          ctx.stroke();
        }
      }

      // Sombra entre surcos y etiqueta
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(half, half, labelR + 1.5, 0, Math.PI * 2);
      ctx.stroke();

      // 3. Etiqueta central
      ctx.save();
      ctx.beginPath();
      ctx.arc(half, half, labelR, 0, Math.PI * 2);
      ctx.arc(half, half, holeR, 0, Math.PI * 2, true);
      ctx.clip();

      if (config.label_use_cover && img) {
        ctx.drawImage(img, half - labelR, half - labelR, labelR * 2, labelR * 2);
      } else {
        const labGrad = ctx.createRadialGradient(half, half, holeR, half, half, labelR);
        labGrad.addColorStop(0, `rgb(${lr}, ${lg}, ${lb})`);
        labGrad.addColorStop(
          1,
          `rgb(${Math.round(lr * 0.84)}, ${Math.round(lg * 0.84)}, ${Math.round(lb * 0.84)})`
        );
        ctx.fillStyle = labGrad;
        ctx.fillRect(half - labelR, half - labelR, labelR * 2, labelR * 2);
      }

      ctx.strokeStyle = `rgba(${lr}, ${lg}, ${lb}, 0.88)`;
      ctx.lineWidth = labelR * 0.09;
      ctx.beginPath();
      ctx.arc(half, half, labelR * 0.955, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 248, 232, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(half, half, labelR * 0.84, 0, Math.PI * 2);
      ctx.stroke();

      const custom = config.label_custom_text.trim();
      if (!config.label_use_cover || custom.length > 0) {
        const mainText = custom.length > 0 ? custom : truncateChars(trackTitle, 16);
        const subText = truncateChars(trackArtist, 15);
        const txtColor = config.label_use_cover
          ? '#f8fafc'
          : contrastingText(config.label_color);

        if (config.label_use_cover) {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
          const pw = labelR * 1.45;
          const ph = Math.max(20, labelR * 0.38);
          ctx.beginPath();
          ctx.roundRect(half - pw / 2, half + labelR * 0.32, pw, ph, 8);
          ctx.fill();
          ctx.fillStyle = txtColor;
          ctx.font = `700 ${Math.round(labelR * 0.19)}px "Adwaita Sans", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(mainText, half, half + labelR * 0.32 + ph / 2);
        } else {
          ctx.fillStyle = txtColor;
          ctx.font = `700 ${Math.round(labelR * 0.2)}px "Adwaita Sans", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(mainText, half, half - labelR * 0.44);

          ctx.globalAlpha = 0.82;
          ctx.font = `500 ${Math.round(labelR * 0.15)}px "Adwaita Sans", sans-serif`;
          ctx.fillText(subText, half, half + labelR * 0.46);
          ctx.globalAlpha = 1;
        }
      }
      ctx.restore();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(half, half, outerR - 1, 0, Math.PI * 2);
      ctx.stroke();

      ctx.restore();
      discOffscreenRef.current = off;
      wakeRef.current();
    };

    if (coverUrl) {
      const img = new Image();
      img.onload = () => {
        coverImageRef.current = img;
        buildDiscTexture(img);
      };
      img.onerror = () => buildDiscTexture(null);
      img.src = coverUrl;
    } else {
      coverImageRef.current = null;
      buildDiscTexture(null);
    }

    return () => {
      cancelled = true;
    };
  }, [
    coverUrl,
    config.material,
    config.disc_color,
    config.secondary_color,
    config.disc_opacity,
    config.label_color,
    config.label_use_cover,
    config.label_custom_text,
    config.label_size,
    config.groove_intensity,
    trackTitle,
    trackArtist,
  ]);

  // Bucle hasta que todo se detiene: giro inercial, brazo articulado acotado dentro del canvas y funda lateral animada.
  useEffect(() => {
    let rafId = 0;

    const renderFrame = (now: number) => {
      const canvas = canvasRef.current;
      if (!canvas) {
        rafId = 0;
        return;
      }

      const {
        boxSize: curSize,
        config: cfg,
        dominantColor: dom,
        accentColor: acc,
        isPlaying: playing,
        progress: prog,
      } = propsRef.current;

      const dpr = Math.max(2, window.devicePixelRatio || 1);
      const targetPx = Math.round(curSize * dpr);
      if (canvas.width !== targetPx || canvas.height !== targetPx) {
        canvas.width = targetPx;
        canvas.height = targetPx;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        rafId = 0;
        return;
      }

      const anim = animRef.current;
      const dt = Math.min(0.05, Math.max(0, (now - anim.lastTs) / 1000));
      anim.lastTs = now;

      const targetVel = playing ? 1.85 : 0;
      const accel = playing ? 3.8 : 2.9;
      anim.velocity += (targetVel - anim.velocity) * Math.min(1, accel * dt);
      if (!playing && anim.velocity < 0.004) anim.velocity = 0;
      anim.angle = (anim.angle + anim.velocity * dt) % (Math.PI * 2);

      const targetArm = playing ? 0.18 + Math.max(0, Math.min(1, prog)) * 0.82 : 0;
      anim.armProgress += (targetArm - anim.armProgress) * Math.min(1, 6.2 * dt);

      const targetLift = playing ? 0 : 1;
      anim.lift += (targetLift - anim.lift) * Math.min(1, 7.5 * dt);

      const targetSleeve = playing ? 1 : 0.45;
      anim.sleevePull += (targetSleeve - anim.sleevePull) * Math.min(1, 5.2 * dt);

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, curSize, curSize);

      // Radio acotado para dejar margen seguro al brazo y funda dentro del canvas sin cortes.
      const baseScale = cfg.show_sleeve ? 0.335 : 0.375;
      const discRadius = Math.max(
        50,
        Math.min(curSize * 0.43, curSize * baseScale * cfg.scale)
      );
      const cx = cfg.show_sleeve
        ? curSize * 0.5 + discRadius * 0.14
        : cfg.show_tonearm
          ? curSize * 0.5 - discRadius * 0.09
          : curSize * 0.5;
      const cy = curSize * 0.52;

      // 1. Resplandor ambiental
      const glow = ctx.createRadialGradient(
        cx,
        cy,
        discRadius * 0.25,
        cx,
        cy,
        discRadius * 1.24
      );
      glow.addColorStop(0, `rgba(${dom[0]}, ${dom[1]}, ${dom[2]}, ${playing ? 0.34 : 0.18})`);
      glow.addColorStop(0.65, `rgba(${dom[0]}, ${dom[1]}, ${dom[2]}, 0.08)`);
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, curSize, curSize);

      // 2. Funda lateral (Sleeve) asomándose detrás del disco
      if (cfg.show_sleeve) {
        const sleeveSize = discRadius * 1.92;
        const sleeveX = cx - discRadius * (1.28 + anim.sleevePull * 0.32);
        const sleeveY = cy - sleeveSize * 0.5;
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.6)';
        ctx.shadowBlur = 16;
        ctx.shadowOffsetX = 4;
        ctx.shadowOffsetY = 6;
        ctx.beginPath();
        ctx.roundRect(sleeveX, sleeveY, sleeveSize, sleeveSize, 8);
        ctx.clip();
        if (coverImageRef.current) {
          ctx.drawImage(coverImageRef.current, sleeveX, sleeveY, sleeveSize, sleeveSize);
        } else {
          ctx.fillStyle = rgbToHex(dom);
          ctx.fillRect(sleeveX, sleeveY, sleeveSize, sleeveSize);
        }
        ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
        ctx.fillRect(sleeveX, sleeveY, sleeveSize, sleeveSize);
        ctx.restore();
      }

      // 3. Sombra y plato base
      ctx.fillStyle = 'rgba(0, 0, 0, 0.56)';
      ctx.beginPath();
      ctx.arc(cx, cy + 6, discRadius * 1.03, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#17171a';
      ctx.beginPath();
      ctx.arc(cx, cy, discRadius * 1.018, 0, Math.PI * 2);
      ctx.fill();

      // 4. Disco rotado
      if (discOffscreenRef.current) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(anim.angle);
        ctx.drawImage(
          discOffscreenRef.current,
          -discRadius,
          -discRadius,
          discRadius * 2,
          discRadius * 2
        );
        ctx.restore();
      }

      // 5. Brillo especular estacionario
      if (cfg.sheen_intensity > 0.01) {
        const innerR = discRadius * Math.max(0.24, Math.min(0.49, cfg.label_size * 1.05));
        const sheenAlpha =
          (cfg.material === 'ClassicBlack'
            ? 0.28
            : cfg.material === 'Colored'
              ? 0.22
              : 0.18) * Math.max(0, Math.min(1, cfg.sheen_intensity));

        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, discRadius * 0.985, 0, Math.PI * 2);
        ctx.arc(cx, cy, innerR, 0, Math.PI * 2, true);
        ctx.clip();

        ctx.translate(cx, cy);
        ctx.rotate(-0.72);
        const conic = ctx.createConicGradient(0, 0, 0);
        conic.addColorStop(0, `rgba(255,255,255,${sheenAlpha.toFixed(3)})`);
        conic.addColorStop(0.08, 'rgba(255,255,255,0)');
        conic.addColorStop(0.42, 'rgba(255,255,255,0)');
        conic.addColorStop(0.5, `rgba(255,255,255,${(sheenAlpha * 0.9).toFixed(3)})`);
        conic.addColorStop(0.58, 'rgba(255,255,255,0)');
        conic.addColorStop(0.92, 'rgba(255,255,255,0)');
        conic.addColorStop(1, `rgba(255,255,255,${sheenAlpha.toFixed(3)})`);
        ctx.fillStyle = conic;
        ctx.fillRect(-discRadius, -discRadius, discRadius * 2, discRadius * 2);
        ctx.restore();
      }

      // 6. Eje central metálico
      const spindleR = Math.max(3.4, discRadius * 0.038);
      ctx.fillStyle = 'rgba(0,0,0,0.68)';
      ctx.beginPath();
      ctx.arc(cx, cy, spindleR + 1.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#cfd4dc';
      ctx.beginPath();
      ctx.arc(cx, cy, spindleR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath();
      ctx.arc(cx - spindleR * 0.25, cy - spindleR * 0.25, spindleR * 0.4, 0, Math.PI * 2);
      ctx.fill();

      // 7. Brazo giradiscos acotado dentro del recuadro seguro
      if (cfg.show_tonearm) {
        drawTonearm(ctx, curSize, cx, cy, discRadius, anim.armProgress, anim.lift, acc, playing, cfg.label_size);
      }

      ctx.restore();
      const still =
        anim.velocity === 0 &&
        Math.abs(targetArm - anim.armProgress) < 0.001 &&
        Math.abs(targetLift - anim.lift) < 0.001 &&
        Math.abs(targetSleeve - anim.sleevePull) < 0.001;
      rafId = still ? 0 : requestAnimationFrame(renderFrame);
    };

    wakeRef.current = () => {
      if (!rafId) rafId = requestAnimationFrame(renderFrame);
    };
    wakeRef.current();
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Cualquier cambio (tamaño, colores, canción, reproducir) lo despierta.
  useEffect(() => wakeRef.current());

  return (
    <div ref={containerRef} className="flex w-full justify-center">
      <canvas
        ref={canvasRef}
        onClick={onTogglePlayPause}
        title={isPlaying ? 'Haz clic para pausar' : 'Haz clic para reproducir'}
        style={{ width: boxSize, height: boxSize }}
        className="cursor-pointer transition-transform duration-200 hover:scale-[1.015]"
      />
    </div>
  );
}

function drawTonearm(
  ctx: CanvasRenderingContext2D,
  boxSize: number,
  cx: number,
  cy: number,
  discRadius: number,
  progress: number,
  lift: number,
  accent: [number, number, number],
  isPlaying: boolean,
  labelSize: number
) {
  const baseR = Math.max(10, Math.min(18, discRadius * 0.13));
  // Acotamos el pivote para que nunca quede pegado al borde ni recortado.
  const px = Math.min(boxSize - baseR - 6, cx + discRadius * 0.94);
  const py = Math.max(baseR + 6, cy - discRadius * 0.72);

  // En reposo queda fuera del disco; suena desde el borde hasta justo antes de la etiqueta.
  const restAngle = 1.42;
  const outerAngle = 1.58;
  const innerAngle = 2.13 - (labelSize - 0.24) * 0.8;
  const armAngle =
    progress <= 0.002
      ? restAngle
      : progress < 0.18
        ? restAngle + (outerAngle - restAngle) * (progress / 0.18)
        : outerAngle + (innerAngle - outerAngle) * ((progress - 0.18) / 0.82);

  const liftOffset = -lift * 3.5;
  const armLen = discRadius * 1.14;
  const ex = px + Math.cos(armAngle) * (armLen * 0.76);
  const ey = py + Math.sin(armAngle) * (armLen * 0.76) + liftOffset;
  const headAngle = armAngle + 0.34;
  const tx = ex + Math.cos(headAngle) * (armLen * 0.26);
  const ty = ey + Math.sin(headAngle) * (armLen * 0.26) + liftOffset * 0.6;
  const tailX = px - Math.cos(armAngle) * (discRadius * 0.16);
  const tailY = py - Math.sin(armAngle) * (discRadius * 0.16);

  const sdx = 4 + lift * 4;
  const sdy = 6 + lift * 6;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = `rgba(0, 0, 0, ${(0.42 - lift * 0.12).toFixed(2)})`;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(tailX + sdx, tailY + sdy);
  ctx.lineTo(ex + sdx, ey + sdy);
  ctx.lineTo(tx + sdx, ty + sdy);
  ctx.stroke();

  ctx.fillStyle = '#202126';
  ctx.beginPath();
  ctx.arc(px, py, baseR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.fillStyle = '#b6bac4';
  ctx.beginPath();
  ctx.arc(px, py, baseR * 0.54, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#4c505a';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(tailX, tailY);
  ctx.lineTo(px, py);
  ctx.stroke();

  ctx.fillStyle = '#898d96';
  ctx.beginPath();
  ctx.arc(tailX, tailY, 4, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#d4d8df';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.lineTo(ex, ey);
  ctx.lineTo(tx, ty);
  ctx.stroke();

  const hbx = tx - Math.cos(headAngle) * 12;
  const hby = ty - Math.sin(headAngle) * 12;
  ctx.strokeStyle = '#222429';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(hbx, hby);
  ctx.lineTo(tx, ty);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255,255,255,0.32)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(hbx, hby);
  ctx.lineTo(tx, ty);
  ctx.stroke();

  ctx.fillStyle = isPlaying
    ? `rgb(${accent[0]}, ${accent[1]}, ${accent[2]})`
    : '#8d93a1';
  ctx.beginPath();
  ctx.arc(tx, ty, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
