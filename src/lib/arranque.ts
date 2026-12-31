"use client";

import { useSyncExternalStore } from "react";

/**
 * Cuando se va la pantalla de arranque de la vista movil (`Arranque.tsx`).
 *
 * Dos condiciones: que la cartera este lista (lo dice Dashboard con `pedirSalida`) y
 * que la animacion del logo haya terminado. Sin la segunda, con buena conexion el logo
 * era un parpadeo o no llegaba a verse. Mientras esta puesta, Dashboard no arranca sus
 * animaciones: las cifras contarian tapadas.
 */

/** Lo que dura la entrada del logo en movil.css, contado desde el primer pintado. */
const MINIMO_MS = 1150;
/** Con movimiento reducido el logo sale quieto: basta con que se lea. */
const MINIMO_QUIETO_MS = 500;
/** Si nadie pide la salida (un fallo al cargar), se va sola. */
const TOPE_MS = 7000;

let puesta: boolean | null = null;
const oyentes = new Set<() => void>();

function estaPuesta(): boolean {
  if (puesta === null) {
    // Solo la hay si la trajo el HTML al abrir la app, y solo en movil.
    puesta =
      document.querySelector(".m-arranque") !== null &&
      window.matchMedia("(max-width: 767.98px)").matches;
    if (puesta) window.setTimeout(quitar, TOPE_MS);
  }
  return puesta;
}

function quitar() {
  if (!puesta) return;
  puesta = false;
  oyentes.forEach((f) => f());
}

export function pedirSalida() {
  if (!estaPuesta()) return;
  const pintado = performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0;
  const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const falta = pintado + (quieto ? MINIMO_QUIETO_MS : MINIMO_MS) - performance.now();
  window.setTimeout(quitar, Math.max(0, falta));
}

function suscribir(f: () => void) {
  oyentes.add(f);
  return () => {
    oyentes.delete(f);
  };
}

/** ¿Sigue el logo delante? En el servidor, si: es lo primero que se pinta. */
export function useArranquePuesto(): boolean {
  return useSyncExternalStore(suscribir, estaPuesta, () => true);
}
