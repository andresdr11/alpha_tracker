"use client";

import { useEffect, useState } from "react";

/**
 * "Ya se puede enseñar el dato definitivo".
 *
 * Verdadero cuando llega la señal (los precios en vivo y, con mercado abierto, las
 * velas de hoy) o, como tope, pasado `timeoutMs`: si Yahoo no contesta, las cifras
 * tienen que aparecer igualmente, con lo del ultimo sync, en vez de quedarse a cero
 * para siempre.
 *
 * Una vez verdadero, se queda: la señal puede volver a ser falsa un momento (abre la
 * bolsa y aun no han llegado sus velas) y el arranque no se deshace a medias.
 */
export function useListo(señal: boolean, timeoutMs = 1200): boolean {
  const [vencido, setVencido] = useState(false);
  const [visto, setVisto] = useState(false);
  if (señal && !visto) setVisto(true);
  useEffect(() => {
    const t = window.setTimeout(() => setVencido(true), timeoutMs);
    return () => window.clearTimeout(t);
  }, [timeoutMs]);
  return señal || visto || vencido;
}
