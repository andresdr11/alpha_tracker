import type { Position } from "@/lib/data";

/** Un precio en vivo, tal y como lo devuelve /api/quotes. */
export type Quote = {
  price: number;
  /** Epoch en segundos de la ultima operacion que conoce Yahoo. */
  at: number;
  /** Cierre de la sesion anterior, para el cambio del dia. */
  prevClose: number | null;
  /**
   * Sesion regular de la bolsa de ESE instrumento, en epoch.
   *
   * Viene de `currentTradingPeriod` de Yahoo y no de un horario escrito a
   * mano: asi los festivos y los cambios de hora los decide la bolsa, no
   * nosotros. Un calendario codificado aqui estaria mal un martes de agosto
   * de dentro de tres anos y nadie se enteraria.
   */
  session: { start: number; end: number } | null;
  currency: string;
  /** Por cuanto divide Yahoo la moneda (100 en Londres, que cotiza en peniques). Los
   *  precios de aqui ya van en la mayor; lo necesitan los ticks, que llegan sin convertir. */
  menor?: number;
  /**
   * El precio es de pre-market o after-hours. Entonces `price` es el ultimo de
   * esas velas, `prevClose` el ultimo cierre OFICIAL, y `session` cubre toda la
   * jornada ampliada (para que cuente como "abierto").
   */
  ext?: boolean;
  /** Si es pre-market o after-hours (solo con `ext`). */
  extFase?: "pre" | "post";
  /**
   * La sesion regular que tapa el precio extendido (solo con `ext`): su hora de cierre
   * y el cierre de la anterior. Con esto se puede volver a ella (`soloRegular`).
   */
  regular?: { at: number; prevClose: number | null };
  /** Nombre de la bolsa segun Yahoo (`fullExchangeName`: "NasdaqGS", "Milan"). */
  exchange?: string | null;
  /** Zona horaria de la bolsa (`exchangeTimezoneName`). Agrupa las bolsas de una ciudad. */
  tz?: string | null;
};

/**
 * Las monedas "menores" de Yahoo: Londres cotiza en peniques, Johannesburgo en centimos y
 * Tel Aviv en agoras. El broker lleva la posicion en libras, asi que el precio se pasa a la
 * mayor en cuanto llega (igual que `notebook/yahoo.py`); si no, la cartera sale por cien.
 */
const MENORES: Record<string, string> = { GBp: "GBP", GBX: "GBP", ZAc: "ZAR", ILA: "ILS" };

export function monedaMayor(moneda: string | null | undefined): { codigo: string | null; entre: number } {
  const mayor = moneda ? MENORES[moneda] : undefined;
  return mayor ? { codigo: mayor, entre: 100 } : { codigo: moneda ?? null, entre: 1 };
}

/** Los precios de un `meta` de Yahoo en la moneda mayor. */
function metaEnMayor(m: MetaYahoo): MetaYahoo {
  const { codigo, entre } = monedaMayor(m.currency);
  if (entre === 1) return m;
  const v = (n?: number) => (n == null ? n : n / entre);
  return {
    ...m,
    currency: codigo ?? undefined,
    regularMarketPrice: v(m.regularMarketPrice),
    chartPreviousClose: v(m.chartPreviousClose),
    ext: m.ext && { ...m.ext, price: m.ext.price / entre },
  };
}

export type QuotesPayload = {
  quotes: Record<string, Quote>;
  /** Unidades de cada divisa por euro. El euro es 1 implicito. */
  fx: Record<string, number>;
  /**
   * El cambio de AYER al cierre (el `chartPreviousClose` del cruce), con el que se
   * convierte el cierre anterior de cada posicion. Es lo que hace ESTATICA la linea
   * "prev. close" del grafico: convertirlo con el cambio de ahora la movia cada vez
   * que se movia el dolar. Opcional: sin el, se usa el de ahora (lo de antes).
   */
  fxPrev?: Record<string, number>;
  /** Epoch en segundos en que el servidor compuso esta respuesta. */
  fetchedAt: number;
};

/** Lo que de la respuesta de Yahoo (`chart.result[0].meta`) interesa aqui. */
export type MetaYahoo = {
  regularMarketPrice?: number;
  regularMarketTime?: number;
  chartPreviousClose?: number;
  currency?: string;
  fullExchangeName?: string;
  exchangeTimezoneName?: string;
  currentTradingPeriod?: {
    pre?: { start?: number; end?: number };
    regular?: { start?: number; end?: number };
    post?: { start?: number; end?: number };
  };
  /** Ultimo precio de pre-market o after-hours (ver `extendida`), o null. */
  ext?: { price: number; at: number; start: number; end: number; fase: "pre" | "post" } | null;
};

