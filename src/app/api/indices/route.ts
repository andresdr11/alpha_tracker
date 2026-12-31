import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  type Barras,
  type IndiceId,
  type IndicesPayload,
  SIMBOLOS_INDICE,
  barrasDeYahoo,
} from "@/lib/indices";

/**
 * Los cierres diarios del ultimo mes de cada indice de comparacion, con la sesion
 * en curso. El cliente los usa para poner al dia el indice que guardo el sync
 * (`indiceAlDia`); aqui no se calcula nada.
 *
 * Son datos de mercado, iguales para todos los usuarios: una sola cache.
 */

const YF = "https://query1.finance.yahoo.com/v8/finance/chart";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)";

/** Por debajo del sondeo de 60s del cliente. */
const CACHE_MS = 55_000;
let cache: { at: number; payload: IndicesPayload } | null = null;
let enVuelo: Promise<IndicesPayload> | null = null;

async function fetchBarras(symbol: string): Promise<Barras | null> {
  try {
    const r = await fetch(`${YF}/${encodeURIComponent(symbol)}?interval=1d&range=1mo`, {
      headers: { "User-Agent": UA },
      cache: "no-store",
    });
    if (!r.ok) return null;
    return barrasDeYahoo((await r.json())?.chart?.result?.[0]);
  } catch {
    return null;
  }
}

async function cargar(): Promise<IndicesPayload> {
  const ids = Object.keys(SIMBOLOS_INDICE) as IndiceId[];
  const res = await Promise.all(ids.map((id) => fetchBarras(SIMBOLOS_INDICE[id])));
  const barras: IndicesPayload["barras"] = {};
  // Cada indice va por su cuenta: si uno no contesta, ese se queda con lo del
  // sync (y su chip lo dira), los demas se ponen al dia. Sin reciclar una lectura
  // vieja: `fetchedAt` es de ahora y la haria pasar por actual.
  ids.forEach((id, i) => {
    const b = res[i];
    if (b) barras[id] = b;
  });
  return { barras, fetchedAt: Date.now() / 1000 };
}

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  if (!cache || Date.now() - cache.at >= CACHE_MS) {
    // Varias pestañas a la vez: una sola vuelta a Yahoo.
    enVuelo ??= cargar().finally(() => {
      enVuelo = null;
    });
    const payload = await enVuelo;
    cache = { at: Date.now(), payload };
  }
  return NextResponse.json(cache.payload, { headers: { "Cache-Control": "no-store" } });
}
