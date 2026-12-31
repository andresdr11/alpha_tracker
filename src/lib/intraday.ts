// Solo `import type`: este fichero lo ejecutan tambien las pruebas con Node a
// secas, que no resuelve el alias "@/" — y los imports de tipos se borran.
import type { Point } from "./calc";
import type { Position } from "./data";
import type { QuotesPayload } from "./market";

/**
 * La curva de HOY, compuesta con las velas de Yahoo.
 *
 * Las velas intradia que guarda el sync llegan cada ~6 horas, asi que por la
 * manana de un lunes el 1D ensenaba la sesion del viernes con un salto al final
 * — y ese ultimo punto, con el valor de ahora y la etiqueta del viernes. Esta
 * curva se compone en el momento con lo MISMO que ya usa `revalue()`: unidades x
 * precio. No es un segundo motor de calculo; es esa misma cuenta repetida a
 * lo largo del dia.
 *
 * Tres reglas, todas para que la curva diga lo mismo que el KPI:
 *
 *  1. Antes de la primera vela de una posicion vale su cierre anterior, el mismo
 *     `prevClose` con el que `revalue()` calcula el cambio del dia. Asi, antes de
 *     que se mueva nada, la curva esta exactamente en `base` (la linea
 *     punteada) y el cambio del KPI es la distancia a esa linea.
 *  2. El ultimo punto es `totalEur`, el numero del KPI, al centimo. Lo que traen
 *     las velas puede diferir unos centimos del ultimo precio.
 *  3. Cada punto lleva SU instante (la vela, en epoch). Nada hereda la etiqueta
 *     de otro dia.
 *
 * Todo o nada, como `revalue()`: si falta una cotizacion o un cambio, no hay curva
 * y el grafico se queda con lo del sync.
 */

/** Lo que devuelve /api/intraday: [epoch en segundos, cierre] por ticker. */
export type BarsPayload = {
  bars: Record<string, [number, number][]>;
  /**
   * Las velas de FUERA de la sesion regular, por ticker: el pre-market y el
   * after-hours de hoy y el after-hours de la sesion anterior. Solo las usa la
   * vista movil (`conExtendido`); el 1D de escritorio sigue con `bars`.
   */
  ext?: Record<string, [number, number][]>;
  /** Las ventanas pre / regular / post de cada ticker (`currentTradingPeriod`). */
  periodo?: Record<string, PeriodoSesion>;
  fetchedAt: number;
};

/** Las tres ventanas de una jornada, en epoch (segundos). */
export type PeriodoSesion = {
  pre: { start: number; end: number };
  regular: { start: number; end: number };
  post: { start: number; end: number };
};

type RespuestaYahoo = {
  meta?: { currentTradingPeriod?: { pre?: { start?: number; end?: number }; regular?: { start?: number; end?: number }; post?: { start?: number; end?: number } } };
  timestamp?: number[];
  indicators?: { quote?: { close?: (number | null)[] }[] };
};

/** Las tres ventanas de la jornada de una respuesta de Yahoo, o null si falta alguna. */
export function periodoDe(res: RespuestaYahoo | null | undefined): PeriodoSesion | null {
  const tp = res?.meta?.currentTradingPeriod;
  const ok = (w?: { start?: number; end?: number }) =>
    typeof w?.start === "number" && typeof w?.end === "number" && w.end > w.start;
  if (!tp || !ok(tp.pre) || !ok(tp.regular) || !ok(tp.post)) return null;
  return {
    pre: { start: tp.pre!.start!, end: tp.pre!.end! },
    regular: { start: tp.regular!.start!, end: tp.regular!.end! },
    post: { start: tp.post!.start!, end: tp.post!.end! },
  };
}

/**
 * Las velas de FUERA de la sesion regular, como [epoch, cierre]: el pre-market y el
 * after-hours de hoy y el after-hours de la sesion anterior (la respuesta se pide
 * con `range=2d`).
 *
 * El after-hours anterior no lo da Yahoo como ventana: se deduce de la de hoy
 * restandole un dia (tres si hoy es lunes, por el fin de semana). Un festivo entre
 * medias o un cambio de hora puede desplazarlo una hora: en el peor caso falta ese
 * tramo, nunca entra uno que no es. Sin las ventanas de hoy, no se devuelve nada.
 */