/** Lo que de una cotizacion de Yahoo (`v7/finance/quote`) interesa para el pre-market. */
export type CotizacionYahoo = {
  marketState?: string;
  preMarketPrice?: number;
  preMarketTime?: number;
  postMarketPrice?: number;
  postMarketTime?: number;
};

/**
 * El precio de pre-market o after-hours que da la COTIZACION de Yahoo.
 *
 * Es el camino que sirve el dato al momento (las velas del grafico llegan tarde o
 * no llegan): `preMarketPrice` en el estado PRE y `postMarketPrice` en POST. Mismas
 * reglas que `extendida`: solo con la jornada ampliada en curso (las ventanas son
 * las del grafico, `currentTradingPeriod`) y con un precio posterior al ultimo
 * cierre oficial. Cualquier otro estado (REGULAR, CLOSED, fin de semana): null.
 */
export function extDeCotizacion(
  q: CotizacionYahoo | null | undefined,
  meta: MetaYahoo | null | undefined,
  nowSec: number,
): { price: number; at: number; start: number; end: number; fase: "pre" | "post" } | null {
  const tp = meta?.currentTradingPeriod;
  if (!q || !tp?.pre?.start || !tp.post?.end) return null;
  const [precio, hora] =
    q.marketState === "PRE"
      ? [q.preMarketPrice, q.preMarketTime]
      : q.marketState === "POST"
        ? [q.postMarketPrice, q.postMarketTime]
        : [undefined, undefined];
  if (typeof precio !== "number" || !Number.isFinite(precio) || precio <= 0) return null;
  if (typeof hora !== "number" || hora <= (meta?.regularMarketTime ?? 0) || hora > nowSec) return null;
  return { price: precio, at: hora, start: tp.pre.start, end: tp.post.end, fase: q.marketState === "PRE" ? "pre" : "post" };
}

/**
 * El ultimo precio de FUERA de la sesion regular, de la respuesta de Yahoo con
 * `includePrePost=true`.
 *
 * Solo cuenta si AHORA estamos en el pre-market o el after-hours de la jornada
 * vigente (`currentTradingPeriod`) y la vela es de esa misma ventana y posterior
 * al ultimo cierre oficial. Asi no se arrastra un after-hours de ayer, y los
 * fines de semana y festivos no inventan nada: sin velas de la ventana, null.
 * Dentro de la sesion regular manda `regularMarketPrice`, como siempre.
 */
export function extendida(
  res: {
    meta?: MetaYahoo;
    timestamp?: number[];
    indicators?: { quote?: { close?: (number | null)[] }[] };
  } | null,
  nowSec: number,
): { price: number; at: number; start: number; end: number; fase: "pre" | "post" } | null {
  const meta = res?.meta;
  const tp = meta?.currentTradingPeriod;
  const pre = tp?.pre, reg = tp?.regular, post = tp?.post;
  if (!meta || !pre?.start || !reg?.start || !reg?.end || !post?.end) return null;
  const ultimoCierre = meta.regularMarketTime ?? 0;
  let desde: number, hasta: number;
  let fase: "pre" | "post";
  if (nowSec >= pre.start && nowSec < reg.start) [desde, hasta, fase] = [pre.start, reg.start, "pre"];
  else if (nowSec >= reg.end && nowSec < post.end) [desde, hasta, fase] = [reg.end, post.end, "post"];
  else return null;
  const ts = res?.timestamp ?? [];
  const close = res?.indicators?.quote?.[0]?.close ?? [];
  let mejor: { price: number; at: number } | null = null;
  ts.forEach((t, i) => {
    const c = close[i];
    if (typeof c !== "number" || !Number.isFinite(c)) return;
    if (t < desde || t >= hasta || t <= ultimoCierre || t > nowSec) return;
    if (!mejor || t > mejor.at) mejor = { price: c, at: t };
  });
  const m = mejor as { price: number; at: number } | null;
  return m ? { ...m, start: pre.start, end: post.end, fase } : null;
}

/**
 * Compone la respuesta de /api/quotes a partir de lo que dijo Yahoo.
 *
 * Esta es la UNICA implementacion: la usa la ruta (cada 5 s) y la carga de la
 * pagina (para que el primer pintado ya lleve precios). Si cada una la tuviera
 * por su cuenta, diran cosas distintas el dia que una cambie.
 *
 * Todo o nada, como `revalue()`: con media cartera al precio de ahora y media al
 * del ultimo sync el total no es ninguno de los dos, asi que si falta la
 * cotizacion de UNA posicion o el cambio de UNA divisa, devuelve null.
 */
