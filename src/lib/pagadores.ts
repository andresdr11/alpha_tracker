import type { DivPosition, DivSchedule, Dividends, Txn } from "./data";

/**
 * Los pagadores de dividendos en la vista movil de Income: una tarjeta por
 * posicion que paga, de la que mas a la que menos, con lo que ya dicen las tablas
 * `dividends_by_position`, `dividends_schedule` y los movimientos.
 *
 * NO CALCULA NADA NUEVO. Ordena, filtra por fecha y busca: el ingreso anual, el
 * yield on cost y lo cobrado son los del motor; las fechas son las del calendario
 * del notebook (fechas EX-dividendo, importes estimados), y el ultimo cobro es el
 * ultimo movimiento `div` de ese ticker.
 */

/** Cuantos pagos futuros se enseñan por pagador. */
export const MAX_PROXIMOS = 4;

/** Etiqueta de la frecuencia (la que escribe el notebook) y pagos al año. */
const FRECUENCIAS: Record<string, { etiqueta: string; alAño: number }> = {
  monthly: { etiqueta: "Monthly", alAño: 12 },
  quarterly: { etiqueta: "Quarterly", alAño: 4 },
  "semi-annual": { etiqueta: "Semi-annual", alAño: 2 },
  annual: { etiqueta: "Annual", alAño: 1 },
};

export const MESES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export type ProximoPago = { fecha: string; eur: number | null; dias: number };

export type Pagador = {
  ticker: string;
  descripcion: string | null;
  anualEur: number;
  yocPct: number | null;
  recibidoEur: number | null;
  costeEur: number | null;
  /** "Quarterly", o null si el notebook no dio frecuencia. */
  frecuencia: string | null;
  pagosAlAño: number | null;
  /** Hasta MAX_PROXIMOS pagos de hoy en adelante, del mas cercano al mas lejano. */
  proximos: ProximoPago[];
  /** El ultimo dividendo cobrado (movimiento `div` mas reciente), si lo hay. */
  ultimo: { fecha: string; eur: number } | null;
};

/** El dia de hoy EN LA HORA DE QUIEN MIRA, como YYYY-MM-DD (un dia no tiene zona horaria). */
export function hoyISO(d: Date = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${dia}`;
}

const aUTC = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};

/** Dias de calendario de `desde` a `hasta` (ambas YYYY-MM-DD), sin zona horaria de por medio. */
export function diasEntre(desde: string, hasta: string): number {
  return Math.round((aUTC(hasta) - aUTC(desde)) / 86_400_000);
}

/** "14 March 2027". */
export function fechaLarga(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d} ${MESES[m - 1]} ${y}`;
}

/** "14 Mar". */
export function fechaCorta(iso: string): string {
  const [, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d} ${MESES[m - 1].slice(0, 3)}`;
}

/** Lo que va en la tarjeta bajo el nombre: "Quarterly · 4 payments". */
export function textoPagos(p: Pick<Pagador, "frecuencia" | "pagosAlAño">): string {
  if (!p.frecuencia) return "Dividend payer";
  return p.pagosAlAño === null
    ? p.frecuencia
    : `${p.frecuencia} · ${p.pagosAlAño} payment${p.pagosAlAño === 1 ? "" : "s"}`;
}

function frecuenciaDe(rows: DivSchedule[]): { frecuencia: string | null; pagosAlAño: number | null } {
  const bruta = rows.find((r) => r.frequency)?.frequency;
  if (!bruta) return { frecuencia: null, pagosAlAño: null };
  const f = FRECUENCIAS[bruta.toLowerCase()];
  if (f) return { frecuencia: f.etiqueta, pagosAlAño: f.alAño };
  return { frecuencia: bruta.charAt(0).toUpperCase() + bruta.slice(1), pagosAlAño: null };
}

/**
 * Los pagadores, de mayor a menor ingreso anual (a igualdad, por ticker). Solo los
 * que pagan: un ingreso anual de cero no es un pagador.
 */
export function pagadores(dividends: Dividends, transactions: Txn[], hoy: string): Pagador[] {
  const pagan: DivPosition[] = dividends.byPosition.filter((p) => (p.annual_income_eur ?? 0) > 0);
  pagan.sort((a, b) => (b.annual_income_eur ?? 0) - (a.annual_income_eur ?? 0) || a.ticker.localeCompare(b.ticker));
  return pagan.map((p) => {
    const filas = dividends.schedule.filter((s) => s.ticker === p.ticker);
    const proximos = filas
      .filter((s): s is DivSchedule & { ex_date: string } => !!s.ex_date && s.ex_date >= hoy)
      .sort((a, b) => a.ex_date.localeCompare(b.ex_date))
      .slice(0, MAX_PROXIMOS)
      .map((s) => ({ fecha: s.ex_date, eur: s.estimated_eur, dias: diasEntre(hoy, s.ex_date) }));
    let ultimo: Pagador["ultimo"] = null;
    for (const t of transactions) {
      if (t.type !== "div" || t.ticker !== p.ticker || t.amount_eur === null || t.date > hoy) continue;
      if (!ultimo || t.date > ultimo.fecha) ultimo = { fecha: t.date, eur: t.amount_eur };
    }
    return {
      ticker: p.ticker,
      descripcion: p.description,
      anualEur: p.annual_income_eur ?? 0,
      yocPct: p.yield_on_cost_pct,
      recibidoEur: p.paid_total_eur,
      costeEur: p.cost_eur,
      ...frecuenciaDe(filas),
      proximos,
      ultimo,
    };
  });
}