export function velasExtendidas(res: RespuestaYahoo | null | undefined): [number, number][] {
  const per = periodoDe(res);
  if (!per) return [];
  const ts = res?.timestamp ?? [];
  const close = res?.indicators?.quote?.[0]?.close ?? [];
  const k = new Date(per.pre.start * 1000).getUTCDay() === 1 ? 3 : 1;
  const postAntes = { start: per.post.start - k * DAY_SEC, end: per.post.end - k * DAY_SEC };
  const dentro = (t: number, w: { start: number; end: number }) => t >= w.start && t < w.end;
  const out: [number, number][] = [];
  ts.forEach((t, i) => {
    const c = close[i];
    if (typeof c !== "number" || !Number.isFinite(c)) return;
    if (dentro(t, per.pre) || dentro(t, per.post) || dentro(t, postAntes)) out.push([t, c]);
  });
  return out;
}

/** Las sesiones que distingue la curva movil de 1D, en orden de reloj. */
export const SESION = { postAnterior: 0, pre: 1, regular: 2, post: 3 } as const;

/**
 * A que sesion pertenece cada punto de la curva, para iluminar la tocada y
 * atenuar el resto. Un numero por punto, que no baja nunca. Sin ventanas, null.
 */
export function sesionesCurva(curva: Point[], per: PeriodoSesion | null): number[] | null {
  if (!per || curva.length === 0) return null;
  return curva.map((p) => {
    const t = Date.parse(p.date) / 1000;
    if (t < per.pre.start) return SESION.postAnterior;
    if (t < per.regular.start) return SESION.pre;
    if (t < per.regular.end) return SESION.regular;
    return SESION.post;
  });
}

/**
 * Las ventanas de la posicion de mas peso que las tenga: las de su bolsa son las
 * que cuentan para toda la cartera (la cartera es casi toda americana).
 */
export function periodoReferencia(
  positions: Position[],
  quotes: QuotesPayload | null,
  bars: BarsPayload | null,
): PeriodoSesion | null {
  if (!quotes || !bars?.periodo) return null;
  let mejor: PeriodoSesion | null = null;
  let peso = -1;
  for (const p of positions) {
    const per = bars.periodo[p.ticker];
    const q = quotes.quotes[p.ticker];
    if (!per || !q || !p.units) continue;
    const cur = (p.currency || "EUR").toUpperCase();
    const rate = cur === "EUR" ? 1 : quotes.fx[cur];
    if (!rate) continue;
    const valor = (p.units * q.price) / rate;
    if (valor > peso) {
      peso = valor;
      mejor = per;
    }
  }
  return mejor;
}

/**
 * Las velas de la SESION REGULAR de una respuesta de Yahoo, como [epoch, cierre].
 *
 * Yahoo se pide con `includePrePost=true`, y con eso entra el pre-market americano
 * desde las 04:00 de Nueva York (las 10:00 en Madrid): en el 1D, todo el hueco de
 * la noche de AMZN, NVDA... aparecia de golpe a esa hora, como si la cartera
 * hubiera saltado a media mañana. El 1D dibuja solo la sesion regular (CLAUDE.md:
 * `sinExtendido`), asi que fuera de `currentTradingPeriod.regular` no entra nada;
 * el movimiento extendido se enseña aparte, como cifra. Sin ese periodo, se
 * devuelven todas (mejor una curva con pre-market que ninguna). Sin cierre (null:
 * vela sin operaciones) se salta y la curva arrastra el ultimo precio.
 */
