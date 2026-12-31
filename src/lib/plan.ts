import type { Point } from "./calc";

/**
 * La proyeccion de Planning, sin React: cuando llega la cartera a cada parada y que
 * paradas ya paso.
 *
 * Es un supuesto, no un dato: parte del valor de AHORA (el del KPI, que llega hecho) y
 * lo hace crecer con la aportacion y la rentabilidad que elige quien mira. Ninguna
 * cifra de la cartera sale de aqui. La misma `valorFuturo()` sirve a las dos vistas,
 * escritorio y movil: una formula, un sitio.
 */

/** A partir de aqui no se dice una fecha: "60+ years". */
export const TOPE_MESES = 60 * 12;

/** % anual que supone la vista movil. Fijo y dicho en el texto, sin control propio. */
export const RENTABILIDAD = 7;

const OBJETIVOS = [100_000, 250_000, 500_000, 1_000_000, 2_000_000, 5_000_000, 10_000_000];

/** Las cifras redondas que se celebran como ya pasadas. */
const HITOS = [
  1_000, 2_500, 5_000, 10_000, 25_000, 50_000, 75_000, 100_000, 150_000, 200_000, 250_000, 500_000, 750_000, 1_000_000,
  2_000_000, 5_000_000,
];

const MES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Valor dentro de `meses`, con aportacion mensual y capitalizacion mensual. */
export function valorFuturo(inicio: number, alMes: number, pctAnual: number, meses: number): number {
  const rm = pctAnual / 100 / 12;
  if (rm === 0) return inicio + alMes * meses;
  return inicio * (1 + rm) ** meses + alMes * (((1 + rm) ** meses - 1) / rm);
}

/** El primer mes en que se llega a `valor`, o null si no llega antes del tope. */
export function mesDeLlegada(inicio: number, alMes: number, pctAnual: number, valor: number): number | null {
  if (inicio >= valor) return 0;
  for (let m = 1; m <= TOPE_MESES; m++) if (valorFuturo(inicio, alMes, pctAnual, m) >= valor) return m;
  return null;
}

/** Los cuatro objetivos que se ofrecen: los primeros que aun no se han alcanzado. */
export function objetivos(inicio: number): number[] {
  return OBJETIVOS.filter((o) => o > inicio).slice(0, 4);
}

/** Las paradas de un objetivo: cinco iguales (en 100k, desde 50k y de 25k en 25k). */
export function paradasDe(objetivo: number): number[] {
  if (objetivo === 100_000) return [50_000, 75_000, 100_000];
  return [1, 2, 3, 4, 5].map((i) => (objetivo / 5) * i);
}

export type Parada = {
  valor: number;
  /** Meses desde hoy; 0 si ya se paso; null si no llega antes del tope. */
  mes: number | null;
  pasada: boolean;
  /** Cuanto lleva recorrido este tramo, de 0 a 1. */
  avance: number;
};

export function paradas(inicio: number, alMes: number, pctAnual: number, objetivo: number): Parada[] {
  const valores = paradasDe(objetivo);
  return valores.map((valor, i) => {
    const desde = i === 0 ? 0 : valores[i - 1];
    return {
      valor,
      mes: mesDeLlegada(inicio, alMes, pctAnual, valor),
      pasada: inicio >= valor,
      avance: Math.max(0, Math.min(1, (inicio - desde) / (valor - desde))),
    };
  });
}

/** El ultimo hito redondo por debajo del valor de ahora y el dia en que se alcanzo por primera vez. */
export function ultimoHito(serie: Point[], ahora: number): { valor: number; fecha: string } | null {
  const valor = HITOS.filter((h) => h <= ahora).pop();
  if (valor === undefined) return null;
  const punto = serie.find((p) => p.value >= valor) ?? serie[serie.length - 1];
  return punto ? { valor, fecha: punto.date.slice(0, 10) } : null;
}

/**
 * Lo aportado al mes de media, contando TODOS los meses desde la primera aportacion
 * hasta hoy. `monthly_contributions` solo trae los meses con movimiento: dividir por
 * ellos ignora los meses en blanco e infla la media.
 */