export function armarPayload(args: {
  holdings: { ticker: string; currency: string | null }[];
  metas: (MetaYahoo | null)[];
  currencies: string[];
  fxMetas: (MetaYahoo | null)[];
  nowSec: number;
}): QuotesPayload | null {
  const { holdings, metas, currencies, fxMetas, nowSec } = args;

  const quotes: Record<string, Quote> = {};
  holdings.forEach((p, i) => {
    const crudo = metas[i];
    if (!crudo?.regularMarketPrice) return;
    const m = metaEnMayor(crudo);
    const cierre = m.regularMarketPrice ?? 0;
    const { entre } = monedaMayor(crudo.currency);
    const reg = m.currentTradingPeriod?.regular;
    // Fuera de la sesion regular y con velas de pre-market o after-hours: ese
    // precio es el de ahora, medido contra el ultimo cierre OFICIAL (que es el
    // `regularMarketPrice`), y la jornada ampliada cuenta como abierta.
    const ext = m.ext ?? null;
    quotes[p.ticker] = {
      price: ext ? ext.price : cierre,
      at: ext ? ext.at : (m.regularMarketTime ?? 0),
      prevClose: ext ? cierre : (m.chartPreviousClose ?? null),
      session: ext
        ? { start: ext.start, end: ext.end }
        : reg?.start && reg?.end
          ? { start: reg.start, end: reg.end }
          : null,
      ext: ext ? true : undefined,
      extFase: ext ? ext.fase : undefined,
      regular: ext ? { at: m.regularMarketTime ?? 0, prevClose: m.chartPreviousClose ?? null } : undefined,
      currency: m.currency ?? (p.currency || "EUR").toUpperCase(),
      menor: entre === 1 ? undefined : entre,
      exchange: m.fullExchangeName ?? null,
      tz: m.exchangeTimezoneName ?? null,
    };
  });

  const fx: Record<string, number> = {};
  const fxPrev: Record<string, number> = {};
  currencies.forEach((c, i) => {
    const price = fxMetas[i]?.regularMarketPrice;
    if (price) fx[c] = price;
    const prev = fxMetas[i]?.chartPreviousClose;
    if (prev) fxPrev[c] = prev;
  });

  const completo =
    Object.keys(quotes).length === holdings.length && currencies.every((c) => fx[c]);
  return completo ? { quotes, fx, fxPrev, fetchedAt: nowSec } : null;
}

export type MarketStatus = "live" | "closed";

/**
 * Hay mercado abierto si alguna de tus bolsas lo esta.
 *
 * Con posiciones en Milan y en Nueva York hay tres estados a lo largo del dia
 * — solo Europa, ambas, solo EEUU — pero para la cabecera solo importa si algo
 * se puede mover.
 */
export function marketStatus(
  payload: QuotesPayload | null,
  nowSec: number = Date.now() / 1000,
): MarketStatus {
  if (!payload) return "closed";
  for (const q of Object.values(payload.quotes)) {
    if (q.session && nowSec >= q.session.start && nowSec <= q.session.end) return "live";
  }
  return "closed";
}

/** Fecha y hora de pared de un instante en una zona: lo que marca el reloj de esa bolsa. */
type Pared = { dia: string; semana: number; h: number; m: number; comoUtc: number };

const formatos = new Map<string, Intl.DateTimeFormat>();
function pared(sec: number, tz: string): Pared {
  let f = formatos.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      weekday: "short",
      hourCycle: "h23",
    });
    formatos.set(tz, f);
  }
  const p = Object.fromEntries(f.formatToParts(new Date(sec * 1000)).map((x) => [x.type, x.value]));
  const [y, mo, d, h, mi, s] = [p.year, p.month, p.day, p.hour, p.minute, p.second].map(Number);
  return {
    dia: `${p.year}-${p.month}-${p.day}`,
    semana: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday),
    h,
    m: mi,
    comoUtc: Date.UTC(y, mo - 1, d, h, mi, s) / 1000,
  };
}

/** El instante en que el reloj de `tz` marca `dia` a las h:m (cambios de hora incluidos). */
function instanteDe(dia: string, h: number, m: number, tz: string): number {
  const [y, mo, d] = dia.split("-").map(Number);
  const comoUtc = Date.UTC(y, mo - 1, d, h, m) / 1000;
  let t = comoUtc;
  // Dos pasadas: la segunda corrige si entre medias hay cambio de hora.
  for (let i = 0; i < 2; i++) t = comoUtc - (pared(t, tz).comoUtc - t);
  return t;
}

