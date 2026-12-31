"use client";

import { useEffect, useRef, useState } from "react";
import { formatCifra, interpolar, parseCifra, textoACero } from "@/lib/countup";

/**
 * Igual que `--dur-draw` (700 ms) de globals.css, que es lo que tarda en dibujarse
 * la linea del grafico: la linea y las cifras terminan juntas.
 */
const DURATION = 700;
/** Si el valor cambia a mitad de la cuenta, el tramo que queda es mas corto. */
const RETARGET = 350;

function sinMovimiento(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Cuenta una cifra de 0 hasta su valor definitivo, UNA vez.
 *
 * Todas las cifras de la fila siguen la misma regla:
 *
 *  1. Mientras `ready` es falso, se ve a cero y sin signo. El primer pintado trae
 *     el valor del ultimo sync, y animar hacia el habia que verlo saltar al llegar
 *     los precios en vivo (Today llegaba a -1.174 EUR y luego pasaba a -82; el
 *     beneficio total a 1.995 y luego a 2.791).
 *  2. Cuando `ready` pasa a verdadero, cuenta de 0 al valor, tras su turno del
 *     escalonado.
 *  3. Si el valor cambia durante la cuenta (llega un tick), sigue desde donde va
 *     hacia el nuevo, sin saltar.
 *  4. Terminada, los cambios son instantaneos: un valor que cambia porque llega un
 *     precio no debe arrastrarse hasta su nueva cifra.
 *
 * Recibe el texto ya formateado, no el numero; ver `lib/countup.ts`. Si no es una
 * cifra (el "—" de "sin dato") o vale 0, lo enseña tal cual: contar hasta nada no
 * comunica nada. Con "reducir movimiento" lo enseña directamente al estar listo.
 *
 * El texto que se devuelve se DERIVA en cada render; el estado solo guarda lo que
 * va pintando la animacion y si ya termino.
 */
export function useCountUp(finalText: string, delayMs = 0, ready = true): string {
  const [texto, setTexto] = useState<string | null>(null);
  const [terminada, setTerminada] = useState(false);
  // El numero que se esta enseñando ahora, para poder seguir desde ahi.
  const valor = useRef(0);
  const empezo = useRef(false);

  useEffect(() => {
    const c = parseCifra(finalText);
    if (!c || !ready || terminada || sinMovimiento()) return;

    const retarget = empezo.current;
    const desde = retarget ? valor.current : 0;
    const dur = retarget ? RETARGET : DURATION;
    const espera = retarget ? 0 : delayMs;

    let raf = 0;
    let t0: number | null = null;
    const tick = (ts: number) => {
      empezo.current = true;
      if (t0 === null) t0 = ts;
      const p = Math.min((ts - t0) / dur, 1);
      const v = interpolar(desde, c.target, p);
      valor.current = v;
      setTexto(formatCifra(c, v));
      if (p < 1) raf = requestAnimationFrame(tick);
      else {
        valor.current = c.target;
        setTerminada(true);
      }
    };
    const timer = window.setTimeout(() => {
      raf = requestAnimationFrame(tick);
    }, espera);

    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, [finalText, delayMs, ready, terminada]);

  const c = parseCifra(finalText);
  if (!c) return finalText;
  if (!ready) return textoACero(c);
  if (terminada || sinMovimiento()) return finalText;
  // Listo pero aun sin fotograma (esperando su turno): a cero, no el valor final.
  return texto ?? textoACero(c);
}
