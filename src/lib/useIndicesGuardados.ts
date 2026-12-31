"use client";

import { useEffect, useState } from "react";
import type { Point } from "./calc";
import type { IndiceId } from "./indices";

export type IndicesGuardados = Partial<Record<IndiceId, Point[]>>;

const VACIO: IndicesGuardados = {};

/**
 * El historico de los indices, pedido cuando la pagina ya ha pintado (`activo`) y otra
 * vez tras cada sync (`sync`, la hora del ultimo). Mientras llega el nuevo se queda el
 * anterior. Si falla, reintenta cada vez mas espaciado: sin el no hay comparacion.
 */
export function useIndicesGuardados(activo: boolean, sync: string | null): IndicesGuardados {
  const [guardados, setGuardados] = useState<IndicesGuardados>(VACIO);

  useEffect(() => {
    if (!activo) return;
    let cancelado = false;
    let timer: number | undefined;
    async function pedir(espera: number) {
      try {
        const r = await fetch("/api/indices/historico", { cache: "no-store" });
        if (!r.ok) throw new Error(String(r.status));
        const d = (await r.json()) as IndicesGuardados;
        if (!cancelado) setGuardados(d);
      } catch {
        if (!cancelado) {
          timer = window.setTimeout(() => void pedir(Math.min(espera * 2, 60_000)), espera);
        }
      }
    }
    void pedir(2_000);
    return () => {
      cancelado = true;
      window.clearTimeout(timer);
    };
  }, [activo, sync]);

  return guardados;
}
