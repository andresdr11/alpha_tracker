// Solo `import type`: lo ejecutan tambien las pruebas con Node a secas. Los formatos
// de `calc.ts` llegan de fuera (`Formato`) por lo mismo.
import type { Position } from "./data";
import type { QuotesPayload } from "./market";

/**
 * Que merece un aviso en el movil y que dice. Puro: ni red, ni base de datos, ni reloj.
 *
 * No calcula nada de la cartera: el cambio del dia, el de cada posicion y el total
 * llegan hechos de `revalue()`, la misma cuenta que pinta la app. Aqui solo se decide
 * si se avisa, y se escribe la frase. El reparto (guardar, no repetir, enviar) vive en
 * `avisos-server.ts`.
 */

export type TipoAviso = "cierre" | "movimiento" | "hito" | "dividendo" | "sync";

export const UMBRALES = [3, 5, 10] as const;

export type Ajustes = {
  cierre: boolean;
  movimientos: boolean;
  /** % que tiene que moverse una posicion en el dia. */
  umbral: number;
  hitos: boolean;
  dividendos: boolean;
  sync: boolean;
  /** Los euros en la pantalla bloqueada los ve cualquiera: apagados de fabrica. */
  importes: boolean;
};

export const AJUSTES_INICIALES: Ajustes = {
  cierre: true,
  movimientos: true,
  umbral: 5,
  hitos: true,
  dividendos: true,
  sync: true,
  importes: false,
};

export type Aviso = {
  /** Identifica el aviso: no se guarda (ni se manda) dos veces la misma. */
  clave: string;
  tipo: TipoAviso;
  titulo: string;
  cuerpo: string;
  url: string;
  /** De que habla (tickers, movimientos), para no volver a contarlo en otro aviso. */
  refs: string[];
};

export type Formato = {
  pct: (n: number) => string;
  eur: (n: number) => string;
  signedEur: (n: number) => string;
  nombre: (p: { ticker: string; description?: string | null }) => string;
};

/** Con mas al dia se acaban silenciando todos; el resto lo cuenta el cierre. */
export const MAX_MOVIMIENTOS_DIA = 2;
/** Margen tras el cierre para que Yahoo publique el precio oficial. */
const TRAS_CIERRE = 10 * 60;
/** Pasado esto, el resumen del dia ya no es noticia (el vigilante estuvo parado). */
const CIERRE_CADUCA = 3 * 3600;
/** Dos syncs programados perdidos (van cada 6 h). Un fallo suelto se arregla solo. */
const SYNC_CAIDO = 12 * 3600;
/** Con posiciones mas viejas que esto no se avisa de precios: el total no seria el real. */
const POSICIONES_VIEJAS = 36 * 3600;

export function limpiarAjustes(x: unknown): Ajustes {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const si = (k: keyof Ajustes) => (typeof o[k] === "boolean" ? (o[k] as boolean) : (AJUSTES_INICIALES[k] as boolean));
  const u = Number(o.umbral);
  return {
    cierre: si("cierre"),
    movimientos: si("movimientos"),
    umbral: (UMBRALES as readonly number[]).includes(u) ? u : AJUSTES_INICIALES.umbral,
    hitos: si("hitos"),
    dividendos: si("dividendos"),
    sync: si("sync"),
    importes: si("importes"),
  };
}

/** Dia (YYYY-MM-DD) y hora de pared de un instante en la zona de quien recibe. */
export function relojEn(sec: number, tz: string): { dia: string; hora: number } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(sec * 1000))
      .map((x) => [x.type, x.value]),
  );
  return { dia: `${p.year}-${p.month}-${p.day}`, hora: Number(p.hour) };
}

/** De 8:00 a 23:00, hora de quien recibe. */
export function enHorario(sec: number, tz: string): boolean {
  const { hora } = relojEn(sec, tz);
  return hora >= 8 && hora < 23;
}

const diaUTC = (sec: number) => Math.floor(sec / 86_400);

/**
 * Las posiciones que han operado HOY en su bolsa, con la sesion en la que lo han hecho.
 * Fuera quedan los festivos (la sesion vigente es de otro dia), lo que aun no ha abierto
 * y los fondos (su precio es de dias atras).
 */
