"use client";

import { useEffect, useMemo, useState } from "react";
import type { Position } from "@/lib/data";
import { marketStatus, type QuotesPayload } from "@/lib/market";
import { aplicarTicks, suscripcion } from "@/lib/stream";
import { useStream } from "@/lib/useStream";

/**
 * Con mercado abierto.
 *
 * Cinco segundos es lo mas rapido que aguanta el sondeo: la ruta hace una
 * llamada a Yahoo por posicion mas una por divisa, unas doce por tick, asi que
 * son ~8.600 llamadas a la hora desde una IP compartida de Vercel. Mas deprisa
 * da un 429 y nos quedamos sin precios. El precio al segundo NO sale de aqui
 * sino del streamer de Yahoo (`useStream`), que va encima de esto: el sondeo
 * sigue dando cierre anterior, sesion y fase, y es el respaldo si el socket cae.
 */
const FAST_MS = 5_000;
/**
 * Con mercado cerrado, o tras un fallo. Sigue sondeando — a esto le toca
 * darse cuenta de que la bolsa acaba de abrir — pero sin insistir.
 */
const SLOW_MS = 10 * 60_000;

/**
 * Precios en vivo, sondeados mientras la pestaña esté a la vista.
 *
 * Se para al ocultar la pestaña y vuelve a pedir en cuanto reaparece: dejar un
 * temporizador corriendo en una pestaña de fondo durante horas es gastar
 * batería del móvil para pintar números que nadie mira.
 *
 * Devuelve `initial` (los precios con los que el servidor pintó la página) o
 * `null` hasta la primera respuesta buena, y conserva la última
 * cuando una falla — un hueco de red no debe hacer parpadear la cartera a los
 * valores del último sync y volver.
 *
 * Con `positions`, encima del sondeo van los ticks del streamer de Yahoo
 * (`aplicarTicks`): con la bolsa abierta el precio de cada accion y cada divisa
 * se mueve al segundo. Los fondos no cotizan durante el dia y siguen con su
 * liquidativo. Quien lea esto recibe UN payload, como siempre: el KPI, la tabla,
 * el donut y el grafico siguen saliendo de una sola llamada a `revalue()`.
 */
export function useLiveQuotes(
  initial: QuotesPayload | null = null,
  positions: Position[] = [],
): QuotesPayload | null {
  const sondeado = useSondeoCotizaciones(initial);
  const sus = useMemo(() => suscripcion(positions), [positions]);
  const ticks = useStream(sus.simbolos, marketStatus(sondeado) === "live");
  return useMemo(() => aplicarTicks(sondeado, ticks, sus), [sondeado, ticks, sus]);
}

function useSondeoCotizaciones(initial: QuotesPayload | null): QuotesPayload | null {
  const [payload, setPayload] = useState<QuotesPayload | null>(initial);
  // Solo la del primer render: la pagina vuelve a pasar una nueva al cambiar de
  // cartera, y reiniciar el sondeo por eso no tiene sentido (ya hay precios).
  const [inicial] = useState(initial);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;

    const schedule = (ms: number) => {
      if (!cancelled) timer = window.setTimeout(run, ms);
    };

    async function run() {
      if (document.visibilityState !== "visible") return schedule(SLOW_MS);
      try {
        const r = await fetch("/api/quotes", { cache: "no-store" });
        // 204 = aún no hay yf_symbol; 503 = cotizaciones incompletas. Ninguno
        // es un error del que informar: simplemente hoy no hay vivo.
        if (!r.ok || r.status === 204) return schedule(SLOW_MS);
        const next = (await r.json()) as QuotesPayload;
        if (cancelled) return;
        setPayload(next);
        schedule(marketStatus(next) === "live" ? FAST_MS : SLOW_MS);
      } catch {
        schedule(SLOW_MS);
      }
    }

    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      window.clearTimeout(timer);
      void run();
    };

    // Con precios ya puestos por el servidor no se vuelve a pedir al instante: la
    // primera vuelta es la del ritmo normal.
    if (inicial) schedule(marketStatus(inicial) === "live" ? FAST_MS : SLOW_MS);
    else void run();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [inicial]);

  return payload;
}
