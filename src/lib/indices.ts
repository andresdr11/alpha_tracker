// Solo `import type`: lo ejecutan tambien las pruebas con Node a secas.
import type { Point } from "./calc";

/**
 * La comparacion contra un indice, calculada UNA vez.
 *
 * El 24/11/2026 la pestaña Performance decia dos cosas a la vez: el chip,
 * "-3,45 pp vs S&P 500 · to 20 Nov", y el tooltip del ultimo punto, "+2,15 pp".
 * Las dos eran restas honradas de cosas distintas:
 *
 *  - el chip comparaba la cartera AL 20/11 (-2,50%) con el S&P al 20/11 (+0,95%);
 *  - el tooltip comparaba la cartera DE HOY (+3,10%, con el punto en vivo) con
 *    ese mismo S&P del 20/11, arrastrado y rotulado "24 Nov". El lunes el S&P
 *    subio un 4,7%: el "+2,15 pp ganandole" era falso, la cartera iba ~2,6 pp
 *    por detras.
 *
 * Y en 1M ademas cada uno abria la ventana en una fecha distinta (el chip
 * contaba el mes desde el ultimo dato del indice; el grafico, desde hoy).
 *
 * Dos reglas para que no vuelva a pasar:
 *
 *  1. **Una sola tabla.** `compararConIndice` devuelve fila a fila cartera,
 *     indice y diferencia, con las dos series rebasadas en el MISMO dia. El chip
 *     es una fila de esa tabla y el tooltip es otra: no pueden discrepar porque
 *     no hay dos cuentas.
 *  2. **Un indice no se arrastra mas alla de lo que se sabe de el.** Arrastrar el
 *     ultimo cierre a un dia sin sesion (festivo en NY) es correcto: ese ERA su
 *     valor. Arrastrarlo a un dia del que no hay dato todavia es inventarlo.
 *     `hasta` dice hasta que dia se conoce el indice; despues, la fila no tiene
 *     indice y el chip dice "to <dia>".
 *
 * Para que la comparacion llegue a hoy, el indice se pone al dia con sus velas
 * diarias de Yahoo (`indiceAlDia`): la misma fuente con la que el motor lo
 * calcula, anclada al ultimo valor que guardo el sync.
 */

/**
 * Los simbolos de Yahoo de cada indice. Son los del notebook (celdas 29 y 39);
 * `indices.test.mjs` lee el notebook y falla si un lado cambia sin el otro.
 */
export const SIMBOLOS_INDICE = {
  sp500: "^GSPC",
  nasdaq: "^NDX",
  msciw: "URTH",
  dow: "^DJI",
  stoxx50: "^STOXX50E",
  ibex: "^IBEX",
  em: "EEM",
} as const;

export type IndiceId = keyof typeof SIMBOLOS_INDICE;

/** Cierres diarios: [epoch en segundos del inicio de la sesion, cierre]. */
export type Barras = [number, number][];

/** Lo que devuelve /api/indices. */
export type IndicesPayload = {
  barras: Partial<Record<IndiceId, Barras>>;
  /** Instante (epoch s) de la lectura: el indice se conoce hasta ese dia. */
  fetchedAt: number;
};

const dia = (iso: string) => iso.slice(0, 10);
const diaDe = (sec: number) => new Date(sec * 1000).toISOString().slice(0, 10);

/**
 * Las velas diarias de una respuesta de /v8/finance/chart, con la sesion en curso.
 *
 * El dia de cada vela es el dia UTC de su apertura: ninguna bolsa de estos
 * indices abre cruzando la medianoche UTC (NY a las 14:30, Europa a las 08:00),
 * asi que coincide con el dia de la bolsa, que es el que usa el notebook
 * (`fecha_de_barra`). Si `regularMarketTime` cae en un dia sin vela todavia, se
 * añade con `regularMarketPrice`; si cae en la ultima, su cierre ES ese precio.
 */
export function barrasDeYahoo(result: unknown): Barras | null {
  const r = result as {
    timestamp?: number[];
    indicators?: { quote?: { close?: (number | null)[] }[] };
    meta?: { regularMarketPrice?: number; regularMarketTime?: number };
  } | null;
  if (!r) return null;
  const ts = r.timestamp ?? [];
  const close = r.indicators?.quote?.[0]?.close ?? [];
  const out: Barras = [];
  ts.forEach((t, i) => {
    const c = close[i];
    if (typeof c === "number" && Number.isFinite(c)) out.push([t, c]);
  });
  const precio = r.meta?.regularMarketPrice;
  const instante = r.meta?.regularMarketTime;
  if (typeof precio === "number" && Number.isFinite(precio) && typeof instante === "number") {
    const ultima = out[out.length - 1];
    if (ultima && diaDe(ultima[0]) === diaDe(instante)) ultima[1] = precio;
    else if (!ultima || diaDe(instante) > diaDe(ultima[0])) out.push([instante, precio]);
  }
  return out.length ? out : null;
}

