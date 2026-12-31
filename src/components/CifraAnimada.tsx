"use client";

import type { ReactNode } from "react";
import { useCountUp } from "@/lib/useCountUp";

/**
 * Una cifra que cuenta de 0 a su valor (ver `useCountUp`), como componente.
 *
 * Existe para poder REINICIAR la cuenta sin tocar a su padre: al cambiar de
 * cartera el padre pone `key={cuenta}` y esta cifra se monta de nuevo y vuelve a
 * contar, mientras el padre conserva su estado (el rango elegido en el grafico,
 * por ejemplo). Un hook suelto dentro del padre no se puede reiniciar asi.
 */
export default function CifraAnimada({
  text,
  delayMs = 0,
  ready,
  pintar,
}: {
  text: string;
  delayMs?: number;
  ready: boolean;
  /** Como enseñar el texto (los centimos en pequeño, en la vista movil). */
  pintar?: (texto: string) => ReactNode;
}) {
  const texto = useCountUp(text, delayMs, ready);
  return <>{pintar ? pintar(texto) : texto}</>;
}
