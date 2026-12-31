import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { CLAVE_VALIDA, elegirNoticias, SIMBOLO_VALIDO, type Noticia, type NoticiaYahoo } from "@/lib/noticias";

/**
 * Las noticias de las posiciones: `?s=AMZN,NVDA,...` en orden de peso.
 *
 * Los simbolos los manda el cliente (son los `yf_symbol` que ya tiene, resueltos
 * por el notebook), validados y como mucho 12. Una llamada a Yahoo por simbolo,
 * en paralelo, con cache de 10 minutos: una noticia no cambia cada 5 segundos y
 * esto no debe sumar llamadas al sondeo de precios. Si Yahoo falla para un
 * simbolo, ese se queda sin noticias y el resto sigue.
 */
const CACHE_MS = 10 * 60_000;
const MAX_SIMBOLOS = 12;
const cache = new Map<string, { at: number; news: NoticiaYahoo[] }>();

async function noticiasDe(simbolo: string): Promise<NoticiaYahoo[]> {
  const c = cache.get(simbolo);
  if (c && Date.now() - c.at < CACHE_MS) return c.news;
  try {
    const url = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(simbolo)}&newsCount=8&quotesCount=0&enableFuzzyQuery=false`;
    const r = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; alpha-tracker)" },
      signal: AbortSignal.timeout(4_000),
      cache: "no-store",
    });
    if (!r.ok) return c?.news ?? [];
    const j = (await r.json()) as { news?: NoticiaYahoo[] };
    const news = Array.isArray(j.news) ? j.news : [];
    cache.set(simbolo, { at: Date.now(), news });
    return news;
  } catch {
    return c?.news ?? [];
  }
}

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  // `s` = simbolos en orden de peso; `k` = la palabra del nombre de cada uno, en el
  // mismo orden (vacia si no hay), para reconocerla en los titulares.
  const params = request.nextUrl.searchParams;
  const crudos = (params.get("s") ?? "").split(",");
  const claves = (params.get("k") ?? "").split(",");
  const vistos = new Set<string>();
  const pedidos: { simbolo: string; clave: string | null }[] = [];
  crudos.forEach((c, i) => {
    const simbolo = c.trim().toUpperCase();
    if (!SIMBOLO_VALIDO.test(simbolo) || vistos.has(simbolo) || pedidos.length >= MAX_SIMBOLOS) return;
    vistos.add(simbolo);
    const k = (claves[i] ?? "").trim();
    pedidos.push({ simbolo, clave: CLAVE_VALIDA.test(k) ? k : null });
  });
  if (pedidos.length === 0) return new NextResponse(null, { status: 204 });

  const listas = await Promise.all(pedidos.map((p) => noticiasDe(p.simbolo)));
  const noticias: Noticia[] = elegirNoticias(pedidos.map((p, i) => ({ ...p, news: listas[i] })));
  return NextResponse.json(
    { noticias, fetchedAt: Math.floor(Date.now() / 1000) },
    { headers: { "Cache-Control": "private, max-age=300" } },
  );
}