export function velasRegulares(res: {
  meta?: { currentTradingPeriod?: { regular?: { start?: number; end?: number } } };
  timestamp?: number[];
  indicators?: { quote?: { close?: (number | null)[] }[] };
} | null | undefined): [number, number][] {
  const ts = res?.timestamp ?? [];
  const close = res?.indicators?.quote?.[0]?.close ?? [];
  const reg = res?.meta?.currentTradingPeriod?.regular;
  const desde = reg?.start ?? -Infinity;
  const hasta = reg?.end ?? Infinity;
  const out: [number, number][] = [];
  ts.forEach((t, i) => {
    const c = close[i];
    if (typeof c !== "number" || !Number.isFinite(c)) return;
    if (t < desde || t >= hasta) return;
    out.push([t, c]);
  });
  return out;
}

/** Paso de la curva. Es el de las velas que se piden a Yahoo. */
export const STEP_SEC = 300;

const DAY_SEC = 86_400;

const round2 = (x: number) => Math.round(x * 100) / 100;

/** Inicio, en epoch, del dia UTC de un instante. Ninguna bolsa de la cartera cruza la medianoche UTC. */
export function utcDayStart(sec: number): number {
  return Math.floor(sec / DAY_SEC) * DAY_SEC;
}

export function isoOf(sec: number): string {
  return new Date(sec * 1000).toISOString();
}

