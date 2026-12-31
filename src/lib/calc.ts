export type Point = {
  date: string;
  value: number;
  /**
   * Punto ESTIMADO: de un tramo del que no hay datos minuto a minuto (el pre-market
   * de una accion, del que Yahoo solo da el ultimo precio). Se dibuja punteado.
   */
  est?: boolean;
};
export type RangeKey = "1D" | "1W" | "1M" | "3M" | "6M" | "YTD" | "1Y" | "5Y" | "ALL";

/**
 * El juego que pidio el autor, el de la busqueda de Google. Sin 1D: la serie
 * tiene un punto por dia, asi que "hoy" seria un unico punto y no un grafico.
 * 3M y 6M salen de aqui por lo mismo que Google no los pone todos: siete
 * pestanas ya son muchas. Volver a meterlos es anadirlos a esta linea.
 */
export const RANGES: RangeKey[] = ["1D", "1W", "1M", "YTD", "1Y", "5Y", "ALL"];

/** Los que se dibujan con la serie intradia de 5 minutos, no con la diaria. */
export const INTRADAY_RANGES: RangeKey[] = ["1D", "1W"];

/** Index of the first point at or after `startISO`. */
function startIndex(points: Point[], startISO: string): number {
  const i = points.findIndex((p) => p.date >= startISO);
  return i === -1 ? points.length - 1 : i;
}

/** Value of the last point at or before `iso` (step lookup). */
export function valueAtOrBefore(points: Point[], iso: string): number | null {
  let out: number | null = null;
  for (const p of points) {
    if (p.date <= iso) out = p.value;
    else break;
  }
  return out;
}

/** Start ISO date for a range, relative to the last available date. */
export function rangeStartISO(points: Point[], range: RangeKey): string {
  if (points.length === 0) return "";
  // slice(0, 10): la serie intradia trae marcas completas
  // ("2026-08-28T20:00:00+00:00") y concatenarles "T00:00:00" daba Invalid
  // Date, con lo que 1W no dibujaba nada. Aqui solo interesa el dia.
  //
  // Y en UTC de punta a punta ("Z" y los set/getUTC*). Antes se leia el dia como
  // medianoche LOCAL y se escribia con toISOString, que es UTC: en Madrid
  // (UTC+1) la medianoche del 26 son las 23:00 del 25, y 1W, 1M, 1Y y 5Y
  // empezaban un dia antes que en Nueva York — la ventana abria una sesion
  // antes de la cuenta. Un dia sin hora no tiene zona; la de quien mira no
  // puede moverlo.
  const end = new Date(points[points.length - 1].date.slice(0, 10) + "T00:00:00Z");
  const d = new Date(end);
  switch (range) {
    case "1D":
      // Sobre la serie intradia: desde el arranque de la ultima sesion, que es
      // el ultimo salto de dia que hay en los datos.
      return points[points.length - 1].date.slice(0, 10);
    case "1W":
      d.setUTCDate(d.getUTCDate() - 7);
      break;
    case "1M":
      d.setUTCMonth(d.getUTCMonth() - 1);
      break;
    case "3M":
      d.setUTCMonth(d.getUTCMonth() - 3);
      break;
    case "6M":
      d.setUTCMonth(d.getUTCMonth() - 6);
      break;
    case "YTD":
      return `${end.getUTCFullYear()}-01-01`;
    case "1Y":
      d.setUTCFullYear(d.getUTCFullYear() - 1);
      break;
    case "5Y":
      d.setUTCFullYear(d.getUTCFullYear() - 5);
      break;
    case "ALL":
      return points[0].date;
  }
  return d.toISOString().slice(0, 10);
}

/**
 * Slice a series to a range, starting at the close *before* the window.
 *
 * A period is measured from the close that precedes it — YTD from 31 December,
 * not from the first trading day of January. Starting inside the window drops
 * its opening move: the hero read 21.40% for 2026 against 20.65% in the
 * calendar, and the whole of that 0.75pp was 31 Dec 2025, a −0.61% day that
 * one of them counted and the other did not.
 *
 * With no earlier point (the ALL range) the series simply starts where it does.
 */
