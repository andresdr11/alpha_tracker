import { armarTira, SIMBOLOS_TIRA, type TiraPayload } from "@/lib/tira";
import type { MetaYahoo } from "@/lib/market";

/**
 * Los indices de la tira, del lado del servidor. Una sola implementacion para los
 * dos sitios que los piden: `/api/tira` (el navegador la sondea) y la carga de la
 * pagina (`tiraInicial`), para que el PRIMER pintado ya lleve la tira puesta y no
 * aparezca empujando todo hacia abajo medio segundo despues.
 *
 * Son datos de mercado, iguales para todos los usuarios: una sola cache de proceso
 * y una sola vuelta a Yahoo aunque lleguen varias pestañas a la vez.
 */

const YF = "https://query1.finance.yahoo.com/v8/finance/chart";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)";

/** Por debajo del sondeo de 5 s del cliente con mercado abierto. */
const CACHE_MS = 4_000;
let cache: { at: number; payload: TiraPayload | null } | null = null;
let enVuelo: Promise<TiraPayload | null> | null = null;

async function fetchMeta(symbol: string): Promise<MetaYahoo | null> {
  try {
    const r = await fetch(`${YF}/${encodeURIComponent(symbol)}?interval=1m&range=1d`, {
      headers: { "User-Agent": UA },
      cache: "no-store",
      signal: AbortSignal.timeout(4_000),
    });
    if (!r.ok) return null;
    return (await r.json())?.chart?.result?.[0]?.meta ?? null;
  } catch {
    return null;
  }
}

async function traer(): Promise<TiraPayload | null> {
  const metas = await Promise.all(SIMBOLOS_TIRA.map(fetchMeta));
  const porSimbolo: Record<string, MetaYahoo | null> = {};
  SIMBOLOS_TIRA.forEach((s, i) => (porSimbolo[s] = metas[i]));
  return armarTira(porSimbolo, Date.now() / 1000);
}

/** La tira, de la cache si es reciente. Nunca lanza: sin Yahoo, null. */
export async function cargarTira(): Promise<TiraPayload | null> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.payload;
  enVuelo ??= traer()
    .catch(() => null)
    .finally(() => {
      enVuelo = null;
    });
  const payload = await enVuelo;
  // Una lectura que falla no pisa una buena reciente: vieja de segundos es mejor
  // que una tira que desaparece y vuelve.
  if (payload || !cache) cache = { at: Date.now(), payload };
  return payload ?? cache.payload;
}

/**
 * La tira para el primer pintado, o null si no llega a tiempo. Una MEJORA, no una
 * dependencia: nunca espera mas de `timeoutMs` y la pagina sale igual sin ella.
 */
export async function tiraInicial(timeoutMs = 1_200): Promise<TiraPayload | null> {
  return Promise.race([
    cargarTira().catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
  ]);
}
