"use client";

import { useEffect, useRef, useState } from "react";

/** Una cifra ya formateada con los centimos en pequeño ("€26,942" + ".68"). */
export function Centimos({ texto }: { texto: string }) {
  const m = /^(.*\d)(\.\d+)(%?)$/.exec(texto);
  if (!m) {
    const p = /^(.*\d)%$/.exec(texto);
    return p ? (
      <>
        {p[1]}
        <small>%</small>
      </>
    ) : (
      <>{texto}</>
    );
  }
  // En un porcentaje los decimales importan: solo encoge el simbolo.
  return m[3] ? (
    <>
      {m[1]}
      {m[2]}
      <small>%</small>
    </>
  ) : (
    <>
      {m[1]}
      <small>{m[2]}</small>
    </>
  );
}

/**
 * Un numero que rueda de su valor anterior al nuevo cuando se ELIGE otra cosa (un tramo del
 * beneficio, vender o no una posicion). No es la cuenta de entrada de las cifras
 * (`useCountUp`): aqui el cambio lo pide el dedo. Un precio que se mueve solo no rueda:
 * `clave` no ha cambiado y se enseña tal cual.
 */
export function useRodar(valor: number, clave: string, ms = 420): number {
  const [vista, setVista] = useState<{ clave: string; v: number } | null>(null);
  const antes = useRef({ clave, valor });
  useEffect(() => {
    const desde = antes.current.valor;
    const cambia = antes.current.clave !== clave;
    antes.current = { clave, valor };
    if (!cambia || desde === valor || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const t0 = performance.now();
    const paso = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - t0) / ms));
      setVista(p < 1 ? { clave, v: desde + (valor - desde) * (1 - (1 - p) ** 4) } : null);
      if (p < 1) raf = requestAnimationFrame(paso);
    };
    raf = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(raf);
  }, [valor, clave, ms]);
  return vista?.clave === clave ? vista.v : valor;
}