export function sliceRange(points: Point[], range: RangeKey): Point[] {
  if (points.length === 0) return [];
  return points.slice(periodStartIndex(points, range));
}

/**
 * El P&L con el que ABRE un periodo, para medir "lo ganado en el periodo".
 *
 * Misma regla que `sliceRange`: el periodo abre en el cierre anterior a la
 * ventana, que es el primer punto del tramo. El grafico media antes desde el
 * primer dia DENTRO de la ventana mientras el % abria en el cierre anterior:
 * en 1M el euro y el % cubrian ventanas distintas y el primer punto de la curva
 * marcaba "Profit -18,25" en vez de 0. (En YTD coincidia de casualidad: el 1 de
 * enero no hay sesion.)
 *
 * Si la ventana empieza antes que el historial ("Max", o "5Y" con tres años de
 * cartera) el periodo abre antes del primer euro: P&L 0. Asi lo ganado es el
 * beneficio total del KPI, y "5Y" dice lo mismo que "Max" cuando lo cubre todo.
 */
export function pnlDeApertura(
  pnl: Point[],
  tramo: Point[],
  inicioISO: string,
  range: RangeKey,
): number {
  if (range === "ALL" || tramo.length === 0) return 0;
  const abre = tramo[0].date.slice(0, 10);
  // Sin un cierre ANTES de la ventana, el tramo empieza en el primer dato.
  if (inicioISO <= abre) return 0;
  return valueAtOrBefore(pnl, tramo[0].date) ?? 0;
}

/** The one place the rule lives: a period opens on the close before it. */
function periodStartIndex(points: Point[], range: RangeKey): number {
  const i = startIndex(points, rangeStartISO(points, range));
  return Math.max(0, i - 1);
}

/**
 * Portfolio return over a window, per the agreed formula:
 *   (P&L_end − P&L_start) / Portfolio_total_start
 * Excludes deposits from the numerator; cash included in denominator.
 */
export function periodReturnPct(
  portfolio: Point[],
  pnl: Point[],
  range: RangeKey,
): number | null {
  if (portfolio.length < 2 || pnl.length < 2) return null;
  const pStart = portfolio[periodStartIndex(portfolio, range)];
  const pnlStart = pnl[periodStartIndex(pnl, range)];
  const pnlEnd = pnl[pnl.length - 1];
  if (!pStart || !pnlStart || !pnlEnd || pStart.value === 0) return null;
  return ((pnlEnd.value - pnlStart.value) / pStart.value) * 100;
}

/** Value delta (€) over a window = last value − value at range start. */
export function periodDeltaEur(portfolio: Point[], range: RangeKey): number | null {
  const s = sliceRange(portfolio, range);
  if (s.length < 2) return null;
  return s[s.length - 1].value - s[0].value;
}

/**
 * Return over the window for a cumulative-%-since-inception series (TWR, S&P).
 * Values are cumulative % since day 0, so we rebase to the window start:
 *   ((1+end/100)/(1+start/100) − 1)·100.
 * This is time-weighted: the only fair way to compare against a buy-and-hold
 * index, since it neutralises the timing and size of deposits.
 */
export function cumReturnPct(series: Point[], range: RangeKey): number | null {
  if (series.length < 2) return null;
  const s = series[periodStartIndex(series, range)];
  const e = series[series.length - 1];
  if (!s || !e) return null;
  const base = 1 + s.value / 100;
  if (base === 0) return null;
  return ((1 + e.value / 100) / base - 1) * 100;
}

// ---- risk / performance statistics ---------------------------------------

const TRADING_DAYS = 252;
const RISK_FREE = 0.035; // 3.5% annual, matches the notebook/old dashboard

/** Daily simple returns from a cumulative-%-since-inception series. */
function dailyReturns(series: Point[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < series.length; i++) {
    const prev = 1 + series[i - 1].value / 100;
    const cur = 1 + series[i].value / 100;
    if (prev !== 0) out.push(cur / prev - 1);
  }
  return out;
}

