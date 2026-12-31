"use client";

import { useEffect } from "react";
import { type Luz, cielo } from "@/lib/cielo";

/**
 * Lo que tiene que pintar el cielo de la vista movil (`Cielo.tsx`, que vive en el layout
 * y no se desmonta al cambiar de pagina). Cada pagina dice su luz con `usePaisaje`.
 *
 * Va fuera de React a proposito: recorrer el grafico de 1D cambia la hora del cielo en
 * cada movimiento del dedo, y eso no puede volver a pintar el Dashboard.
 */
let luz: Luz = cielo(0.55);
let hora: number | null = null;
let avisar: (() => void) | null = null;

export const luzActual = (): Luz => (hora === null ? luz : cielo(hora));

/** El cielo se apunta para enterarse de los cambios. */
export function escucharPaisaje(f: () => void): () => void {
  avisar = f;
  return () => {
    if (avisar === f) avisar = null;
  };
}

/** La hora que señala el dedo en el grafico de 1D; null al soltarlo. */
export function fijarHora(h: number | null): void {
  if (h === hora) return;
  hora = h;
  avisar?.();
}

/** La luz de esta pagina o seccion. `clave` cambia cuando cambia la luz. */
export function usePaisaje(nueva: Luz, clave: string): void {
  useEffect(() => {
    luz = nueva;
    avisar?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave]);
}
