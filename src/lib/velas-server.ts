import { createClient } from "@/lib/supabase/server";
import { periodoDe, velasExtendidas, velasRegulares, type BarsPayload, type PeriodoSesion } from "@/lib/intraday";
import { monedaMayor } from "@/lib/market";

/**
 * Las velas de hoy de las posiciones abiertas, del lado del servidor. Una sola
 * implementacion para los dos sitios que las piden:
 *
 *  - `/api/intraday`, que el navegador sondea cada minuto con mercado abierto;
 *  - la carga de la pagina (`velasIniciales`), para que el PRIMER pintado ya
 *    lleve la curva definitiva. Sin eso la pagina salia con las velas guardadas
 *    del sync y, al llegar las de Yahoo, la curva cambiaba entera: "empieza
 *    haciendo una forma y despues cambia por completo".
 *
 * No se calcula nada: solo se traen las velas de 5 minutos (con pre-market y
 * after-hours) y el cliente compone `unidades x precio` con ellas (`buildCurve`).
 * Devuelve las de la vista agregada (`account_id = 'ALL'`), un superconjunto de
 * cualquier cuenta.
 */

const YF = "https://query1.finance.yahoo.com/v8/finance/chart";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)";

/** Por debajo del sondeo de 60s del cliente: una pestaña = una vuelta a Yahoo. */
const CACHE_MS = 55_000;
/** Cuanto se puede servir una lectura vieja cuando Yahoo falla. */
const STALE_MS = 10 * 60_000;
const cache = new Map<string, { at: number; payload: BarsPayload }>();

type Velas = { reg: [number, number][]; ext: [number, number][]; periodo: PeriodoSesion | null };

async function fetchBars(symbol: string): Promise<Velas | null> {
  try {
    // 2d: ademas de hoy trae la sesion anterior, de donde sale su after-hours.
    const r = await fetch(`${YF}/${encodeURIComponent(symbol)}?interval=5m&range=2d&includePrePost=true`, {
      headers: { "User-Agent": UA },
      cache: "no-store",
    });
    if (!r.ok) return null;
    const res = (await r.json())?.chart?.result?.[0];
    // `bars` solo lleva la sesion regular (el 1D de escritorio); lo de fuera va
    // aparte, para la curva movil.
    const { entre } = monedaMayor(res?.meta?.currency);
    const enMayor = (v: [number, number][]) => (entre === 1 ? v : v.map(([t, p]): [number, number] => [t, p / entre]));
    return { reg: enMayor(velasRegulares(res)), ext: enMayor(velasExtendidas(res)), periodo: periodoDe(res) };
  } catch {
    return null;
  }
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type ResultadoVelas =
  | { estado: "ok"; payload: BarsPayload }
  /** Sin posiciones con simbolo de Yahoo. */
  | { estado: "vacio" }
  /** Yahoo no contesto para alguna posicion y no hay lectura reciente que servir. */
  | { estado: "incompleto" };

export async function cargarVelas(supabase: Supabase, userId: string): Promise<ResultadoVelas> {
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < CACHE_MS) return { estado: "ok", payload: hit.payload };

  const { data: rows } = await supabase
    .from("positions")
    .select("ticker, yf_symbol, units")
    .eq("user_id", userId)
    .eq("account_id", "ALL");

  const holdings = (rows ?? []).filter((p) => p.yf_symbol && (p.units ?? 0) > 0);
  if (holdings.length === 0) return { estado: "vacio" };

  const results = await Promise.all(holdings.map((p) => fetchBars(p.yf_symbol as string)));

  const bars: Record<string, [number, number][]> = {};
  const ext: Record<string, [number, number][]> = {};
  const periodo: Record<string, PeriodoSesion> = {};
  let fallo = false;
  holdings.forEach((p, i) => {
    // Un fondo sin velas intradia devuelve lista vacia y es normal. Lo que no lo
    // es: que Yahoo no conteste (null).
    const v = results[i];
    if (v === null) {
      fallo = true;
      return;
    }
    bars[p.ticker] = v.reg;
    ext[p.ticker] = v.ext;
    if (v.periodo) periodo[p.ticker] = v.periodo;
  });

  if (fallo) {
    const last = cache.get(userId);
    if (last && Date.now() - last.at < STALE_MS) return { estado: "ok", payload: last.payload };
    return { estado: "incompleto" };
  }

  const payload: BarsPayload = { bars, ext, periodo, fetchedAt: Date.now() / 1000 };
  cache.set(userId, { at: Date.now(), payload });
  return { estado: "ok", payload };
}

/** Las velas para el primer pintado, o null si no llegan a tiempo. Nunca lanza. */
export async function velasIniciales(timeoutMs = 1_200): Promise<BarsPayload | null> {
  const cargar = async (): Promise<BarsPayload | null> => {
    try {
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return null;
      const r = await cargarVelas(supabase, user.id);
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