/** Annualized volatility (%) of a cumulative-return series over a window. */
export function volatilityPct(twr: Point[], range: RangeKey): number | null {
  const r = dailyReturns(sliceRange(twr, range));
  if (r.length < 2) return null;
  const mean = r.reduce((a, b) => a + b, 0) / r.length;
  const variance = r.reduce((a, b) => a + (b - mean) ** 2, 0) / (r.length - 1);
  return Math.sqrt(variance) * Math.sqrt(TRADING_DAYS) * 100;
}

/** Annualized Sharpe ratio over a window (rf = 3.5%). */
export function sharpe(twr: Point[], range: RangeKey): number | null {
  const r = dailyReturns(sliceRange(twr, range));
  if (r.length < 2) return null;
  const mean = r.reduce((a, b) => a + b, 0) / r.length;
  const variance = r.reduce((a, b) => a + (b - mean) ** 2, 0) / (r.length - 1);
  const annVol = Math.sqrt(variance) * Math.sqrt(TRADING_DAYS);
  if (annVol === 0) return null;
  const annRet = mean * TRADING_DAYS;
  return (annRet - RISK_FREE) / annVol;
}

/** Max peak-to-trough drawdown (%) of a level/value series over a window. */
export function maxDrawdownPct(series: Point[], range: RangeKey): number | null {
  const s = sliceRange(series, range);
  if (s.length < 2) return null;
  let peak = s[0].value;
  let maxDd = 0;
  for (const p of s) {
    if (p.value > peak) peak = p.value;
    if (peak > 0) {
      const dd = (p.value - peak) / peak;
      if (dd < maxDd) maxDd = dd;
    }
  }
  return maxDd * 100;
}

/** CAGR (%) from an all-time cumulative-return series. */
export function cagrPct(twr: Point[]): number | null {
  if (twr.length < 2) return null;
  const first = twr[0];
  const last = twr[twr.length - 1];
  const years =
    (new Date(last.date).getTime() - new Date(first.date).getTime()) /
    (365.25 * 24 * 3600 * 1000);
  if (years <= 0) return null;
  const growth = (1 + last.value / 100) / (1 + first.value / 100);
  return (Math.pow(growth, 1 / years) - 1) * 100;
}

export type MonthCell = { year: number; month: number; pct: number | null; eur: number };

/**
 * Monthly returns, taken from the TWR series the notebook produces.
 *
 * They used to be derived here as (ΔP&L over the month) / (portfolio at the
 * start of it). That is the same shape as the daily TWR step, but chained
 * monthly instead of daily, and the two do not agree once money moves within a
 * month: 2025 read 45.30% in this calendar against 47.10% on the Performance
 * chart, and the cumulative figure was eight points adrift. Two answers to
 * "what did 2025 return" is a bug whichever one is defensible.
 *
 * So the percentages now come from the TWR the engine already computes and
 * that the chart already draws:
 *
 *     month = (1 + TWR_end) / (1 + TWR_start) − 1
 *
 * Months then compound to the year and years to the total exactly, and every
 * figure on screen answers with the same number.
 *
 * `eur` stays as the change in P&L across the month — money actually made,
 * which is a different and equally true fact. It is why a month can show the
 * same percentage as another and a very different amount: 8.2% of €9,150 in
 * April is €750, while 8.4% of €13,400 in August is €1,126. The percentage
 * is a rate; the euros depend on how much was riding on it.
 */
