import { createClient } from "@/lib/supabase/server";
import {
  armarPayload,
  extDeCotizacion,
  extendida,
  type CotizacionYahoo,
  type MetaYahoo,
  type QuotesPayload,
} from "@/lib/market";

/**
 * Precios en vivo, del lado del servidor. Una sola implementacion para los dos
 * sitios que los piden:
 *
 *  - `/api/quotes`, que el navegador sondea cada 5 s con el mercado abierto;
 *  - la carga de la pagina (`cotizacionesIniciales`), para que el PRIMER pintado
 *    ya lleve el dato definitivo. Sin eso la pagina pintaba con el valor del
 *    ultimo sync, llegaban los precios medio segundo despues y todo se volvia a
 *    dibujar: la linea dos veces y las cifras contando hacia un numero que luego
 *    cambiaba.
 *
 * El notebook sigue siendo el motor: aqui no se calcula nada, solo se trae el
 * ultimo precio y el tipo de cambio. El simbolo de Yahoo viene de
 * `positions.yf_symbol`, resuelto por el notebook; reimplementar ese mapeo aqui
 * daria dos instrumentos distintos para el mismo ticker.
 */

const YF = "https://query1.finance.yahoo.com/v8/finance/chart";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)";

/**
 * Cache de proceso, 4 s: por debajo del sondeo de 5 s del cliente, para que cada
 * vuelta de UNA pestana llegue a Yahoo. Varias pestanas sondeando a la vez
 * multiplicarian las llamadas desde la misma IP de Vercel, que es la forma
 * rapida de comerse un 429 y quedarse sin precios para todos.
 */
const CACHE_MS = 4_000;
/** Cuanto se puede servir una lectura vieja cuando Yahoo falla. */
const STALE_MS = 5 * 60_000;
const cache = new Map<string, { at: number; payload: QuotesPayload }>();
/**
 * Peticiones a Yahoo en curso, por usuario. Con las cuatro carteras precargadas
 * (`Link prefetch` en las pestañas) llegan varias cargas de pagina a la vez: sin
 * esto cada una iria a Yahoo por su cuenta, que son decenas de llamadas juntas
 * desde la misma IP de Vercel y la forma rapida de comerse un 429. Las que
 * lleguen mientras hay una en vuelo esperan a esa.
 */
const enVuelo = new Map<string, Promise<ResultadoCotizaciones>>();

export type ResultadoCotizaciones =
  | { estado: "ok"; payload: QuotesPayload }
  /** Ninguna posicion tiene `yf_symbol` aun (el sync que lo introduce no ha corrido). */
  | { estado: "sin-posiciones" }
  /** Falta la cotizacion de alguna posicion y no hay lectura reciente que servir. */
  | { estado: "incompleto" };

async function fetchMeta(symbol: string): Promise<MetaYahoo | null> {
  try {
    // includePrePost: las velas de pre-market y after-hours, para valorar tambien
    // con el mercado cerrado (ver `extendida`).
    const r = await fetch(`${YF}/${encodeURIComponent(symbol)}?interval=1m&range=1d&includePrePost=true`, {
      headers: { "User-Agent": UA },
      cache: "no-store",
    });
    if (!r.ok) return null;
    const j = await r.json();
    const res = j?.chart?.result?.[0];
    return res?.meta ? { ...res.meta, ext: extendida(res, Date.now() / 1000) } : null;
  } catch {
    return null;
  }
}

/**
 * La cotizacion de Yahoo (`v7/finance/quote`) trae `preMarketPrice` y
 * `postMarketPrice` al momento, de TODOS los simbolos en UNA llamada. Pide una
 * cookie y un "crumb": se obtienen una vez y se reutilizan media hora. Es un
 * anadido: si falla (Yahoo cambia algo, 401, red), devuelve vacio y los precios
 * siguen saliendo del grafico, como antes. Nunca lanza.
 */
type SesionYahoo = { cookie: string; crumb: string; at: number } | null;
let sesionYahoo: SesionYahoo = null;
let sesionEnVuelo: Promise<SesionYahoo> | null = null;
const SESION_MS = 30 * 60_000;