export type BolsaCerrada = {
  /** "Milan", o la ciudad si en ella hay varias bolsas ("New York": NYSE + Nasdaq). */
  nombre: string;
  /** Las posiciones afectadas, en el orden en que se pidieron. */
  tickers: string[];
};

/**
 * Las bolsas de la cartera que HOY no abren aunque es dia laborable: festivos.
 *
 * Es la explicacion de los ceros de "Day +/-" (ver `revalue()`: quien no opera
 * en la sesion de referencia lleva el dia a cero), y sale del MISMO dato que los
 * produce: la sesion vigente que da Yahoo (`currentTradingPeriod`). Un festivo
 * se ve asi —medido el jueves de Accion de Gracias de 2026—: la sesion vigente
 * de AMZN seguia siendo la del miercoles. Sin calendario escrito a mano: sirve
 * para cualquier bolsa y cualquier festivo, tambien los que no conocemos.
 *
 * Una bolsa se da por cerrada hoy solo si, en SU zona horaria:
 *  - hoy es de lunes a viernes (el fin de semana no merece aviso);
 *  - su sesion vigente es de un dia anterior;
 *  - y ya ha pasado su hora habitual de apertura (la de esa misma sesion). Sin
 *    esto, cada mañana antes de que abra Nueva York pareceria festivo.
 * Y tienen que cumplirlo TODAS sus posiciones: un ticker atascado no cierra una
 * bolsa. Un fondo con el liquidativo de hace dias NO cuenta: su bolsa si tiene
 * sesion hoy (es retraso del precio, no festivo).
 */
export function bolsasCerradasHoy(
  payload: QuotesPayload | null,
  tickers: string[],
  nowSec: number = Date.now() / 1000,
): BolsaCerrada[] {
  if (!payload) return [];
  const nombreDe = nombreDeBolsa(payload);
  const grupos = new Map<string, { tickers: string[]; cerrada: boolean }>();
  for (const t of tickers) {
    const q = payload.quotes[t];
    if (!q?.tz) continue;
    const g = grupos.get(q.tz) ?? { tickers: [], cerrada: true };
    grupos.set(q.tz, g);
    g.tickers.push(t);
    if (!q.session) {
      g.cerrada = false;
      continue;
    }
    const hoy = pared(nowSec, q.tz);
    const sesion = pared(q.session.start, q.tz);
    const laborable = hoy.semana >= 1 && hoy.semana <= 5;
    const yaDebiaAbrir = nowSec >= instanteDe(hoy.dia, sesion.h, sesion.m, q.tz);
    if (!(laborable && sesion.dia < hoy.dia && yaDebiaAbrir)) g.cerrada = false;
  }
  const out: BolsaCerrada[] = [];
  for (const [tz, g] of grupos) {
    if (!g.cerrada) continue;
    out.push({ nombre: nombreDe(tz), tickers: g.tickers });
  }
  return out;
}

/**
 * Como se llama una bolsa en pantalla: "Milan" si en esa zona horaria solo hay
 * una, la ciudad ("New York") si hay varias (NYSE y Nasdaq).
 *
 * El nombre sale de TODA la cartera, no solo de las posiciones que se miran: asi
 * la ficha de Amazon, Overview y el estado del mercado llaman igual a la misma
 * bolsa en vez de "NasdaqGS" en una y "New York" en las otras.
 */
function nombreDeBolsa(payload: QuotesPayload): (tz: string) => string {
  const nombresPorTz = new Map<string, Set<string>>();
  for (const q of Object.values(payload.quotes)) {
    if (!q.tz || !q.exchange) continue;
    const n = nombresPorTz.get(q.tz) ?? new Set<string>();
    n.add(q.exchange);
    nombresPorTz.set(q.tz, n);
  }
  return (tz) => {
    const nombres = nombresPorTz.get(tz) ?? new Set<string>();
    const ciudad = (tz.split("/").pop() ?? tz).replace(/_/g, " ");
    if (nombres.size !== 1) return ciudad;
    const unico = [...nombres][0];
    // Las bolsas de EEUU las da Yahoo con el nombre del MERCADO ("NasdaqGS",
    // "NYSE"), no de la ciudad: con solo acciones del Nasdaq saldria "NasdaqGS
    // closed today". Todas son Nueva York.
    if (tz === "America/New_York" && /^(nasdaq|nyse|bats|cboe)/i.test(unico)) return "New York";
    return unico;
  };
}