/**
 * Tolerancia del ancla. El ultimo movimiento diario que guardo el sync y el de
 * las velas tienen que ser el mismo (son el mismo dato de Yahoo); si no, es otro
 * instrumento o un precio ajustado distinto, y encadenar seria mezclar dos series.
 */
const TOLERANCIA_ANCLA = 0.0005; // 0,05%

/**
 * El indice guardado por el sync, puesto al dia con sus velas.
 *
 * La serie es rendimiento acumulado (%) desde un dia 0 cuyo precio no viaja con
 * ella. No hace falta: el valor de un dia posterior es el del ultimo dia guardado
 * multiplicado por lo que se ha movido el precio desde entonces,
 *
 *   (1 + v/100) x (cierre_d / cierre_ultimo) - 1
 *
 * que es la misma cadena con la que el motor la construye. Sin vela del ultimo
 * dia guardado, o si el ancla no cuadra, se devuelve la serie tal cual y `hasta`
 * es su ultimo dia: el chip lo dira ("to 20 Nov") en vez de inventar.
 *
 * `hasta`: dia hasta el que se conoce el indice. Con velas leidas en el instante
 * T, se conoce hasta el dia de T aunque hoy no haya abierto aun (su valor de hoy
 * es el cierre de ayer, y eso es un dato, no un hueco).
 */
export function indiceAlDia(
  serie: Point[],
  barras: Barras | null | undefined,
  leidoEn: number | null,
): { serie: Point[]; hasta: string | null } {
  const sin = { serie, hasta: serie.length ? dia(serie[serie.length - 1].date) : null };
  if (!serie.length || !barras?.length || leidoEn == null) return sin;

  const ultimo = serie[serie.length - 1];
  const dUltimo = dia(ultimo.date);
  const porDia = new Map(barras.map(([t, c]) => [diaDe(t), c]));
  const ancla = porDia.get(dUltimo);
  if (ancla == null || ancla <= 0) return sin;

  // Comprobacion del ancla: el ultimo dia guardado que tambien tenga vela.
  for (let i = serie.length - 2; i >= 0; i--) {
    const c = porDia.get(dia(serie[i].date));
    if (c == null) continue;
    const guardado = (1 + ultimo.value / 100) / (1 + serie[i].value / 100);
    if (Math.abs(guardado / (ancla / c) - 1) > TOLERANCIA_ANCLA) return sin;
    break;
  }

  const base = 1 + ultimo.value / 100;
  const nuevos: Point[] = barras
    .filter(([t]) => diaDe(t) > dUltimo)
    .map(([t, c]) => ({ date: diaDe(t), value: (base * (c / ancla) - 1) * 100 }));
  const hasta = diaDe(leidoEn) > dUltimo ? diaDe(leidoEn) : dUltimo;
  return { serie: nuevos.length ? [...serie, ...nuevos] : serie, hasta };
}

export type FilaComparada = {
  date: string;
  /** Rendimiento de la cartera desde el inicio del tramo (%). */
  cartera: number;
  /** Rendimiento del indice desde el MISMO dia (%), o null si no se conoce. */
  indice: number | null;
  /** cartera - indice, en puntos porcentuales. */
  diferencia: number | null;
};

/**
 * La tabla de la comparacion. `tramo` es la ventana de la cartera tal como la
 * corta `sliceRange` (rendimiento acumulado, abriendo en el cierre anterior), y
 * es la que se dibuja: cada fila es un punto del grafico.
 *
 * `ultima` es la ultima fila con indice: la del chip. Si no es la ultima del
 * tramo (`completa = false`), el chip dice hasta que dia compara.
 */
export function compararConIndice(
  tramo: Point[],
  indice: Point[],
  hasta: string | null,
): { filas: FilaComparada[]; ultima: FilaComparada | null; completa: boolean } {
  if (!tramo.length) return { filas: [], ultima: null, completa: false };
  const c0 = 1 + tramo[0].value / 100;
  const inicio = dia(tramo[0].date);

  // Valor del indice el dia que abre el tramo (o el ultimo cierre anterior).
  let k = -1;
  while (k + 1 < indice.length && dia(indice[k + 1].date) <= inicio) k++;
  const i0 = k >= 0 ? 1 + indice[k].value / 100 : null;

  const filas: FilaComparada[] = tramo.map((p) => {
    const d = dia(p.date);
    const cartera = c0 !== 0 ? ((1 + p.value / 100) / c0 - 1) * 100 : 0;
    while (k + 1 < indice.length && dia(indice[k + 1].date) <= d) k++;
    const conocido = i0 != null && i0 !== 0 && k >= 0 && hasta != null && d <= hasta;
    const ind = conocido ? ((1 + indice[k].value / 100) / i0 - 1) * 100 : null;
    return { date: p.date, cartera, indice: ind, diferencia: ind == null ? null : cartera - ind };
  });

  let ultima: FilaComparada | null = null;
  for (let i = filas.length - 1; i >= 0; i--) {
    if (filas[i].indice != null) {
      ultima = filas[i];
      break;
    }
  }
  return { filas, ultima, completa: ultima != null && ultima === filas[filas.length - 1] };
}
