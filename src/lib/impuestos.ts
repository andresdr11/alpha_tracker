// Solo `import type`: lo ejecutan tambien las pruebas con Node a secas.
import type { ProximoPago } from "./pagadores";

/**
 * La cuenta fiscal que deja el sync en `tax_years` (la calcula `notebook/impuestos.py`,
 * decision 0012). Aqui no se resta ni se aplica un tramo: se busca la cifra que ya viene
 * hecha y se elige que enseñar.
 */
export type PosicionFiscal = {
  ticker: string;
  nombre: string;
  latente: number;
  /** Cuanto cambia el impuesto del año si se vende entera hoy. Negativo: pagas menos. */
  efecto: number;
  recientes: number;
  no_recomprar_hasta: string;
};

export type Ejercicio = {
  anio: number;
  a_pagar: number;
  ganado: number;
  perdido: number;
  diferido: number;
  dividendos: number;
  credito_fuera: number;
  arrastre_usado: number;
  arrastre_sale: number;
  posiciones?: PosicionFiscal[];
  avisos?: { ticker: string }[];
  /** Lo que se pagaria vendiendo cada combinacion de `opciones`; clave: tickers con "|". */
  si_vendes?: Record<string, number>;
  /** Los tickers que bajan el impuesto, del que mas al que menos. */
  opciones?: string[];
  /** Lo maximo que se puede bajar el impuesto del año vendiendo `opciones`. */
  ahorro_max?: number;
};

/**
 * Lo que hay en `tax_years`, comprobado antes de pintarlo: es JSON sin esquema, y un campo
 * con otra forma tiraba la pagina entera (28/12/2026: `opciones` llego como un numero). Lo
 * que no es lo que dice ser, se quita; sin año o sin cifra, no hay ejercicio.
 */
export function leerEjercicio(d: unknown): Ejercicio | null {
  if (typeof d !== "object" || d === null) return null;
  const e = d as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  if (typeof e.anio !== "number" || typeof e.a_pagar !== "number") return null;
  const lista = (v: unknown) =>
    (Array.isArray(v) ? v : []).filter((x) => typeof x === "object" && x !== null && typeof x.ticker === "string");
  const posiciones = lista(e.posiciones) as PosicionFiscal[];
  const conocidas = new Set(posiciones.map((p) => p.ticker));
  return {
    anio: e.anio,
    a_pagar: e.a_pagar,
    ganado: num(e.ganado),
    perdido: num(e.perdido),
    diferido: num(e.diferido),
    dividendos: num(e.dividendos),
    credito_fuera: num(e.credito_fuera),
    arrastre_usado: num(e.arrastre_usado),
    arrastre_sale: num(e.arrastre_sale),
    posiciones,
    avisos: lista(e.avisos) as { ticker: string }[],
    si_vendes:
      typeof e.si_vendes === "object" && e.si_vendes !== null && !Array.isArray(e.si_vendes)
        ? (e.si_vendes as Record<string, number>)
        : {},
    opciones: Array.isArray(e.opciones)
      ? e.opciones.filter((t): t is string => typeof t === "string" && conocidas.has(t))
      : [],
    ahorro_max: num(e.ahorro_max),
  };
}

/** La clave de una combinacion: los tickers en orden alfabetico. */
export const claveVenta = (tickers: Iterable<string>) => [...tickers].sort().join("|");

/** Lo que se pagaria con esas ventas, tal como lo dejo el motor; null si no esta calculado. */
export function aPagar(e: Ejercicio, elegidas: Iterable<string>): number | null {
  const clave = claveVenta(elegidas);
  return clave === "" ? e.a_pagar : (e.si_vendes?.[clave] ?? null);
}

export type AvisoDelDia =
  | { tipo: "impuestos"; dias: number; ahorro: number }
  | { tipo: "dividendo"; dias: number; ticker: string; eur: number | null };

/** Desde cuantos dias antes del 31 de diciembre se avisa, y de un pago. */
const DIAS_IMPUESTOS = 45;
const DIAS_DIVIDENDO = 10;

/** Los dias que quedan para el 31 de diciembre (`hoy`, YYYY-MM-DD). */
export function diasParaCerrar(hoy: string): number {
  const [y, m, d] = hoy.slice(0, 10).split("-").map(Number);
  return Math.round((Date.UTC(y, 11, 31) - Date.UTC(y, m - 1, d)) / 86_400_000);
}

/**
 * La unica tarjeta de "lo que toca hoy" en Home, o ninguna. Primero lo que caduca (bajar
 * el impuesto antes de que acabe el año) y despues un dividendo cercano.
 */
export function avisoDelDia(o: {
  hoy: string;
  ejercicio: Ejercicio | null;
  proximo: (ProximoPago & { ticker: string }) | null;
}): AvisoDelDia | null {
  const año = Number(o.hoy.slice(0, 4));
  const quedan = diasParaCerrar(o.hoy);
  const e = o.ejercicio;
  if (e && e.anio === año && (e.ahorro_max ?? 0) >= 1 && quedan <= DIAS_IMPUESTOS)
    return { tipo: "impuestos", dias: quedan, ahorro: e.ahorro_max! };
  const p = o.proximo;
  if (p && p.dias >= 0 && p.dias <= DIAS_DIVIDENDO) return { tipo: "dividendo", dias: p.dias, ticker: p.ticker, eur: p.eur };
  return null;
}