async function obtenerSesion(): Promise<SesionYahoo> {
  if (sesionYahoo && Date.now() - sesionYahoo.at < SESION_MS) return sesionYahoo;
  sesionEnVuelo ??= (async () => {
    try {
      const a = await fetch("https://fc.yahoo.com", {
        headers: { "User-Agent": UA },
        redirect: "manual",
        cache: "no-store",
        signal: AbortSignal.timeout(4_000),
      });
      const cookie = (a.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
      if (!cookie) return null;
      const b = await fetch("https://query1.finance.yahoo.com/v1/test/getcrumb", {
        headers: { "User-Agent": UA, Cookie: cookie },
        cache: "no-store",
        signal: AbortSignal.timeout(4_000),
      });
      const crumb = b.ok ? (await b.text()).trim() : "";
      if (!crumb || crumb.includes("<")) return null;
      return (sesionYahoo = { cookie, crumb, at: Date.now() });
    } catch {
      return null;
    }
  })().finally(() => {
    sesionEnVuelo = null;
  });
  return sesionEnVuelo;
}

async function cotizacionesExtendidas(
  simbolos: string[],
  reintento = true,
): Promise<Map<string, CotizacionYahoo>> {
  const out = new Map<string, CotizacionYahoo>();
  try {
    const s = await obtenerSesion();
    if (!s) return out;
    const url = `https://query1.finance.yahoo.com/v7/finance/quote?symbols=${encodeURIComponent(
      simbolos.join(","),
    )}&crumb=${encodeURIComponent(s.crumb)}`;
    const r = await fetch(url, {
      headers: { "User-Agent": UA, Cookie: s.cookie },
      cache: "no-store",
      signal: AbortSignal.timeout(4_000),
    });
    if ((r.status === 401 || r.status === 403) && reintento) {
      sesionYahoo = null; // el crumb caduco: uno nuevo y una vez mas
      return cotizacionesExtendidas(simbolos, false);
    }
    if (!r.ok) return out;
    const lista = (await r.json())?.quoteResponse?.result ?? [];
    for (const q of lista) if (q?.symbol) out.set(q.symbol, q as CotizacionYahoo);
  } catch {
    /* sin pre-market esta vez */
  }
  return out;
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

export async function cargarCotizaciones(
  supabase: Supabase,
  userId: string,
): Promise<ResultadoCotizaciones> {
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < CACHE_MS) return { estado: "ok", payload: hit.payload };

  const previa = enVuelo.get(userId);
  if (previa) return previa;
  const nueva = traerCotizaciones(supabase, userId).finally(() => enVuelo.delete(userId));
  enVuelo.set(userId, nueva);
  return nueva;
}

/** Lo que cotiza de la cartera y sus divisas. */
async function carteraCotizable(supabase: Supabase, userId: string) {
  const { data: rows } = await supabase
    .from("positions")
    .select("ticker, yf_symbol, currency, units")
    .eq("user_id", userId)
    // Solo la vista agregada: sin esto vendrian las filas de cada cuenta
    // ademas de las fusionadas, y SOFI se revaloraria tres veces.
    .eq("account_id", "ALL");

  const holdings = (rows ?? []).filter((p) => p.yf_symbol && (p.units ?? 0) > 0);
  const currencies = [
    ...new Set(holdings.map((p) => (p.currency || "EUR").toUpperCase())),
  ].filter((c) => c !== "EUR");
  return { holdings, currencies };
}

/**
 * Los precios de la SESION REGULAR, sin pre-market ni after-hours, para los avisos del
 * movil. A las 22:15 el "Today" de la app ya mide el after-hours contra el cierre
 * oficial; el aviso del cierre habla de la sesion que acaba de terminar. Sin cache ni
 * lectura vieja de respaldo: un aviso no se corrige, asi que o el dato es de ahora o no
 * se manda. Devuelve ademas el S&P 500, para comparar.
 */
export async function cotizacionesOficiales(
  supabase: Supabase,
  userId: string,
): Promise<{ payload: QuotesPayload; sp500: MetaYahoo | null } | null> {
  const { holdings, currencies } = await carteraCotizable(supabase, userId);
  if (holdings.length === 0) return null;
  const [metas, fxMetas, sp500] = await Promise.all([
    Promise.all(holdings.map((p) => fetchMeta(p.yf_symbol as string))),
    Promise.all(currencies.map((c) => fetchMeta(`EUR${c}=X`))),
    fetchMeta("^GSPC"),
  ]);
  const payload = armarPayload({
    holdings,
    metas: metas.map((m) => (m ? { ...m, ext: null } : m)),
    currencies,
    fxMetas,
    nowSec: Date.now() / 1000,
  });
  return payload ? { payload, sp500 } : null;
}

async function traerCotizaciones(
  supabase: Supabase,
  userId: string,
): Promise<ResultadoCotizaciones> {
  const { holdings, currencies } = await carteraCotizable(supabase, userId);
  if (holdings.length === 0) return { estado: "sin-posiciones" };

  const [metasGrafico, fxMetas, extQ] = await Promise.all([
    Promise.all(holdings.map((p) => fetchMeta(p.yf_symbol as string))),
    Promise.all(currencies.map((c) => fetchMeta(`EUR${c}=X`))),
    cotizacionesExtendidas(holdings.map((p) => p.yf_symbol as string)),
  ]);
  // El pre-market o after-hours de la cotizacion manda sobre el de las velas del
  // grafico, que Yahoo publica tarde o no publica.
  const ahora = Date.now() / 1000;
  const metas = metasGrafico.map((m, i) => {
    if (!m) return m;
    const e = extDeCotizacion(extQ.get(holdings[i].yf_symbol as string), m, ahora);
    return e ? { ...m, ext: e } : m;
  });

  const payload = armarPayload({
    holdings,
    metas,
    currencies,
    fxMetas,
    nowSec: Date.now() / 1000,
  });

  if (!payload) {
    // Un fallo puntual de Yahoo no debe hacer que la cartera salte a los numeros
    // del ultimo sync y vuelva un momento despues. Si hay una lectura reciente,
    // se sirve esa: vieja de segundos es mejor que un parpadeo.
    const last = cache.get(userId);
    if (last && Date.now() - last.at < STALE_MS) return { estado: "ok", payload: last.payload };
    return { estado: "incompleto" };
  }

  cache.set(userId, { at: Date.now(), payload });
  return { estado: "ok", payload };
}

/**
 * Los precios para el primer pintado, o null si no llegan a tiempo.
 *
 * Nunca lanza y nunca espera mas de `timeoutMs`: es una MEJORA del primer
 * pintado, no una dependencia. Si Yahoo esta lento o caido la pagina sale igual,
 * con el comportamiento de siempre (el cliente pide los precios y las cifras
 * esperan a que lleguen, con tope).
 */
export async function cotizacionesIniciales(timeoutMs = 1_200): Promise<QuotesPayload | null> {
  const cargar = async (): Promise<QuotesPayload | null> => {
    try {
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return null;
      const r = await cargarCotizaciones(supabase, user.id);
      return r.estado === "ok" ? r.payload : null;
    } catch {
      return null;
    }
  };
  return Promise.race([
    cargar(),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
  ]);
}