export function buildCurve(args: {
  positions: Position[];
  quotes: QuotesPayload | null;
  bars: BarsPayload | null;
  cashEur: number | null;
  /** El total que ensena el KPI (de `revalue()`): el ultimo punto vale exactamente esto. */
  totalEur: number | null;
  /**
   * Dibuja SOLO la sesion regular: las posiciones con precio de pre-market o
   * after-hours se quedan en su cierre oficial y `totalEur` ya viene sin ese
   * movimiento. La curva es entonces toda real y continua; lo extendido se enseña
   * aparte, como una cifra.
   */
  sinExtendido?: boolean;
  /**
   * La curva de la vista movil: dibuja tambien el pre-market, el after-hours y el
   * after-hours de la sesion anterior, con sus velas reales (`bars.ext`). Entonces
   * `totalEur` es el del KPI TAL CUAL (con lo extendido dentro) y el ultimo punto
   * lo es al centimo, sin sumar nada aparte. Incompatible con `sinExtendido`.
   */
  conExtendido?: boolean;
}): Point[] | null {
  const { positions, quotes, bars, cashEur, totalEur, sinExtendido, conExtendido } = args;
  if (!quotes || !bars || totalEur == null || positions.length === 0) return null;

  type Fila = {
    units: number;
    rate: number;
    prev: number | null;
    price: number;
    at: number;
    bars: [number, number][];
    /** Precio de pre-market o after-hours, y cuando empezo la jornada ampliada. */
    ext: boolean;
    extStart: number;
  };
  const filas: Fila[] = [];
  for (const p of positions) {
    const q = quotes.quotes[p.ticker];
    if (!q || !p.units) return null;
    const cur = (p.currency || "EUR").toUpperCase();
    const rate = cur === "EUR" ? 1 : quotes.fx[cur];
    if (!rate) return null;
    filas.push({
      units: p.units,
      rate,
      prev: q.prevClose,
      price: q.price,
      at: q.at,
      bars: [...(bars.bars[p.ticker] ?? []), ...(conExtendido ? (bars.ext?.[p.ticker] ?? []) : [])].sort(
        (a, b) => a[0] - b[0],
      ),
      ext: !!q.ext,
      extStart: q.session?.start ?? q.at,
    });
  }

  if (sinExtendido) {
    for (const f of filas) {
      if (!f.ext) continue;
      f.price = f.prev ?? f.price;
      f.at = 0;
      f.ext = false;
    }
  }

  // El dia de la curva es el del precio mas reciente. Una posicion cuya ultima
  // operacion es de un dia anterior (un fondo que Yahoo publica con dias de
  // retraso, o una bolsa que aun no ha abierto) no tiene velas de hoy: se queda
  // plana en su ultimo precio, que es lo que dice `revalue()` de ella.
  const tick = Math.max(...filas.map((f) => f.at));
  if (!Number.isFinite(tick) || tick <= 0) return null;
  const day0 = utcDayStart(tick);

  const activas = filas.filter((f) => f.at >= day0);
  for (const f of activas) {
    // Sin cierre anterior no hay con que medir el cambio del dia.
    if (f.prev == null) return null;
    // Con lo extendido la curva abre en el after-hours de la sesion anterior, que
    // cae antes de la medianoche UTC de hoy: ahi no se recorta por dia.
    f.bars = f.bars.filter(([t]) => (conExtendido || t >= day0) && t <= tick);
  }
  const primeras = activas.map((f) => f.bars[0]?.[0]).filter((t): t is number => t != null);
  if (primeras.length === 0) return null;

  const start = Math.floor(Math.min(...primeras) / STEP_SEC) * STEP_SEC;
  const rejilla: number[] = [];
  // Con lo extendido, la bolsa tiene huecos sin operar (la noche entre el after-hours
  // y el pre-market, el fin de semana). Sobre una rejilla continua el hueco salia como
  // una raya plana de la mitad del grafico (el viernes por la tarde y el lunes por la
  // mañana separados por 60 horas). Solo se dibujan los instantes en los que alguna
  // posicion tiene vela: los huecos se pliegan y el eje X es "tiempo de mercado".
  const conVela = conExtendido
    ? new Set(activas.flatMap((f) => f.bars.map(([t]) => Math.floor(t / STEP_SEC) * STEP_SEC)))
    : null;
  for (let g = start; g < tick; g += STEP_SEC) if (!conVela || conVela.has(g)) rejilla.push(g);
  rejilla.push(tick);
  if (rejilla.length < 2) return null;

  /**
   * Una posicion en pre-market o after-hours de la que Yahoo solo da el ULTIMO
   * precio (las velas del grafico no llegan): sin esto se quedaba plana en el
   * cierre hasta el ultimo instante y todo su movimiento saltaba de golpe. Se
   * lleva en linea recta desde la ultima vela real (o desde que abrio la jornada
   * ampliada) hasta su precio de ahora. Los dos extremos son datos; el camino es
   * una aproximacion, y esos puntos van marcados `est` para dibujarlos punteados.
   */
  const rampa = filas.map((f) => {
    if (!f.ext || f.at < day0 || f.prev == null) return null;
    const lastBar = f.bars[f.bars.length - 1];
    const desde = lastBar ? lastBar[0] : Math.max(f.extStart, day0);
    const base = lastBar ? lastBar[1] : f.prev;
    if (desde >= f.at || base === f.price) return null;
    return { desde, base, hasta: f.at };
  });
  const inicioEst = Math.min(...rampa.map((r) => (r ? r.desde : Infinity)));

  const cursor = filas.map(() => 0);
  const ultimo: (number | null)[] = filas.map(() => null);
  const curva: Point[] = rejilla.map((g) => {
    let total = cashEur ?? 0;
    filas.forEach((f, i) => {
      let precio: number;
      if (f.at < day0) {
        precio = f.price;
      } else {
        while (cursor[i] < f.bars.length && f.bars[cursor[i]][0] <= g) {
          ultimo[i] = f.bars[cursor[i]][1];
          cursor[i]++;
        }
        precio = ultimo[i] ?? (f.prev as number);
        const r = rampa[i];
        if (r && g > r.desde) {
          precio = g >= r.hasta ? f.price : r.base + (f.price - r.base) * ((g - r.desde) / (r.hasta - r.desde));
        }
      }
      total += (f.units * precio) / f.rate;
    });
    const p: Point = { date: isoOf(g), value: round2(total) };
    if (g > inicioEst) p.est = true;
    return p;
  });
  const fin: Point = { date: isoOf(tick), value: round2(totalEur) };
  if (tick > inicioEst) fin.est = true;
  curva[curva.length - 1] = fin;
  return curva;
}

/**
 * Lleva el valor en vivo al final de una serie con INSTANTES.
 *
 * Si el instante es posterior al del ultimo punto, se AÑADE un punto con su
 * propia marca. Reescribir el ultimo es lo que dejaba el valor de un lunes con
 * la etiqueta del viernes. Solo se sustituye cuando es el mismo instante o uno
 * anterior (un sync mas reciente que el tick).
 */