export type FaseBolsa = "open" | "pre" | "post" | "closed";

export type EstadoBolsa = {
  nombre: string;
  fase: FaseBolsa;
  /**
   * Segundos hasta que cierra (abierta) o hasta que abre (cerrada, y solo cuando
   * Yahoo ya da la sesion que viene). null si no se sabe: un cierre con la
   * sesion de hoy ya terminada no dice cuando abre la proxima, y adivinarlo
   * exigiria un calendario de festivos a mano.
   */
  enSeg: number | null;
  tickers: string[];
};

/**
 * En que estado esta cada bolsa de la cartera, por la hora de pared de ahora.
 *
 * Sale del mismo dato que todo lo demas (`session` de cada cotizacion, o sea
 * `currentTradingPeriod` de Yahoo): ni horarios ni festivos escritos a mano. Una
 * fila por zona horaria, en el orden en que aparecen los tickers pedidos (que es
 * el de peso en la cartera), asi que la bolsa que mas pesa va la primera.
 *
 * Los fondos no entran: no tienen sesion, tienen liquidativo. Quien llama le pasa
 * solo los tickers que cotizan.
 */
export function estadoBolsas(
  payload: QuotesPayload | null,
  tickers: string[],
  nowSec: number = Date.now() / 1000,
): EstadoBolsa[] {
  if (!payload) return [];
  const nombreDe = nombreDeBolsa(payload);
  const grupos = new Map<string, { fase: FaseBolsa; enSeg: number | null; tickers: string[] }[]>();
  for (const t of tickers) {
    const q = payload.quotes[t];
    if (!q?.tz) continue;
    let fase: FaseBolsa = "closed";
    let enSeg: number | null = null;
    const s = q.session;
    if (s && nowSec < s.start) enSeg = s.start - nowSec;
    else if (s && nowSec <= s.end) {
      fase = q.ext ? (q.extFase ?? "pre") : "open";
      // Con precio extendido la sesion cubre toda la jornada ampliada: su fin no
      // es el cierre de la sesion regular, y hablar de el confundiria.
      enSeg = q.ext ? null : s.end - nowSec;
    }
    const g = grupos.get(q.tz) ?? [];
    g.push({ fase, enSeg, tickers: [t] });
    grupos.set(q.tz, g);
  }
  const prioridad: Record<FaseBolsa, number> = { open: 0, pre: 1, post: 1, closed: 2 };
  const out: EstadoBolsa[] = [];
  for (const [tz, filas] of grupos) {
    // La fase de la bolsa es la mas viva de sus tickers; si todos estan cerrados,
    // lo que falte para la apertura mas proxima.
    const mejor = [...filas].sort((a, b) => prioridad[a.fase] - prioridad[b.fase])[0];
    const enSeg =
      mejor.fase === "closed"
        ? filas.reduce<number | null>(
            (m, f) => (f.enSeg != null && (m == null || f.enSeg < m) ? f.enSeg : m),
            null,
          )
        : mejor.enSeg;
    out.push({
      nombre: nombreDe(tz),
      fase: mejor.fase,
      enSeg,
      tickers: filas.flatMap((f) => f.tickers),
    });
  }
  return out;
}

/**
 * La frase de cabecera: la bolsa abierta que mas pesa; si no hay ninguna, la que
 * esta en pre-market o after-hours; y si todas estan cerradas, la que abre antes.
 */
export function resumenMercado(estados: EstadoBolsa[]): {
  fase: FaseBolsa;
  nombre: string | null;
  enSeg: number | null;
} {
  const viva = estados.find((e) => e.fase === "open") ?? estados.find((e) => e.fase !== "closed");
  if (viva) return { fase: viva.fase, nombre: viva.nombre, enSeg: viva.enSeg };
  const proxima = estados
    .filter((e) => e.enSeg != null)
    .sort((a, b) => (a.enSeg as number) - (b.enSeg as number))[0];
  return { fase: "closed", nombre: proxima?.nombre ?? null, enSeg: proxima?.enSeg ?? null };
}

/** "45m", "2h 10m", "1d 17h". Para lo que falta hasta que una bolsa abre o cierra. */
export function cuentaAtras(seg: number): string {
  const min = Math.max(0, Math.round(seg / 60));
  if (min < 1) return "<1m";
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h < 24) return m ? `${h}h ${m}m` : `${h}h`;
  const d = Math.floor(h / 24);
  const hh = h % 24;
  return hh ? `${d}d ${hh}h` : `${d}d`;
}

