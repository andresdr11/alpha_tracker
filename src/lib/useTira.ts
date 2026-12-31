"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { aplicarTicksTira, SIMBOLOS_TIRA, tiraAbierta, type TiraPayload } from "@/lib/tira";
import { useStream } from "@/lib/useStream";

/** Con mercado abierto. La ruta cachea 4 s, asi que varias pestañas no multiplican las llamadas. */
const FAST_MS = 5_000;
/**
 * Cerrado: una vez por minuto. Es lo que tarda la tira en aparecer cuando abre la
 * bolsa, asi que no puede ser lento como el sondeo de la cartera (10 min): la
 * apertura es justo el momento en que se espera ver la tira.
 */
const SLOW_MS = 60_000;
/** Cada cuanto se vuelve a mirar el reloj, para cerrar la tira cuando acaba la sesion. */
const RELOJ_MS = 15_000;

/**
 * La tira de mercado en vivo.
 *
 * Devuelve lo que hay que pintar (`tira`), si la bolsa esta abierta (`abierta`) y el
 * instante con el que se decidio (`ahora`). `abierta` se calcula con un reloj
 * propio y no con `Date.now()` al renderizar: el primer pintado parte de la hora
 * del servidor (`fetchedAt`) y asi servidor y navegador dicen lo mismo y no hay
 * desajuste de hidratacion.
 *
 * Con la bolsa abierta lleva encima los ticks del streamer de Yahoo, y se para con
 * la pestaña oculta como el resto de sondeos. Si algo falla conserva lo ultimo.
 */
export function useTira(initial: TiraPayload | null): {
  tira: TiraPayload | null;
  abierta: boolean;
  ahora: number;
} {
  const [sondeada, setSondeada] = useState<TiraPayload | null>(initial);
  const [ahora, setAhora] = useState(initial?.fetchedAt ?? 0);
  const tiene = useRef(initial !== null);

  // El streamer se abre solo con la bolsa abierta, y esto se decide con el sondeo (los
  // ticks no pueden abrir la bolsa: solo se aplican dentro de una sesion que ya consta).
  const ticks = useStream(SIMBOLOS_TIRA,tiraAbierta(sondeada, ahora));
  const tira = useMemo(() => aplicarTicksTira(sondeada, ticks), [sondeada, ticks]);
  const abierta = tiraAbierta(tira, ahora);

  const cadaMs = abierta ? FAST_MS : SLOW_MS;
  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;

    const programar = (ms: number) => {
      if (!cancelled) timer = window.setTimeout(run, ms);
    };

    async function run() {
      if (document.visibilityState !== "visible") return programar(cadaMs);
      try {
        const r = await fetch("/api/tira", { cache: "no-store" });
        if (r.ok && r.status !== 204) {
          const next = (await r.json()) as TiraPayload;
          if (!cancelled) {
            tiene.current = true;
            setSondeada(next);
            setAhora(Date.now() / 1000);
          }
        }
      } catch {
        /* se conserva la anterior */
      }
      programar(cadaMs);
    }

    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      window.clearTimeout(timer);
      void run();
    };

    // Con la tira ya puesta por el servidor no se vuelve a pedir al instante.
    if (tiene.current) programar(cadaMs);
    else void run();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [cadaMs]);

  useEffect(() => {
    const id = window.setInterval(() => setAhora(Date.now() / 1000), RELOJ_MS);
    return () => window.clearInterval(id);
  }, []);

  return { tira, abierta, ahora };
}
