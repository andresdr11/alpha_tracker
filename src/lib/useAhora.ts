"use client";

import { useEffect, useState } from "react";

/**
 * "Ahora", en segundos de epoch, para lo que cuenta hacia atras (cuanto falta
 * para que abra una bolsa).
 *
 * El primer pintado usa `respaldo` —el instante en que se leyeron las
 * cotizaciones, que es el mismo en el servidor y en el navegador— para que el
 * HTML del servidor y la hidratacion digan lo mismo; un fotograma despues pasa al
 * reloj de verdad y se actualiza cada `cadaMs`. Con la pestaña oculta no hace nada
 * util, pero un temporizador cada 30 s no cuesta bateria.
 */
export function useAhora(respaldo: number | null, cadaMs = 30_000): number {
  const [ahora, setAhora] = useState<number | null>(null);
  useEffect(() => {
    const tic = () => setAhora(Date.now() / 1000);
    const raf = requestAnimationFrame(tic);
    const id = window.setInterval(tic, cadaMs);
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(id);
    };
  }, [cadaMs]);
  return ahora ?? respaldo ?? 0;
}