/** Inicio, en epoch, del dia UTC de un instante. Ninguna bolsa de la cartera cruza la medianoche UTC. */
function utcDayStart(sec: number): number {
  return Math.floor(sec / 86_400) * 86_400;
}

/** El precio en vivo mas reciente de todos, para decir "a las HH:MM". */
export function lastTickAt(payload: QuotesPayload | null): number | null {
  if (!payload) return null;
  const times = Object.values(payload.quotes).map((q) => q.at).filter(Boolean);
  return times.length ? Math.max(...times) : null;
}

/**
 * Revalora la cartera con los precios en vivo.
 *
 * Devuelve las posiciones ORIGINALES si falta el precio de alguna. Media
 * cartera revalorada y media del ultimo sync da un total que no es ninguno de
 * los dos, y el usuario no tiene forma de saber cual esta mirando — el mismo
 * criterio que usa el notebook al componer la serie intradia.
 *
 * Solo se toca lo que depende del precio. El coste, los dividendos y lo
 * realizado son historia y no cambian entre dos ticks.
 */
export function revalue(
  positions: Position[],
  payload: QuotesPayload | null,
  cashEur: number | null,
): {
  positions: Position[];
  applied: boolean;
  /** Posiciones + efectivo al precio de ahora. */
  totalEur: number | null;
  /**
   * Cambio del dia, calculado contra el `prevClose` del MISMO tick.
   *
   * No contra el ultimo punto de la serie diaria: esa la escribe el sync, que
   * corre a media sesion, asi que restarle daria "lo que se ha movido desde
   * las 10:04", no lo que va del dia. Con prevClose la cifra y el precio que
   * la produce vienen de la misma lectura.
   */
  dayEur: number | null;
} {
  const none = { positions, applied: false, totalEur: null, dayEur: null };
  if (!payload || positions.length === 0) return none;

  const priced = positions.map((p) => {
    const q = payload.quotes[p.ticker];
    if (!q || !p.units) return null;
    const cur = (p.currency || "EUR").toUpperCase();
    const rate = cur === "EUR" ? 1 : payload.fx[cur];
    if (!rate) return null;
    return { p, mkt: (p.units * q.price) / rate };
  });

  if (priced.some((x) => x === null)) return none;

  const rows = priced as { p: Position; mkt: number }[];
  const total = rows.reduce((a, r) => a + r.mkt, 0);

  /**
   * El cambio del dia, por posicion y en total.
   *
   * Se guarda ademas por fila, no solo la suma: la tabla de posiciones ensena
   * "Day +/-" de cada una, y derivarlo alli por su cuenta seria un segundo
   * calculo del mismo dato — la columna podria no sumar su propia cabecera.
   * Aqui se calcula una vez y suma por construccion.
   *
   * `price - prevClose` es el movimiento de la ULTIMA SESION de ese instrumento, y
   * "hoy" no es la ultima sesion de todos. Un martes a las 11:00 Milan lleva dos
   * horas operando y Nueva York no ha abierto: su ultimo precio es el cierre del
   * lunes y su `prevClose` el del viernes, asi que la resta es la subida de AYER.
   * Sumarla a lo que ha hecho Milan hoy dio +439,49 EUR de "Today" cuando lo
   * unico que habia cotizado hoy valia -53,25 EUR.
   *
   * La referencia es el dia de la operacion mas reciente de la cartera. Quien no
   * ha operado ese dia lleva el dia entero a cero: su precio de ahora ES su
   * cierre anterior. El fin de semana todos operaron el viernes y no cambia nada
   * (cada uno ensena el movimiento de la ultima sesion, como un broker).
   */
  /**
   * El cierre anterior se convierte con el cambio de AYER (`fxPrev`) y el precio de
   * ahora con el de AHORA, de modo que el cambio del dia en euros es lo que de
   * verdad ha ganado o perdido la cartera en euros, dolar incluido, como en un
   * broker. Y la base, `totalEur - dayEur`, queda ESTATICA durante el dia: antes se
   * convertia todo con el cambio de ahora y la linea "prev. close" del grafico se
   * movia con cada tick del EUR/USD. Por posicion: `eur = ahora - ayer` y
   * `pct = eur / ayer`, asi cada fila cuadra consigo misma y la suma de las filas es
   * el Today.
   */
  const diaRef = utcDayStart(Math.max(...rows.map(({ p }) => payload.quotes[p.ticker].at)));
  let dayEur: number | null = 0;
  const dayPorTicker: Record<string, { eur: number; pct: number | null }> = {};
  for (const { p, mkt } of rows) {
    const q = payload.quotes[p.ticker];
    const cur = (p.currency || "EUR").toUpperCase();
    const rate = cur === "EUR" ? 1 : payload.fx[cur];
    const ratePrev = cur === "EUR" ? 1 : (payload.fxPrev?.[cur] ?? rate);
    if (!rate || !p.units) {
      dayEur = null;
      break;
    }
    // Quien no ha operado en la sesion de referencia no se ha movido en su moneda:
    // su "ayer" es su precio de ahora. Solo le afecta el cambio.
    const referencia = q.at < diaRef ? q.price : q.prevClose;
    if (referencia == null) {
      dayEur = null;
      break;
    }
    const ayer = (p.units * referencia) / ratePrev;
    const eur = mkt - ayer;
    dayEur += eur;
    dayPorTicker[p.ticker] = { eur, pct: ayer ? (eur / ayer) * 100 : null };
  }

  return {
    applied: true,
    totalEur: total + (cashEur ?? 0),
    dayEur,
    positions: rows.map(({ p, mkt }) => {
      const cost = p.cost_eur ?? 0;
      return {
        ...p,
        price: payload.quotes[p.ticker].price,
        mkt_eur: mkt,
        pnl_eur: cost ? mkt - cost : p.pnl_eur,
        pnl_pct: cost ? ((mkt - cost) / cost) * 100 : p.pnl_pct,
        weight_pct: total ? (mkt / total) * 100 : p.weight_pct,
        day_eur: dayPorTicker[p.ticker]?.eur ?? null,
        day_pct: dayPorTicker[p.ticker]?.pct ?? null,
        // Quien no ha operado hoy: su cierre anterior es su precio de ahora.
        prev_close:
          payload.quotes[p.ticker].at < diaRef
            ? payload.quotes[p.ticker].price
            : payload.quotes[p.ticker].prevClose,
      };
    }),
  };
}