export function aportacionMedia(meses: { month: string; amount: number | null }[], hoy: string): number | null {
  if (meses.length === 0) return null;
  const n = (ym: string) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7));
  const claves = meses.map((m) => n(m.month));
  const primero = Math.min(...claves);
  const ultimo = Math.max(n(hoy), ...claves);
  return meses.reduce((a, m) => a + (m.amount ?? 0), 0) / (ultimo - primero + 1);
}

/** Con que aportacion arranca el control: la media, a multiplos de 50, entre 50 y 2.000. */
export function aportacionInicial(media: number | null): number {
  return media && media > 0 ? Math.max(50, Math.min(2000, Math.round(media / 50) * 50)) : 500;
}

/** "Oct 2029": `meses` despues del mes de `hoy` (YYYY-MM-DD). */
export function mesAño(hoy: string, meses: number): string {
  const t = Number(hoy.slice(0, 4)) * 12 + Number(hoy.slice(5, 7)) - 1 + meses;
  return `${MES[t % 12]} ${Math.floor(t / 12)}`;
}

/** "2 years and 10 months". */
export function duracionLarga(meses: number): string {
  const a = Math.floor(meses / 12);
  const m = meses % 12;
  const partes = [a ? `${a} ${a === 1 ? "year" : "years"}` : "", m || !a ? `${m} ${m === 1 ? "month" : "months"}` : ""];
  return partes.filter(Boolean).join(" and ");
}

/** "2 y 10 m". */
export function duracionCorta(meses: number): string {
  const a = Math.floor(meses / 12);
  const m = meses % 12;
  return [a ? `${a} y` : "", m || !a ? `${m} m` : ""].filter(Boolean).join(" ");
}

/** Lo que mide una luz: `alto` va de 0 a 1 y `x`, de 0 a 1000 (el lienzo de `horizonte.ts`). */
export type Luz = { valor: number; x: number; alto: number };

/** Cuanto se aleja el horizonte segun el objetivo: con 100k caben ocho años y con 1M, treinta. */
const lejos = (objetivo: number) => 12 * (objetivo <= 100_000 ? 7 : objetivo <= 250_000 ? 12 : objetivo <= 500_000 ? 16 : 20);

/**
 * Las paradas como luces que salen del horizonte (decision 0013): lo a la derecha que
 * caen dice cuando se llega y lo altas que son, cuanto dinero es. La distancia NO es
 * lineal: se comprime a lo lejos para que quepan todas, y la fecha exacta va en texto.
 * `x0` es donde esta hoy.
 */
export function luces(lista: Parada[], x0: number, xFin = 944): Luz[] {
  const objetivo = lista[lista.length - 1]?.valor ?? 1;
  const tau = lejos(objetivo);
  return lista
    .filter((p) => !p.pasada)
    .map((p) => ({
      valor: p.valor,
      x: x0 + (1 - Math.exp(-(p.mes ?? TOPE_MESES) / tau)) * (xFin - x0),
      alto: 0.2 + 0.8 * (p.valor / objetivo) ** 0.8,
    }));
}

/**
 * Que luces llevan su cifra escrita: primero la elegida, despues la meta y luego las
 * demas mientras no se pisen (`ancho` y `alto` de un rotulo, en las mismas unidades que
 * `x` y en fraccion de altura). Las que se quedan sin rotulo salen igual en la fila de abajo.
 */
export function rotulos(ls: Luz[], elegida: number, ancho = 150, alto = 0.12): Set<number> {
  const orden = [...new Set([ls.findIndex((l) => l.valor === elegida), ls.length - 1, ...ls.keys()])].filter((i) => i >= 0);
  const puestos: Luz[] = [];
  const out = new Set<number>();
  for (const i of orden) {
    const l = ls[i];
    if (puestos.some((q) => Math.abs(q.x - l.x) < ancho && Math.abs(q.alto - l.alto) < alto)) continue;
    puestos.push(l);
    out.add(l.valor);
  }
  return out;
}