export function monthlyReturns(portfolio: Point[], pnl: Point[], twr: Point[] = []): MonthCell[] {
  if (portfolio.length === 0) return [];
  const twrByDate = new Map(twr.map((p) => [p.date, p.value]));
  const firstTwr: number | undefined = twr.length > 0 ? twr[0].value : undefined;
  // index pnl and portfolio by date for lookup
  const pnlByDate = new Map(pnl.map((p) => [p.date, p.value]));
  const buckets = new Map<string, { first: string; last: string }>();
  for (const p of portfolio) {
    const key = p.date.slice(0, 7); // YYYY-MM
    const b = buckets.get(key);
    if (!b) buckets.set(key, { first: p.date, last: p.date });
    else b.last = p.date;
  }
  const portByDate = new Map(portfolio.map((p) => [p.date, p.value]));
  const keys = [...buckets.keys()].sort();
  const out: MonthCell[] = [];
  let prevPnlEnd: number | null = null;
  let prevPortEnd: number | null = null;
  let prevTwrEnd: number | null = null;
  for (const key of keys) {
    const b = buckets.get(key)!;
    const [year, month] = key.split("-").map(Number);
    const pnlStart: number = prevPnlEnd ?? pnlByDate.get(b.first) ?? 0;
    const pnlEnd: number = pnlByDate.get(b.last) ?? pnlStart;
    const portStart: number = prevPortEnd ?? portByDate.get(b.first) ?? 0;
    const eur = pnlEnd - pnlStart;

    // Chain off the previous month's close, so consecutive months join up.
    // The very first month starts before the TWR series does — it opens a few
    // days into April 2023 — so fall back to where the series begins rather
    // than dropping that month onto a different basis from every other one.
    const twrEnd = twrByDate.get(b.last);
    const twrStart = prevTwrEnd ?? twrByDate.get(b.first) ?? firstTwr;
    let pct: number | null = null;
    if (twrEnd !== undefined && twrStart !== undefined) {
      pct = ((1 + twrEnd / 100) / (1 + twrStart / 100) - 1) * 100;
    } else if (portStart > 0) {
      // No TWR for this month (older data): fall back to the previous
      // definition rather than showing a blank cell.
      pct = (eur / portStart) * 100;
    }

    out.push({ year, month, pct, eur });
    prevPnlEnd = pnlEnd;
    prevPortEnd = portByDate.get(b.last) ?? portStart;
    if (twrEnd !== undefined) prevTwrEnd = twrEnd;
  }
  return out;
}

// ---- formatting ----------------------------------------------------------

/**
 * Modo privado: los importes y los titulos salen tapados. Los porcentajes y los
 * precios de mercado se siguen viendo. Lo fija el componente raiz de cada pagina
 * (`usePrivado`) antes de que sus hijos formateen. La mascara no lleva digitos a
 * proposito: `parseCifra` no la anima y `Ticking` no la hace destellar.
 */
let oculto = false;
export function fijarPrivado(valor: boolean): void {
  oculto = valor;
}
export const TAPADO = "••••";
export function estaOculto(): boolean {
  return oculto;
}

/** Un importe en la moneda del instrumento que es TUYO (no una cotizacion). */
export function importeEnMoneda(v: number | null | undefined, moneda: string | null | undefined): string {
  if (v === null || v === undefined || !oculto) return precioEn(v, moneda, 2);
  return TAPADO;
}

/** Texto libre del broker: tapado, sin cifras (puede decir titulos y precio). */
export function sinCifras(texto: string | null | undefined): string {
  const t = texto ?? "";
  return oculto ? t.replace(/\d(?:[\d.,]*\d)?/g, TAPADO) : t;
}

/** Un texto ya escrito con importes ("+€304.69"): tapa los euros y deja los porcentajes. */
export function taparEuros(texto: string): string {
  return oculto ? texto.replace(/€\d[\d.,]*\d|€\d/g, `€${TAPADO}`) : texto;
}

export function eur(n: number | null | undefined, opts?: { decimals?: number }): string {
  if (n === null || n === undefined) return "—";
  if (oculto) return `€${TAPADO}`;
  return eurSinTapar(n, opts);
}

/**
 * El mismo formato sin mirar el modo privado, para lo que no se pinta en la pagina: los
 * avisos del movil. `oculto` es del modulo, y en el servidor lo deja puesto quien haya
 * pintado una pagina antes.
 */
export function eurSinTapar(n: number, opts?: { decimals?: number }): string {
  return new Intl.NumberFormat("en-IE", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: opts?.decimals ?? 2,
    maximumFractionDigits: opts?.decimals ?? 2,
  }).format(n);
}

