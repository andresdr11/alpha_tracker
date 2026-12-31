import type { RangeKey } from "./calc";

/**
 * Lo que dice la etiqueta gris sobre la linea vertical al recorrer el grafico de la
 * vista movil, y los tramos que se iluminan. Solo texto y agrupacion: ninguna cifra
 * de la cartera se calcula aqui.
 *
 * La etiqueta depende del rango, como en Robinhood:
 *
 *   1D            la hora                "15:30"
 *   1W            hora y dia             "15:30, 1 Dec"
 *   el resto      el dia, con el año     "15 Sep 2026"
 *
 * Una marca con hora es un INSTANTE y se ensena en la hora de quien mira; una marca
 * solo con dia ("2026-09-15", las series diarias) no tiene zona horaria y se toma
 * como el dia de calendario que dice (la misma regla que `formatStamp` en calc.ts).
 * `timeZone` solo existe para las pruebas.
 */

/** El periodo de cada rango, dicho debajo de la cifra en las dos tarjetas moviles. */
export const PERIODO: Record<RangeKey, string> = {
  "1D": "Today",
  "1W": "Past week",
  "1M": "Past month",
  "3M": "Past 3 months",
  "6M": "Past 6 months",
  YTD: "Year to date",
  "1Y": "Past year",
  "5Y": "Past 5 years",
  ALL: "All time",
};

const MESES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function instante(stamp: string): Date | null {
  if (!stamp.includes("T")) return null;
  const d = new Date(stamp);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Dia, mes (tres letras, siempre "Sep") y año del instante en la zona dada. */
function partes(d: Date, timeZone?: string): { dia: number; mes: string; año: number } {
  const p = new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "numeric",
    year: "numeric",
    timeZone,
  }).formatToParts(d);
  const n = (t: string) => Number(p.find((x) => x.type === t)?.value);
  return { dia: n("day"), mes: MESES[n("month") - 1], año: n("year") };
}

function hhmm(d: Date, timeZone?: string): string {
  return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone });
}

export function etiquetaCursor(stamp: string, range: RangeKey, timeZone?: string): string {
  const d = instante(stamp);
  if (d) {
    const { dia, mes, año } = partes(d, timeZone);
    if (range === "1D") return hhmm(d, timeZone);
    if (range === "1W") return `${hhmm(d, timeZone)}, ${dia} ${mes}`;
    return `${dia} ${mes} ${año}`;
  }
  const [y, m, dd] = stamp.slice(0, 10).split("-").map(Number);
  return `${dd} ${MESES[m - 1]} ${y}`;
}

/**
 * El dia de cada punto, como un numero que sube cada vez que cambia el dia
 * (0,0,0,1,1,1,2...). El dia de un instante es el de la zona de quien mira.
 * Con esto el grafico de 1W ilumina el dia que se toca y vibra al pasar al siguiente.
 */
export function gruposPorDia(stamps: string[], timeZone?: string): number[] {
  const dia = (s: string) => {
    const d = instante(s);
    return d ? d.toLocaleDateString("en-CA", { timeZone }) : s.slice(0, 10);
  };
  let grupo = -1;
  let anterior = "";
  return stamps.map((s) => {
    const k = dia(s);
    if (k !== anterior) {
      grupo += 1;
      anterior = k;
    }
    return grupo;
  });
}