/**
 * El mismo payload sin after-hours: cada precio vuelve al cierre oficial de su bolsa y
 * se mide contra el cierre anterior. Son los precios con los que se manda el aviso del
 * cierre. null si no hay after-hours en curso, o si falta con que volver: a media
 * cartera no.
 */
export function soloRegular(payload: QuotesPayload | null): QuotesPayload | null {
  if (!payload) return null;
  let hay = false;
  const quotes: Record<string, Quote> = {};
  for (const [t, q] of Object.entries(payload.quotes)) {
    if (!q.ext) {
      quotes[t] = q;
      continue;
    }
    if (q.extFase !== "post" || !q.regular || q.prevClose == null) return null;
    hay = true;
    quotes[t] = { ...q, price: q.prevClose, prevClose: q.regular.prevClose, at: q.regular.at, ext: undefined, extFase: undefined };
  }
  return hay ? { ...payload, quotes } : null;
}

export type ParteDelDia = {
  id: string;
  /** El ticker, o null en la fila de una divisa. */
  ticker: string | null;
  nombre: string | null;
  /** La divisa de la fila, o la de la posicion. */
  moneda: string;
  eur: number;
  /** Cuanto se ha movido, sin contar el cambio: el precio en su moneda, o la divisa contra el euro. */
  pct: number | null;
  /** Lo de la posicion CON su parte de divisa: lo que dice su fila en Positions. */
  conDivisa: number;
};

/**
 * De donde sale el cambio del dia: lo que ha puesto el precio de cada posicion y, aparte,
 * lo que ha puesto cada divisa. No es otro calculo del dia: parte el `day_eur` que ya
 * trae cada fila de `revalue()`, asi que las partes suman el Today por construccion.
 *
 * De ayer a hoy una posicion pasa de `u*ayer/fxAyer` a `u*ahora/fxAhora`. La parte de la
 * divisa es la del cierre anterior convertido a los dos cambios; el resto es el precio.
 */