/** "€250k", "€2.5k", "€1M". */
export function eurCorto(n: number): string {
  if (estaOculto()) return `€${TAPADO}`;
  if (n >= 1_000_000) return `€${Math.round(n / 100_000) / 10}M`;
  return `€${Math.round(n / 100) / 10}k`;
}

export function signedEur(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  const s = eur(Math.abs(n));
  return `${n >= 0 ? "+" : "−"}${s}`;
}

/**
 * Un precio en la moneda de su instrumento: $258.35, no 258,35 EUR.
 *
 * Con 4 decimales por debajo de 10: el liquidativo de un fondo se publica asi
 * (1,6255) y a 2 decimales semanas enteras salian iguales ("€1.63") en la tabla y
 * en el grafico. Era la misma cifra redondeada distinto segun donde se mirara.
 */
export function precioEn(
  v: number | null | undefined,
  moneda: string | null | undefined,
  decimals?: number,
): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  // Nunca mas de dos decimales, en ningun sitio: un liquidativo de 1,5799 sale
  // 1,58 como en cualquier broker. La consistencia vale mas que el cuarto decimal.
  const d = Math.min(decimals ?? 2, 2);
  const n = Math.abs(v).toLocaleString("en-IE", {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  });
  const cur = (moneda ?? "").toUpperCase();
  const simbolo = cur === "USD" ? "$" : cur === "EUR" ? "€" : cur === "GBP" ? "£" : null;
  const signo = v < 0 ? "−" : "";
  if (simbolo) return `${signo}${simbolo}${n}`;
  const sufijo = cur === "DKK" ? "kr" : cur;
  return sufijo ? `${signo}${n} ${sufijo}` : `${signo}${n}`;
}

/** Una variacion de precio con su signo siempre a la vista: "+$12.34", "−€0.0512". */
export function signedPrecio(
  v: number | null | undefined,
  moneda: string | null | undefined,
  decimals?: number,
): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return `${v >= 0 ? "+" : "−"}${precioEn(Math.abs(v), moneda, decimals)}`;
}

/**
 * ¿Es un ISIN? Dos letras de pais, nueve caracteres y un digito de control
 * (IE00BYX5NX33). Un fondo no tiene ticker y su identificador es este: valido,
 * pero nadie lo lee. Donde se nombra una posicion, un ISIN se sustituye por el
 * nombre del instrumento.
 */
export function esIsin(s: string | null | undefined): boolean {
  return !!s && /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(s);
}

/** Como se nombra un instrumento en una lista: su ticker, o su nombre si el ticker es un ISIN. */
export function etiquetaInstrumento(
  ticker: string,
  nombres?: Record<string, string> | null,
): string {
  return esIsin(ticker) ? (nombres?.[ticker] ?? ticker) : ticker;
}

/**
 * El nombre de un instrumento sin la burocracia: "Amazon.com Inc." -> "Amazon.com",
 * "Robinhood Markets Inc. Class A Common Stock" -> "Robinhood Markets",
 * "VanEck Gold Miners UCITS ETF" -> "VanEck Gold Miners",
 * "Fidelity MSCI World Index Fund P-ACC-EUR" -> "Fidelity MSCI World Index Fund".
 *
 * Reglas generales, ningun nombre escrito a mano: quita la clase de accion, el tipo
 * de titulo, la forma societaria y la clave de participacion de un fondo, siempre al
 * FINAL (lo que va en medio es el nombre). Si no queda nada, se devuelve el original.
 * Es solo para pintar en un sitio con poco ancho; el nombre completo va en el `title`.
 */