function operadasHoy(positions: Position[], quotes: QuotesPayload, ahora: number) {
  return positions.flatMap((p) => {
    const q = quotes.quotes[p.ticker];
    if (!q?.session || diaUTC(q.session.start) !== diaUTC(ahora) || q.at < q.session.start) return [];
    return p.day_pct == null || p.day_eur == null ? [] : [{ p, pct: p.day_pct, eur: p.day_eur, sesion: q.session }];
  });
}

export type Mercado = {
  /** Posiciones YA revaloradas (`revalue()`) con precios de la sesion regular. */
  positions: Position[];
  quotes: QuotesPayload;
  totalEur: number;
  dayEur: number;
  /** `cambioDelDia()` de market.ts, el mismo del KPI. */
  dayPct: number | null;
  /** Cambio de hoy del S&P 500, o null si hoy no ha operado. */
  sp500: number | null;
};

export type Estado = {
  ahora: number;
  tz: string;
  ajustes: Ajustes;
  /** Dia (YYYY-MM-DD) en que se activaron: nada anterior es noticia. */
  desde: string;
  mercado: Mercado | null;
  /** El valor mas alto que ha tenido la cartera en dias anteriores. */
  maximo: number | null;
  dividendos: { ticker: string | null; description: string | null; date: string; amount_eur: number | null }[];
  sync: { ultimoBueno: string | null; fallando: boolean; motivo: string | null };
  /** Lo ya avisado: claves de siempre y lo de los movimientos de hoy. */
  enviados: { tipo: TipoAviso; clave: string; refs: string[] }[];
};

/** La cifra redonda que se celebra: de 5k en 5k hasta 100k, de 25k hasta 500k, y de 100k. */
export function hitoBajo(valor: number): number | null {
  const paso = valor < 100_000 ? 5_000 : valor < 500_000 ? 25_000 : 100_000;
  const h = Math.floor(valor / paso) * paso;
  return h > 0 ? h : null;
}

function cierre(e: Estado, m: Mercado, f: Formato): Aviso | null {
  const hoy = operadasHoy(m.positions, m.quotes, e.ahora);
  if (!hoy.length) return null;
  const fin = Math.max(...hoy.map((x) => x.sesion.end));
  if (e.ahora < fin + TRAS_CIERRE || e.ahora > fin + CIERRE_CADUCA) return null;
  if (m.dayPct == null) return null;
  const pct = f.pct(m.dayPct);
  const orden = [...hoy].sort((a, b) => b.pct - a.pct);
  const frases = [
    m.sp500 == null ? "" : `S&P 500 ${f.pct(m.sp500)}.`,
    orden.length > 1 ? `Best: ${f.nombre(orden[0].p)} ${f.pct(orden[0].pct)}.` : "",
    orden.length > 1 ? `Worst: ${f.nombre(orden[orden.length - 1].p)} ${f.pct(orden[orden.length - 1].pct)}.` : "",
  ];
  return {
    clave: `cierre:${relojEn(fin, e.tz).dia}`,
    tipo: "cierre",
    titulo: `Portfolio ${pct} today${e.ajustes.importes ? ` (${f.signedEur(m.dayEur)})` : ""}`,
    cuerpo: frases.filter(Boolean).join(" ") || "Markets are closed.",
    // La hoja que lo explica, con estos mismos precios.
    url: "/?ver=hoy",
    refs: [],
  };
}

function movimientos(e: Estado, m: Mercado, f: Formato): Aviso | null {
  const { dia } = relojEn(e.ahora, e.tz);
  const deHoy = e.enviados.filter((x) => x.tipo === "movimiento" && x.clave.startsWith(`movimiento:${dia}:`));
  if (deHoy.length >= MAX_MOVIMIENTOS_DIA) return null;
  const contados = new Set(deHoy.flatMap((x) => x.refs));
  const nuevos = operadasHoy(m.positions, m.quotes, e.ahora)
    // Cerrada su bolsa ya lo cuenta el resumen del cierre.
    .filter((x) => e.ahora <= x.sesion.end)
    .filter((x) => Math.abs(x.pct) >= e.ajustes.umbral && !contados.has(x.p.ticker))
    .sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
  if (!nuevos.length) return null;
  const comun = {
    clave: `movimiento:${dia}:${deHoy.length + 1}`,
    tipo: "movimiento" as const,
    refs: nuevos.map((x) => x.p.ticker),
  };
  if (nuevos.length === 1) {
    const { p, pct, eur } = nuevos[0];
    const peso = p.weight_pct == null ? "" : `${p.weight_pct.toFixed(1)}% of your holdings.`;
    return {
      ...comun,
      titulo: `${f.nombre(p)} ${f.pct(pct)} today`,
      cuerpo: [e.ajustes.importes ? `${f.signedEur(eur)}.` : "", peso].filter(Boolean).join(" "),
      url: `/position/${encodeURIComponent(p.ticker)}`,
    };
  }
  const lista = nuevos.slice(0, 3).map((x) => `${f.nombre(x.p)} ${f.pct(x.pct)}`).join(", ");
  return {
    ...comun,
    titulo: `${nuevos.length} positions moved more than ${e.ajustes.umbral}%`,
    cuerpo: `${lista}${nuevos.length > 3 ? ` and ${nuevos.length - 3} more` : ""}.`,
    url: "/",
  };
}