export function withLiveInstant(points: Point[], value: number, tickSec: number): Point[] {
  const stamp = isoOf(tickSec);
  const v = round2(value);
  if (points.length === 0) return [{ date: stamp, value: v }];
  const last = points[points.length - 1];
  if (Date.parse(stamp) > Date.parse(last.date)) return [...points, { date: stamp, value: v }];
  return [...points.slice(0, -1), { ...last, value: v }];
}

/**
 * Lo mismo para una serie DIARIA, cuyas marcas son dias de calendario.
 *
 * El dia es el UTC del tick: las bolsas de la cartera operan entre las 08:00 y
 * las 22:00 UTC, asi que coincide con el dia de mercado. Si ese dia aun no esta
 * en la serie se añade; si ya esta (el sync de hoy lo escribio), se actualiza.
 */
export function withLiveDay(
  points: Point[],
  value: number,
  tickSec: number,
  decimals = 2,
): Point[] {
  const day = isoOf(tickSec).slice(0, 10);
  const k = 10 ** decimals;
  const v = Math.round(value * k) / k;
  if (points.length === 0) return points;
  const last = points[points.length - 1];
  if (day > last.date.slice(0, 10)) return [...points, { date: day, value: v }];
  return [...points.slice(0, -1), { ...last, value: v }];
}

/** Las velas guardadas anteriores a la curva de hoy, seguidas de la curva. Para 1W. */
export function joinCurve(stored: Point[], curve: Point[]): Point[] {
  const corte = Date.parse(curve[0].date);
  return [...stored.filter((p) => Date.parse(p.date) < corte), ...curve];
}

/**
 * Las series DIARIAS llevadas al presente, una sola vez para toda la app.
 *
 * Antes el grafico de Overview se las aplicaba a si mismo y Performance, el
 * mapa de calor y la rentabilidad se quedaban en la foto del sync: la misma
 * rentabilidad YTD con dos valores segun la pestaña. Ahora se calculan aqui y
 * se reparten.
 *
 *  - valor:   el del KPI, con su propio instante (`withLiveDay`).
 *  - P&L:     `cifras.gainEur`, el mismo numero que el KPI.
 *  - TWR:     se encadena el tramo de hoy: (1 + TWR) x (valor ahora / valor del
 *             sync) - 1. Es exacto porque entre el sync y ahora no hay flujos de
 *             caja —los flujos llegan con el sync—, solo cambian los precios; es
 *             la misma cadena que usa el motor con un dia sin aportaciones.
 *
 * `liveDay` es el dia del punto de ahora (AAAA-MM-DD) o null. Sirve a quien
 * calcula estadisticas de dias COMPLETOS (volatilidad, Sharpe, drawdown) para no
 * meter en ellas medio dia.
 */
export function seriesVivas(args: {
  portfolio: Point[];
  pnl: Point[];
  twr: Point[];
  totalEur: number | null;
  gainEur: number | null;
  tickSec: number | null;
}): { portfolio: Point[]; pnl: Point[]; twr: Point[]; liveDay: string | null } {
  const { portfolio, pnl, twr, totalEur, gainEur, tickSec } = args;
  const sin = { portfolio, pnl, twr, liveDay: null as string | null };
  if (totalEur == null || tickSec == null || portfolio.length === 0) return sin;

  const lastValue = portfolio[portfolio.length - 1].value;
  const out = {
    portfolio: withLiveDay(portfolio, totalEur, tickSec),
    pnl: gainEur == null ? pnl : withLiveDay(pnl, gainEur, tickSec),
    twr:
      twr.length > 0 && lastValue > 0
        ? withLiveDay(
            twr,
            ((1 + twr[twr.length - 1].value / 100) * (totalEur / lastValue) - 1) * 100,
            tickSec,
            4,
          )
        : twr,
    liveDay: isoOf(tickSec).slice(0, 10),
  };
  return out;
}
