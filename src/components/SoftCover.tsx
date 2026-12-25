// Portada difuminada para los fondos. Se calcula una vez por canción: un filtro blur() de CSS a
// pantalla completa obliga a repintarlo en cada cuadro y deja las animaciones a 10 fps en WebKitGTK.

import { useEffect, useState } from 'react';

/// Claridad media máxima del fondo, de 0 a 255.
const MAX_LIGHT = 96;

/// Encoge la portada a unos pocos píxeles y la amplía, siempre a la mitad o al doble: así se funde sin filtros.
async function soften(url: string, amount: number): Promise<string> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const smallest = Math.round(14 - amount * 11);
  const sizes: number[] = [];
  for (let n = 256; n > smallest; n /= 2) sizes.push(Math.round(n));
  for (let n = smallest; n < 700; n *= 2) sizes.push(n);

  let from: CanvasImageSource = img;
  let canvas = document.createElement('canvas');
  for (const size of sizes) {
    canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(from, 0, 0, size, size);
    from = canvas;
  }

  // Una portada muy clara o muy viva se oscurece hasta que el texto blanco se lea encima.
  const ctx = canvas.getContext('2d')!;
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  let light = 0;
  for (let i = 0; i < data.length; i += 4) {
    light += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  }
  light /= data.length / 4;
  if (light > MAX_LIGHT) {
    ctx.fillStyle = `rgb(0 0 0 / ${1 - MAX_LIGHT / light})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  return canvas.toDataURL('image/jpeg', 0.9);
}

/// `amount` va de 0 (se distingue la portada) a 1 (solo quedan sus colores).
export function SoftCover({ url, amount = 0.8, opacity }: { url?: string; amount?: number; opacity: number }) {
  // Las dos últimas: la nueva aparece poco a poco sobre la anterior.
  const [layers, setLayers] = useState<string[]>([]);

  useEffect(() => {
    if (!url) return;
    let current = true;
    soften(url, amount).then(
      (soft) => current && setLayers((all) => (all.at(-1) === soft ? all : [...all.slice(-1), soft])),
      () => {} // una portada ilegible deja el fondo liso
    );
    return () => {
      current = false;
    };
  }, [url, amount]);

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden" style={{ opacity }}>
      {layers.map((src) => (
        <img key={src} src={src} alt="" className="backdrop-in absolute inset-0 h-full w-full object-cover" />
      ))}
    </div>
  );
}