function hito(e: Estado, m: Mercado, f: Formato): Aviso | null {
  const h = hitoBajo(m.totalEur);
  // Sin historial no se sabe si es la primera vez: callar antes que celebrar de mas.
  if (h == null || e.maximo == null || e.maximo >= h) return null;
  const cifra = f.eur(h);
  return {
    clave: `hito:${h}`,
    tipo: "hito",
    titulo: e.ajustes.importes ? `Portfolio above ${cifra}` : "New portfolio milestone",
    cuerpo: e.ajustes.importes ? "For the first time." : "Open Alpha to see it.",
    url: "/?section=planning",
    refs: [],
  };
}

function dividendo(e: Estado, f: Formato): Aviso | null {
  const contados = new Set(e.enviados.filter((x) => x.tipo === "dividendo").flatMap((x) => x.refs));
  // Sin el importe: se convierte con el cambio que da Yahoo y puede variar un centimo
  // entre dos syncs, y seria otra vez "nuevo".
  const ref = (d: Estado["dividendos"][number]) => `${d.ticker}|${d.date}`;
  const nuevos = e.dividendos.filter((d) => d.ticker && d.date >= e.desde && (d.amount_eur ?? 0) > 0 && !contados.has(ref(d)));
  if (!nuevos.length) return null;
  const nombres = [...new Set(nuevos.map((d) => f.nombre({ ticker: d.ticker as string, description: d.description })))];
  const total = nuevos.reduce((a, d) => a + (d.amount_eur ?? 0), 0);
  return {
    clave: `dividendo:${ref(nuevos[0])}`,
    tipo: "dividendo",
    titulo: nombres.length === 1 ? `Dividend from ${nombres[0]}` : `${nombres.length} dividends received`,
    cuerpo: [e.ajustes.importes ? `${f.signedEur(total)}.` : "", nombres.length > 1 ? `${nombres.join(", ")}.` : ""]
      .filter(Boolean)
      .join(" ") || "Added to your cash.",
    url: "/?section=performance",
    refs: nuevos.map(ref),
  };
}

function sincronizacion(e: Estado): Aviso | null {
  const { ultimoBueno, fallando, motivo } = e.sync;
  if (!fallando || !ultimoBueno || e.ahora - Date.parse(ultimoBueno) / 1000 < SYNC_CAIDO) return null;
  const cuando = new Intl.DateTimeFormat("en-GB", {
    timeZone: e.tz,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ultimoBueno));
  return {
    clave: `sync:${ultimoBueno}`,
    tipo: "sync",
    titulo: "Sync is failing",
    cuerpo: `${motivo ? `${motivo}. ` : ""}Your positions are from ${cuando}.`,
    url: "/",
    refs: [],
  };
}

/** Los avisos que tocan ahora. Fuera de horario, ninguno: esperan a la mañana o caducan. */
export function avisosDeAhora(e: Estado, f: Formato): Aviso[] {
  if (!enHorario(e.ahora, e.tz)) return [];
  const a = e.ajustes;
  const bueno = e.sync.ultimoBueno;
  const fiable = bueno != null && e.ahora - Date.parse(bueno) / 1000 < POSICIONES_VIEJAS;
  const m = fiable ? e.mercado : null;
  const claves = new Set(e.enviados.map((x) => x.clave));
  return [
    a.sync ? sincronizacion(e) : null,
    a.movimientos && m ? movimientos(e, m, f) : null,
    a.hitos && m ? hito(e, m, f) : null,
    a.dividendos ? dividendo(e, f) : null,
    a.cierre && m ? cierre(e, m, f) : null,
  ].filter((x): x is Aviso => x !== null && !claves.has(x.clave));
}