export function nombreCorto(nombre: string | null | undefined): string {
  const original = (nombre ?? "").trim();
  let n = original;
  const finales: RegExp[] = [
    /[\s,]+Class\s+[A-Z0-9](?![A-Za-z0-9]).*$/i, // "Class A Common Stock"
    /[\s,]+(Common|Ordinary|Preferred)\s+(Stock|Shares?)(?![A-Za-z]).*$/i,
    /[\s,]+(ADR|ADS|Shares?)$/i,
    /[\s,]+UCITS(\s+ETF)?$/i,
    /[\s,]+[A-Z]{1,2}-(ACC|DIS|INC)(-[A-Z]{3})?$/i, // clave de participacion: "P-ACC-EUR"
    /[\s,]+(Inc|Corp|Corporation|Co|Company|Ltd|Limited|PLC|LLC|S\.?A|N\.?V|AG|SE|SpA)\.?$/i,
  ];
  for (let i = 0; i < 6; i++) {
    const antes = n;
    for (const re of finales) n = n.replace(re, "").trim();
    if (n === antes) break;
  }
  return n.length >= 2 ? n : original;
}

/** Titulos con separador de miles y a lo sumo dos decimales: "20", "415.21", "1,250.44". */
export function fmtUnidades(u: number | null | undefined): string {
  if (u === null || u === undefined) return "—";
  if (oculto) return TAPADO;
  return u.toLocaleString("en-IE", { maximumFractionDigits: 2 });
}

/**
 * El nivel de un indice o un cambio de divisa: "6,812.45", "1.0949". Dos decimales
 * los indices; cuatro un cambio, que a dos (1,09) no se movia nunca a la vista.
 */
export function nivel(n: number | null | undefined, decimals = 2): string {
  if (n === null || n === undefined) return "—";
  return n.toLocaleString("en-IE", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

export function signedPct(n: number | null | undefined, decimals = 2): string {
  if (n === null || n === undefined) return "—";
  // Con separador de miles, como el resto de cifras: el "Max" de Amazon desde 1997
  // es +249,573.14%, y sin la coma no se lee.
  const v = Math.abs(n).toLocaleString("en-IE", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${n >= 0 ? "+" : "−"}${v}%`;
}

export function signedPp(n: number | null | undefined, decimals = 2): string {
  if (n === null || n === undefined) return "—";
  return `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(decimals)} pp`;
}

/**
 * Una marca con hora ("2026-11-20T21:00:00+00:00") es un INSTANTE, y se ensena en
 * la hora de quien mira. Antes se recortaba el texto: `slice(0, 10)` tiraba la
 * hora, y `split("T")[1].slice(0, 5)` ensenaba la hora UTC como si fuera la local
 * (las 21:00 del viernes eran las 22:00 en Madrid). Aqui se parsea el instante y
 * es el navegador quien lo traduce.
 *
 * Una marca solo con dia ("2026-11-20", las series diarias) no es un instante: se
 * toma como el dia de calendario que dice, sin zona.
 *
 * `timeZone` solo existe para las pruebas; en la app queda sin definir y manda la
 * zona del navegador.
 */
function parseInstant(stamp: string): Date | null {
  if (!stamp.includes("T")) return null;
  const d = new Date(stamp);
  return Number.isNaN(d.getTime()) ? null : d;
}

function hhmm(d: Date, timeZone?: string): string {
  return d.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone,
  });
}

/** Etiqueta corta, para la cabecera del grafico: "20 Nov 2026" o "Mon 23 Nov · 15:59". */
export function fmtDate(stamp: string, timeZone?: string): string {
  const d = parseInstant(stamp);
  if (d) {
    const day = d.toLocaleDateString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone,
    });
    return `${day} · ${hhmm(d, timeZone)}`;
  }
  return new Date(stamp.slice(0, 10) + "T00:00:00").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** Etiqueta larga, para el tooltip: "Thu 27 Aug 2026" o "Mon 23 Nov 2026 · 15:59". */
export function formatStamp(stamp: string, timeZone?: string): string {
  const d = parseInstant(stamp);
  const opts = {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  } as const;
  if (d) return `${d.toLocaleDateString("en-GB", { ...opts, timeZone })} · ${hhmm(d, timeZone)}`;
  return new Date(stamp.slice(0, 10) + "T00:00:00").toLocaleDateString("en-GB", opts);
}