export function partesDelDia(positions: Position[], payload: QuotesPayload | null): ParteDelDia[] {
  if (!payload) return [];
  const partes: ParteDelDia[] = [];
  const divisas = new Map<string, number>();
  for (const p of positions) {
    if (p.day_eur == null || p.prev_close == null || !p.units) return [];
    const moneda = (p.currency || "EUR").toUpperCase();
    let divisa = 0;
    if (moneda !== "EUR") {
      const ahora = payload.fx[moneda];
      const ayer = payload.fxPrev?.[moneda] ?? ahora;
      if (!ahora) return [];
      divisa = p.units * p.prev_close * (1 / ahora - 1 / ayer);
      divisas.set(moneda, (divisas.get(moneda) ?? 0) + divisa);
    }
    partes.push({
      id: `p-${p.ticker}`,
      ticker: p.ticker,
      nombre: p.description ?? null,
      moneda,
      eur: p.day_eur - divisa,
      pct: p.prev_close ? (payload.quotes[p.ticker].price / p.prev_close - 1) * 100 : null,
      conDivisa: p.day_eur,
    });
  }
  for (const [moneda, eur] of divisas) {
    const ahora = payload.fx[moneda];
    const ayer = payload.fxPrev?.[moneda] ?? ahora;
    partes.push({ id: `d-${moneda}`, ticker: null, nombre: null, moneda, eur, pct: (ayer / ahora - 1) * 100, conDivisa: eur });
  }
  return partes.sort((a, b) => b.eur - a.eur);
}

/**
 * Las partes en centimos justos: redondeadas una a una pueden sumar un centimo mas o
 * menos que el total de arriba. La diferencia va a las que mas se dejo el redondeo.
 */
export function aCentimos(partes: ParteDelDia[], total: number): ParteDelDia[] {
  const c = partes.map((p) => Math.round(p.eur * 100));
  const falta = Math.round(total * 100) - c.reduce((a, x) => a + x, 0);
  const signo = Math.sign(falta);
  const orden = partes.map((p, i) => ({ i, resto: (p.eur * 100 - c[i]) * signo })).sort((a, b) => b.resto - a.resto);
  // Mas de un centimo por fila no es redondeo: se deja como esta.
  if (Math.abs(falta) > partes.length) return partes;
  for (let k = 0; k < Math.abs(falta); k++) c[orden[k].i] += signo;
  return partes.map((p, i) => ({ ...p, eur: c[i] / 100 }));
}

/**
 * El cambio del dia de la cartera a partir de `revalue()`: euros, cierre anterior y %.
 * Una sola cuenta para el KPI, el grafico y el aviso del cierre.
 */
export function cambioDelDia(totalEur: number, dayEur: number): { eur: number; base: number; pct: number | null } {
  const base = totalEur - dayEur;
  return { eur: dayEur, base, pct: base > 0 ? (dayEur / base) * 100 : null };
}

/**
 * Las posiciones que se ENSEÑAN, con la misma regla que el total del KPI.
 *
 * Con mercado abierto, las revaloradas. Con la bolsa cerrada manda el sync —el
 * valor, el P&L y el peso se quedan como los dejo— pero "Day +/-" SI sale de las
 * cotizaciones (`price - prevClose` es el movimiento de la ultima sesion), asi
 * que de `live` se toman solo esos tres campos. Antes la tabla usaba `live` a
 * secas y con la bolsa cerrada daba 14.272 en el donut contra 14.133,48 arriba.
 *
 * Una sola implementacion: la tabla del Dashboard y la ficha de una posicion
 * tienen que decir lo mismo de la misma posicion.
 */
export function posicionesAMostrar(
  positions: Position[],
  live: { applied: boolean; positions: Position[] },
  status: MarketStatus,
): Position[] {
  if (!live.applied) return positions;
  if (status === "live") return live.positions;
  const porTicker = new Map(live.positions.map((q) => [q.ticker, q]));
  return positions.map((p) => {
    const q = porTicker.get(p.ticker);
    return q ? { ...p, day_eur: q.day_eur, day_pct: q.day_pct, prev_close: q.prev_close } : p;
  });
}

/**
 * Lo que se ha movido la cartera SOLO por el pre-market o el after-hours, en euros:
 * titulos x (precio de ahora - ultimo cierre oficial) de las posiciones con precio
 * extendido. null si ninguna lo tiene. Es la parte del "Today" que no es sesion
 * regular, y lo que enseña la etiqueta junto al grafico limpio.
 */
export function movimientoExtendido(
  positions: Position[],
  payload: QuotesPayload | null,
): { eur: number; fase: "pre" | "post" } | null {
  if (!payload) return null;
  let eur = 0;
  let fase: "pre" | "post" | null = null;
  for (const p of positions) {
    const q = payload.quotes[p.ticker];
    if (!q?.ext || q.prevClose == null || !p.units) continue;
    const cur = (p.currency || "EUR").toUpperCase();
    const rate = cur === "EUR" ? 1 : payload.fx[cur];
    if (!rate) return null;
    eur += (p.units * (q.price - q.prevClose)) / rate;
    fase = fase ?? q.extFase ?? "pre";
  }
  return fase ? { eur, fase } : null;
}
