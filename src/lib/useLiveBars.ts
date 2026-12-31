"use client";

import { type BarsPayload } from "@/lib/intraday";
import { useSondeo } from "@/lib/useSondeo";

/** Una vela de 5 minutos no cambia cada 5 segundos: un minuto basta y no castiga a Yahoo. */
const POLL_MS = 60_000;

/**
 * Las velas de hoy, solo mientras hay mercado abierto (`enabled`).
 *
 * Con la bolsa cerrada no hace falta nada: el 1D se dibuja con lo que dejo el
 * sync, que ya es la ultima sesion completa.
 */
export function useLiveBars(enabled: boolean, initial: BarsPayload | null = null): BarsPayload | null {
  // Hasta la primera respuesta del sondeo, las velas con las que el servidor
  // pinto la pagina: la curva del primer pintado ya es la definitiva.
  const sondeo = useSondeo<BarsPayload>("/api/intraday", enabled, POLL_MS);
  return sondeo ?? initial;
}
