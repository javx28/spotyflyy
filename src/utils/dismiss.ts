// Cerrar menús y ventanas: con Escape o pulsando fuera.

import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

/// Escape cierra lo que está abierto y nada más: no llega a la vista que tiene detrás.
export function useEscape(onClose: () => void, active = true) {
  const closeRef = useRef(onClose);
  useLayoutEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      closeRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [active]);
}

/// Cierra un menú con Escape o al pulsar fuera de `box`, que incluye también su botón.
export function useDismiss(box: RefObject<HTMLElement | null>, open: boolean, onClose: () => void) {
  useEscape(onClose, open);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) onClose();
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [open]); // onClose solo cambia un estado local: no hace falta volver a suscribirse
}
