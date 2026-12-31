/**
 * Resumenes de los meses de `monthlyReturns` para la vista movil de Returns. Los
 * meses ya vienen hechos (el % sale del TWR del motor, los euros del P&L): aqui
 * solo se agregan, igual que el calendario de escritorio.
 *
 *   % Return  los meses se ENCADENAN (1 + r1) x (1 + r2) ... - 1, como el TWR.
 *   € Profit  los euros se SUMAN: el P&L de varios meses es la suma de cada uno.
 */
import type { MonthCell } from "@/lib/calc";

export type ModoMes = "pct" | "eur";

/** El valor de un mes en el modo pedido; null si no hay % para ese mes. */
export function valorMes(c: MonthCell, modo: ModoMes): number | null {
  return modo === "pct" ? c.pct : c.eur;
}

function agregar(vals: number[], modo: ModoMes): number {
  return modo === "pct"
    ? (vals.reduce((a, v) => a * (1 + v / 100), 1) - 1) * 100
    : vals.reduce((a, v) => a + v, 0);
}

export type ResumenMeses = {
  total: number;
  media: number;
  mejor: { celda: MonthCell; valor: number } | null;
  peor: { celda: MonthCell; valor: number } | null;
};

/** Acumulado, mes medio, mejor y peor mes de todos los meses dados. */
export function resumenMeses(celdas: MonthCell[], modo: ModoMes): ResumenMeses {
  const con = celdas
    .map((c) => ({ celda: c, valor: valorMes(c, modo) }))
    .filter((x): x is { celda: MonthCell; valor: number } => x.valor !== null);
  if (con.length === 0) return { total: 0, media: 0, mejor: null, peor: null };
  let mejor = con[0];
  let peor = con[0];
  for (const x of con) {
    if (x.valor > mejor.valor) mejor = x;
    if (x.valor < peor.valor) peor = x;
  }
  const vals = con.map((x) => x.valor);
  return {
    total: agregar(vals, modo),
    media: vals.reduce((a, v) => a + v, 0) / vals.length,
    mejor,
    peor,
  };
}

/** Lo acumulado en el año hasta ese mes incluido (YTD a final de mes). */
export function acumuladoAnual(celdas: MonthCell[], year: number, month: number, modo: ModoMes): number | null {
  const vals = celdas
    .filter((c) => c.year === year && c.month <= month)
    .map((c) => valorMes(c, modo))
    .filter((v): v is number => v !== null);
  return vals.length ? agregar(vals, modo) : null;
}

/** Un mes con dato: con % o con euros. */
const conDato = (c: MonthCell) => c.pct !== null || c.eur !== 0;

/** Los años con algun mes con dato, de mas antiguo a mas reciente. */
export function añosConDatos(celdas: MonthCell[]): number[] {
  return [...new Set(celdas.filter(conDato).map((c) => c.year))].sort((a, b) => a - b);
}

/** Los meses de un año (los que existan), en orden. */
export function mesesDelAño(celdas: MonthCell[], año: number): MonthCell[] {
  return celdas.filter((c) => c.year === año).sort((a, b) => a.month - b.month);
}

/**
 * El total de un año: lo acumulado a final de diciembre (o hasta el ultimo mes con
 * dato). En el año en curso es el YTD: en % coincide con el TWR de YTD de Performance.
 */
export function totalDelAño(celdas: MonthCell[], año: number, modo: ModoMes): number | null {
  return acumuladoAnual(celdas, año, 12, modo);
}

/** El mayor |valor| de unos meses en el modo pedido: la escala de barras y tintes. */
export function maximoAbs(celdas: MonthCell[], modo: ModoMes): number {
  let m = 0;
  for (const c of celdas) {
    const v = valorMes(c, modo);
    if (v !== null) m = Math.max(m, Math.abs(v));
  }
  return m;
}
