// Añadir música de YouTube: habla con yt-media-engine, sigue las descargas y las importa al terminar.

import { Check, CircleAlert, LoaderCircle, X, Youtube } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { surcoBridge } from '../api/surcoBridge';
import type { EngineJob, ImportResult } from '../types/surco';

interface Download {
  id: string;
  title: string;
  label: string;
  progress: number;
  /** La letra se sacó escuchando la canción: puede traer errores. */
  heard: boolean;
  state: 'active' | 'done' | 'failed';
}

const STORAGE_KEY = 'surco.youtube';
const POLL_MS = 1000;

/// Importaciones ya pedidas: cambiar de vista vuelve a montar esto y no debe importar dos veces.
const imports = new Map<string, Promise<ImportResult>>();

function importOnce(id: string): Promise<ImportResult> {
  const running = imports.get(id) ?? surcoBridge.engineImport(id);
  imports.set(id, running);
  return running;
}

/// Descargas que seguían en marcha al cerrar Surco: el transformador las continúa solo.
function loadPending(): Download[] {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

function describe(job: EngineJob): string {
  if (job.status === 'queued') return 'En espera';
  if (job.stage?.startsWith('Canción ')) return job.stage; // una lista: «Canción 3 de 12: …»
  if (job.stage === 'lyrics_search') return 'Buscando la letra';
  if (job.stage === 'listening') return 'Escuchando la canción para sacar la letra';
  if (job.status === 'downloading') return 'Descargando';
  return 'Preparando el archivo';
}

export function YouTubeImport({
  open,
  onClose,
  onImported,
  onActiveCount,
}: {
  open: boolean;
  onClose: () => void;
  onImported: (res: ImportResult) => void;
  onActiveCount: (count: number) => void;
}) {
  const [url, setUrl] = useState('');
  const [listName, setListName] = useState('');
  const [video, setVideo] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [downloads, setDownloads] = useState<Download[]>(loadPending);
  const inputRef = useRef<HTMLInputElement>(null);
  const onImportedRef = useRef(onImported);
  onImportedRef.current = onImported;

  const isList = /spotify\.com\/.*(album|playlist)\//.test(url);

  const activeIds = downloads.filter((d) => d.state === 'active').map((d) => d.id);
  const activeKey = activeIds.join(',');

  const patch = (id: string, change: Partial<Download>) =>
    setDownloads((all) => all.map((d) => (d.id === id ? { ...d, ...change } : d)));

  useEffect(() => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(downloads.filter((d) => d.state === 'active'))
    );
  }, [downloads]);

  useEffect(() => {
    onActiveCount(activeIds.length);
  }, [activeIds.length, onActiveCount]);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Consulta una vuelta completa y espera antes de la siguiente, sin acumular peticiones.
  useEffect(() => {
    if (!activeKey) return;
    let stopped = false;
    let timer = 0;

    const check = async (id: string) => {
      const job = imports.has(id) ? null : await surcoBridge.engineStatus(id);
      if (stopped) return;
      if (job?.status === 'completed' || imports.has(id)) {
        patch(id, { label: 'Añadiendo a tu biblioteca', progress: 100 });
        const res = await importOnce(id);
        patch(id, {
          state: 'done',
          label: `En tu biblioteca${job?.note ? `. ${job.note.replace(/\.$/, '')}` : ''}`,
        });
        onImportedRef.current(res);
      } else if (!job) {
        patch(id, { state: 'failed', label: 'El transformador se reinició. Añádela otra vez.' });
      } else if (job.status === 'failed' || job.status === 'cancelled') {
        patch(id, { state: 'failed', label: job.error ?? 'La descarga se canceló.' });
      } else {
        patch(id, {
          label: describe(job),
          progress: job.progress,
          ...(job.title ? { title: job.title } : {}),
          ...(job.stage === 'listening' ? { heard: true } : {}),
        });
      }
    };

    const round = async () => {
      for (const id of activeKey.split(',')) {
        if (stopped) return;
        try {
          await check(id);
        } catch (e) {
          patch(id, { state: 'failed', label: String(e) });
        }
      }
      if (!stopped) timer = window.setTimeout(round, POLL_MS);
    };
    void round();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [activeKey]);

  const add = async () => {
    const clean = url.trim();
    if (!clean || adding) return;
    setAdding(true);
    setError(null);
    try {
      const job = await surcoBridge.engineAdd(clean, video, isList ? listName : '');
      setDownloads((all) => [
        { id: job.job_id, title: (isList && listName.trim()) || clean, label: 'En espera', progress: 0, heard: false, state: 'active' },
        ...all,
      ]);
      setUrl('');
      setListName('');
    } catch (e) {
      setError(String(e));
    } finally {
      setAdding(false);
    }
  };

  const dismiss = (d: Download) => {
    setDownloads((all) => all.filter((x) => x.id !== d.id));
    if (d.state !== 'done') void surcoBridge.engineRemove(d.id).catch(() => {});
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="youtube-title"
        className="animate-pop-in flex max-h-full w-full max-w-md flex-col surco-pop rounded-xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 id="youtube-title" className="text-[16px] font-bold text-white">
              Añadir de YouTube o Spotify
            </h3>
            <p className="mt-0.5 text-[12.5px] text-[#b3b3b3]">
              Una canción, un álbum o una lista de Spotify, o un video de YouTube. Llega con portada, artista y letra. Los álbumes y listas también se guardan como playlist.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="surco-transition flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#a7a7a7] hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          className="mt-4"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <input
            ref={inputRef}
            type="text"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setListName(''); // el nombre era para la lista anterior
            }}
            placeholder="Pega el enlace"
            aria-label="Enlace de YouTube o Spotify"
            className="h-10 w-full rounded-md bg-[#2c2c31] px-3 text-[13.5px] text-white placeholder-[#a0a0a0] ring-1 ring-white/10 outline-none focus:ring-white/40"
          />
          {isList && (
            <input
              type="text"
              value={listName}
              onChange={(e) => setListName(e.target.value)}
              maxLength={100}
              placeholder="Nombre de la playlist (vacío: el de Spotify)"
              aria-label="Nombre de la playlist"
              className="mt-2 h-10 w-full rounded-md bg-[#2c2c31] px-3 text-[13.5px] text-white placeholder-[#a0a0a0] ring-1 ring-white/10 outline-none focus:ring-white/40"
            />
          )}
          <div className="mt-3 flex items-center justify-between gap-3">
            <div className="flex rounded-full bg-[#2c2c31] p-1" role="group" aria-label="Qué bajar">
              {(['Música', 'Video'] as const).map((name) => {
                const selected = (name === 'Video') === video;
                return (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setVideo(name === 'Video')}
                    className={`surco-transition cursor-pointer rounded-full px-3.5 py-1 text-[12.5px] font-semibold ${
                      selected ? 'bg-white text-black' : 'text-[#c4c4c4] hover:text-white'
                    }`}
                  >
                    {name}
                  </button>
                );
              })}
            </div>
            <button
              type="submit"
              disabled={!url.trim() || adding}
              className="surco-play-scale cursor-pointer rounded-full px-5 py-2 text-[13px] font-bold text-black disabled:cursor-default disabled:opacity-40"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              {adding ? 'Añadiendo…' : 'Añadir'}
            </button>
          </div>
          {error && (
            <p role="alert" className="mt-3 text-[12.5px] text-[#ff9c9c]">
              {error}
            </p>
          )}
        </form>

        {downloads.length > 0 && (
          <ul className="surco-scroll mt-4 min-h-0 space-y-3 overflow-y-auto border-t border-white/10 pt-4">
            {downloads.map((d) => (
              <li key={d.id} className="flex items-start gap-3">
                <span className="mt-0.5 shrink-0">
                  {d.state === 'active' && (
                    <LoaderCircle className="h-4 w-4 animate-spin text-[#b3b3b3]" />
                  )}
                  {d.state === 'done' && (
                    <Check className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                  )}
                  {d.state === 'failed' && <CircleAlert className="h-4 w-4 text-[#ff9c9c]" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold text-white">{d.title}</p>
                  <p className="text-[12px] text-[#b3b3b3]">
                    {d.label}
                    {d.state === 'active' && d.progress > 0 && ` · ${Math.round(d.progress)} %`}
                    {d.state === 'done' &&
                      d.heard &&
                      '. Hay letra sacada de oído y puede tener errores.'}
                  </p>
                  {d.state === 'active' && (
                    <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full transition-[width] duration-500"
                        style={{ width: `${d.progress}%`, backgroundColor: 'var(--accent)' }}
                      />
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => dismiss(d)}
                  title={d.state === 'active' ? 'Cancelar' : 'Quitar de la lista'}
                  aria-label={`${d.state === 'active' ? 'Cancelar' : 'Quitar de la lista'}: ${d.title}`}
                  className="surco-transition flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#a7a7a7] hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/// Botón de la barra superior; muestra cuántas descargas siguen en marcha.
export function YouTubeButton({
  active,
  className,
  onClick,
}: {
  active: number;
  className: string;
  onClick: () => void;
}) {
  const label = active > 0 ? `Añadir de YouTube o Spotify (${active} en marcha)` : 'Añadir de YouTube o Spotify';
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className={`relative ${className}`}
      style={{ color: active > 0 ? 'var(--accent)' : '#b3b3b3' }}
    >
      <Youtube className="h-4.5 w-4.5" strokeWidth={2} />
      {active > 0 && (
        <span
          className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold text-black"
          style={{ backgroundColor: 'var(--accent)' }}
        >
          {active}
        </span>
      )}
    </button>
  );
}
