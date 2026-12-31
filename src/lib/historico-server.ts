import { type Point } from "@/lib/calc";
import { barrasDeYahoo } from "@/lib/indices";
import { monedaMayor } from "@/lib/market";
import {
  type Historico,
  alinearTasas,
  compactarAntiguo,
  maximoHistorico,
  puntosDeBarras,
} from "@/lib/historico";

/**
 * El historico diario COMPLETO de un simbolo de Yahoo, para la ficha de una
 * posicion, y —si no cotiza en euros— el de su cambio contra el euro.
 *
 * Con `range=max` Yahoo baja la resolucion a velas semanales o mensuales (355
 * puntos para 29 años de Amazon); pidiendo el intervalo con fechas explicitas da
 * todas las sesiones (7.430). Se piden esas y la ficha decide cuantas dibuja.
 *
 * Nunca lanza: sin historico la ficha sale igual, sin grafico; sin cambio, solo en
 * la moneda del instrumento.
 */

const YF = "https://query1.finance.yahoo.com/v8/finance/chart";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)";

/** Un cierre diario no cambia en minutos; la sesion en curso la pone la cotizacion en vivo. */
const CACHE_MS = 15 * 60_000;
const cache = new Map<string, { at: number; h: Historico }>();
const enVuelo = new Map<string, Promise<Historico | null>>();

async function chart(symbol: string, period1: number): Promise<{ res: unknown; meta: Record<string, unknown> } | null> {
  try {
    const hasta = Math.floor(Date.now() / 1000);
    const r = await fetch(`${YF}/${encodeURIComponent(symbol)}?interval=1d&period1=${period1}&period2=${hasta}`, {
      headers: { "User-Agent": UA },
      cache: "no-store",
      signal: AbortSignal.timeout(6_000),
    });
    if (!r.ok) return null;
    const res = (await r.json())?.chart?.result?.[0];
    return res ? { res, meta: (res.meta ?? {}) as Record<string, unknown> } : null;
  } catch {
    return null;
  }
}

/** Cuantas unidades de `moneda` vale un euro cada dia (EURUSD=X), en el dia de Londres. */
async function tasas(moneda: string): Promise<Point[] | null> {
  const codigo = moneda.toUpperCase();
  if (codigo === "EUR") return null;
  const r = await chart(`EUR${codigo}=X`, 0);
  const barras = r ? barrasDeYahoo(r.res) : null;
  if (!r || !barras) return null;
  const tz = (r.meta.exchangeTimezoneName as string | undefined) ?? "Europe/London";
  // 6 decimales: un cambio se publica con 4 o 5 y redondear a 4 movia el ultimo.
  return puntosDeBarras(barras, tz, 6).map((p) => ({ date: p.date, value: p.value }));
}

async function traer(symbol: string, monedaPosicion: string | null): Promise<Historico | null> {
  // El cambio se pide A LA VEZ que el precio, con la moneda de la posicion como
  // pista; si Yahoo cotiza el instrumento en otra, se repite.
  const pista = (monedaPosicion ?? "EUR").toUpperCase();
  const [r, tasasPista] = await Promise.all([
    chart(symbol, 0),
    pista !== "EUR" ? tasas(pista) : Promise.resolve(null),
  ]);
  const barras = r ? barrasDeYahoo(r.res) : null;
  if (!r || !barras) return null;
  const meta = r.meta;
  // Londres viene en peniques: aqui dentro, y en la ficha, solo hay libras.
  const { codigo: moneda, entre } = monedaMayor(meta.currency as string | undefined);
  const diarios = puntosDeBarras(
    barras.map(([t, c]): [number, number] => [t, c / entre]),
    (meta.exchangeTimezoneName as string | undefined) ?? null,
  );
  // Diario en los ultimos 6 años (5Y abre en el cierre ANTERIOR a la ventana, y
  // un margen de un año cubre cualquier fecha de inicio); antes, semanal.
  const desde = new Date(Date.now() - 6 * 365.25 * 86_400_000).toISOString().slice(0, 10);
  const puntos = compactarAntiguo(diarios, desde);

  let fx: (number | null)[] | null = null;
  let maximoEur: Point | null = null;
  if (moneda && moneda.toUpperCase() !== "EUR") {
    const t = moneda.toUpperCase() === pista ? tasasPista : await tasas(moneda);
    if (t && t.length) {
      fx = alinearTasas(puntos, t);
      // El maximo en euros sobre la serie diaria COMPLETA, cada cierre a su cambio.
      const tDiarias = alinearTasas(diarios, t);
      diarios.forEach((p, i) => {
        const tasa = tDiarias[i];
        if (tasa == null) return;
        const v = p.value / tasa;
        if (!maximoEur || v > maximoEur.value) maximoEur = { date: p.date, value: v };
      });
    }
  }

  const h: Historico = {
    puntos,
    maximo: maximoHistorico(diarios),
    fx,
    maximoEur,
    moneda,
    nombre: ((meta.longName ?? meta.shortName) as string | undefined) ?? null,
    bolsa: (meta.fullExchangeName as string | undefined) ?? null,
    tipo: (meta.instrumentType as string | undefined) ?? null,
  };
  cache.set(symbol, { at: Date.now(), h });
  return h;
}

export async function cargarHistorico(
  symbol: string,
  monedaPosicion: string | null = null,
): Promise<Historico | null> {
  const hit = cache.get(symbol);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.h;
  const previa = enVuelo.get(symbol);
  if (previa) return previa;
  const nueva = traer(symbol, monedaPosicion)
    .catch(() => null)
    .finally(() => enVuelo.delete(symbol));
  enVuelo.set(symbol, nueva);
  // Si Yahoo falla, una lectura vieja es mejor que una ficha sin grafico.
  return (await nueva) ?? hit?.h ?? null;
}
