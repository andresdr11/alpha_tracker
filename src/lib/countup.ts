/**
 * La parte pura de la cuenta de cifras (sin React): se prueba con Node a secas.
 *
 * Trabaja con el texto YA formateado ("-€54.30", "+€2,790.60", "25.26%") en vez
 * del numero, para que quien llama conserve el simbolo de moneda, el signo y los
 * decimales: sirve con cualquier formateador de `calc.ts` sin conocerlos.
 */

export type Cifra = {
  prefix: string;
  /** Valor absoluto: el signo va en el prefijo. */
  target: number;
  decimals: number;
  suffix: string;
};

/** "+€2,790.60" -> { prefix: "+€", target: 2790.60, decimals: 2, suffix: "" }. null si no es una cifra o vale 0. */
export function parseCifra(text: string): Cifra | null {
  const m = text.match(/^([^\d]*)([\d.,]+)(.*)$/);
  if (!m) return null;
  const [, prefix, numStr, suffix] = m;
  // en-IE formatea "14,869.26": la coma AGRUPA y el punto es el decimal.
  const decimals = numStr.includes(".") ? numStr.split(".")[1].length : 0;
  const target = Number(numStr.replace(/,/g, ""));
  if (!Number.isFinite(target) || target === 0) return null;
  return { prefix, target, decimals, suffix };
}

export function formatCifra(c: Pick<Cifra, "prefix" | "decimals" | "suffix">, value: number): string {
  return (
    c.prefix +
    value.toLocaleString("en-IE", {
      minimumFractionDigits: c.decimals,
      maximumFractionDigits: c.decimals,
    }) +
    c.suffix
  );
}

/**
 * La cifra a cero, SIN signo: mientras llega el dato definitivo no se sabe si es
 * positivo o negativo, y enseñar el del sync (que puede ser el contrario) pintaba
 * "-€0.00" en rojo para luego pasar a verde. El signo aparece cuando empieza la
 * cuenta.
 */
export function textoACero(c: Cifra): string {
  return formatCifra({ ...c, prefix: c.prefix.replace(/[+\-−]/g, "") }, 0);
}

/** Desde donde este hasta la meta, con la curva de siempre (salida suave). */
export function easeOutCubic(p: number): number {
  return 1 - Math.pow(1 - p, 3);
}

export function interpolar(desde: number, hasta: number, p: number): number {
  return desde + (hasta - desde) * easeOutCubic(Math.min(Math.max(p, 0), 1));
}
