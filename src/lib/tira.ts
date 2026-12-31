// Solo `import type`: lo ejecutan tambien las pruebas con Node a secas.
import type { MetaYahoo } from "./market";
import type { Tick } from "./stream";

/**
 * La tira de mercado: los indices principales en vivo, pegada al techo.
 *
 * Es un detalle de ambiente —con la bolsa abierta la pantalla se siente como un
 * parqué— y por eso solo existe mientras hay mercado: cuando no esta, la tira no
 * esta, y esa ausencia ya dice "cerrado". No hay un cartel de "Market closed".
 *
 * No toca la cartera ni su motor: son cotizaciones de mercado, iguales para todos.
 * Los precios salen de la misma fuente que el resto (Yahoo): un sondeo para la
 * sesion, el cierre anterior y el primer precio, y el streamer encima para el
 * segundo a segundo (`aplicarTicksTira`, hermana de `aplicarTicks`).
 */

export type DefTira = {
  /** Simbolo de Yahoo. */
  sim: string;
  nombre: string;
  /** Decimales con los que se enseña. Los indices, 2; un cambio de divisa, 4 (1,0949). */
  dec: number;
  /** Un cambio de divisa cotiza casi 24 h: no cuenta para decidir si "hay mercado". */
  divisa?: boolean;
};

/**
 * Los que salen, en orden. Los de renta variable abren y cierran el dia; el cambio
 * va el ultimo. No son los 7 indices de comparacion del grafico (`SIMBOLOS_INDICE`):
 * aqui el Nasdaq es el Composite (^IXIC), el que cita cualquier telediario, y la
 * lista es la de un parque de bolsa, no la de un benchmark.
 */
export const TIRA: readonly DefTira[] = [
  { sim: "^GSPC", nombre: "S&P 500", dec: 2 },
  { sim: "^IXIC", nombre: "Nasdaq", dec: 2 },
  { sim: "^DJI", nombre: "Dow Jones", dec: 2 },
  { sim: "^STOXX50E", nombre: "Euro Stoxx 50", dec: 2 },
  { sim: "^IBEX", nombre: "IBEX 35", dec: 2 },
  { sim: "EURUSD=X", nombre: "EUR/USD", dec: 4, divisa: true },
];

export const SIMBOLOS_TIRA = TIRA.map((t) => t.sim);

export type ItemTira = {
  price: number;
  /** Cierre de la sesion anterior: el origen del cambio del dia. */
  prev: number;
  /** Epoch en segundos de la ultima operacion. */
  at: number;
  /** Sesion regular de su bolsa (`currentTradingPeriod` de Yahoo), no un horario escrito a mano. */
  session: { start: number; end: number } | null;
};

export type TiraPayload = {
  items: Record<string, ItemTira>;
  /** Epoch en segundos en que el servidor compuso la respuesta. */
  fetchedAt: number;
};

/**
 * Compone la respuesta a partir de la meta de cada simbolo.
 *
 * A diferencia de la cartera NO es todo o nada: no hay un total que se estropee si
 * falta uno. Cada indice va por su cuenta y el que no contesta simplemente no sale.
 * Sin ninguno, null.
 */
export function armarTira(
  metas: Record<string, MetaYahoo | null | undefined>,
  nowSec: number,
): TiraPayload | null {
  const items: Record<string, ItemTira> = {};
  for (const { sim } of TIRA) {
    const m = metas[sim];
    const price = m?.regularMarketPrice;
    const prev = m?.chartPreviousClose;
    if (typeof price !== "number" || !Number.isFinite(price) || price <= 0) continue;
    if (typeof prev !== "number" || !Number.isFinite(prev) || prev <= 0) continue;
    const reg = m?.currentTradingPeriod?.regular;
    items[sim] = {
      price,
      prev,
      at: m?.regularMarketTime ?? 0,
      session: reg?.start && reg?.end ? { start: reg.start, end: reg.end } : null,
    };
  }
  return Object.keys(items).length ? { items, fetchedAt: nowSec } : null;
}

const dentro = (s: { start: number; end: number } | null, t: number) => !!s && t >= s.start && t <= s.end;

/**
 * Hay mercado si algun indice de renta variable de la tira esta en su sesion regular.
 * Pre-market y after-hours no cuentan: un indice no cotiza fuera de sesion (solo lo
 * hacen sus futuros), asi que la tira estaria quieta.
 */
export function tiraAbierta(p: TiraPayload | null, nowSec: number): boolean {
  if (!p) return false;
  return TIRA.some((t) => !t.divisa && dentro(p.items[t.sim]?.session ?? null, nowSec));
}

/** Esa bolsa en concreto esta en sesion. El cambio de divisa acompaña a la tira. */
export function itemAbierto(def: DefTira, p: TiraPayload, nowSec: number): boolean {
  if (def.divisa) return true;
  return dentro(p.items[def.sim]?.session ?? null, nowSec);
}

/** El cambio del dia en %, contra el cierre anterior. */
export function cambioPct(it: ItemTira): number {
  return ((it.price - it.prev) / it.prev) * 100;
}

/**
 * El payload del sondeo con los ticks del streamer encima.
 *
 * Mismas reglas que `aplicarTicks`, mas simples (no hay fases ni cartera): un tick
 * sustituye precio y hora solo si es POSTERIOR a lo que ya hay y cae DENTRO de la
 * sesion de su bolsa. Cerrado es cerrado. El cambio de divisa no tiene sesion que
 * respetar: cotiza casi todo el dia y basta con que sea mas nuevo.
 */
export function aplicarTicksTira(
  p: TiraPayload | null,
  ticks: ReadonlyMap<string, Tick>,
): TiraPayload | null {
  if (!p || ticks.size === 0) return p;
  let items: Record<string, ItemTira> | null = null;
  for (const def of TIRA) {
    const it = p.items[def.sim];
    const t = ticks.get(def.sim);
    if (!it || !t || t.at <= it.at) continue;
    if (!def.divisa && !dentro(it.session, t.at)) continue;
    items ??= { ...p.items };
    items[def.sim] = { ...it, price: t.price, at: t.at };
  }
  return items ? { ...p, items } : p;
}
