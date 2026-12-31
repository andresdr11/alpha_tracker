// Solo `import type`: lo ejecutan tambien las pruebas con Node a secas.
import type { Position } from "./data";
import type { QuotesPayload } from "./market";

/**
 * Precios al segundo desde el streamer de Yahoo.
 *
 * `wss://streamer.finance.yahoo.com/?version=2` es el websocket con el que la web
 * de Yahoo mueve sus propias cotizaciones: sin clave, sin cookie, gratis. Se
 * suscribe uno con `{"subscribe": [simbolos]}` y llega un mensaje por operacion
 * (en la practica, ~1 por segundo y simbolo), JSON con un protobuf en base64.
 *
 * No es un segundo origen de la verdad. El sondeo de /api/quotes sigue mandando
 * en todo lo que no es "el precio de ahora": cierre anterior, sesion, si estamos
 * en pre-market, el primer precio. Un tick solo SUSTITUYE el precio (y su hora)
 * de una cotizacion que el sondeo ya trajo, y solo si encaja en ella
 * (`aplicarTicks`). Si el socket se cae o Yahoo lo cambia, la app sigue
 * exactamente como antes, a 5 segundos.
 *
 * API no documentada. El esquema del protobuf es el que publica yfinance
 * (`pricing.proto`); aqui solo se leen cuatro campos.
 */

export const STREAM_URL = "wss://streamer.finance.yahoo.com/?version=2";

/** Sesion que Yahoo atribuye a un tick (`marketHours`). */
export type FaseTick = "pre" | "regular" | "post";

export type Tick = {
  /** Simbolo de Yahoo ("NVDA", "EURUSD=X"). */
  id: string;
  price: number;
  /** Epoch en SEGUNDOS (con decimales: Yahoo lo da en milisegundos). */
  at: number;
  fase: FaseTick | null;
};

/* ------------------------------------------------------------------ protobuf */

/**
 * Lee un varint a partir de `pos`. Con aritmetica de Number, no BigInt: la hora en
 * milisegundos ocupa 41 bits y cabe de sobra en los 53 exactos de un double.
 */
function varint(buf: Uint8Array, pos: number): [number, number] {
  let v = 0;
  let mul = 1;
  for (let i = 0; i < 10; i++) {
    if (pos >= buf.length) throw new Error("varint truncado");
    const b = buf[pos++];
    v += (b & 0x7f) * mul;
    if ((b & 0x80) === 0) return [v, pos];
    mul *= 128;
  }
  throw new Error("varint demasiado largo");
}

/** zigzag de `sint64`: 0,1,2,3 -> 0,-1,1,-2. */
function zigzag(n: number): number {
  return n % 2 === 0 ? n / 2 : -(n + 1) / 2;
}

function base64(s: string): Uint8Array {
  if (typeof atob === "function") {
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(s, "base64"));
}

/** `marketHours` de Yahoo: 0 PRE, 1 REGULAR, 2 POST, 3 EXTENDED. */
function fase(n: number | null): FaseTick | null {
  if (n === 0) return "pre";
  if (n === 1) return "regular";
  if (n === 2) return "post";
  return null;
}

/**
 * Decodifica el `message` (base64) de un mensaje del streamer. Devuelve null si
 * falta algo imprescindible o no se puede leer: un mensaje raro se ignora, no
 * tumba el socket.
 */
export function decodificarTick(b64: string): Tick | null {
  try {
    const buf = base64(b64);
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    let pos = 0;
    let id: string | null = null;
    let price: number | null = null;
    let ms: number | null = null;
    let horas: number | null = null;
    while (pos < buf.length) {
      let key: number;
      [key, pos] = varint(buf, pos);
      const campo = Math.floor(key / 8);
      const tipo = key & 7;
      if (tipo === 0) {
        let v: number;
        [v, pos] = varint(buf, pos);
        if (campo === 3) ms = zigzag(v); // time: sint64, milisegundos
        else if (campo === 7) horas = v; // marketHours
      } else if (tipo === 5) {
        if (pos + 4 > buf.length) return null;
        if (campo === 2) price = dv.getFloat32(pos, true);
        pos += 4;
      } else if (tipo === 1) {
        pos += 8;
      } else if (tipo === 2) {
        let len: number;
        [len, pos] = varint(buf, pos);
        if (pos + len > buf.length) return null;
        if (campo === 1) id = new TextDecoder().decode(buf.subarray(pos, pos + len));
        pos += len;
      } else {
        return null;
      }
    }
    if (!id || price == null || !Number.isFinite(price) || price <= 0 || ms == null || ms <= 0) return null;
    return { id, price: redondearFloat32(price), at: ms / 1000, fase: fase(horas) };
  } catch {
    return null;
  }
}

/**
 * El precio viaja como float32: 185.42 llega como 185.4199981689453. Se deja en el
 * decimal corto que representa ese float (7 cifras significativas), que es el que
 * Yahoo quiso mandar. Si no, la cifra del KPI se mueve en la cuarta decimal.
 */
function redondearFloat32(x: number): number {
  return Number(x.toPrecision(7));
}

/** Lo que llega por el socket: `{"type":"pricing","message":"<base64>"}`. */
export function leerMensaje(data: unknown): Tick | null {
  if (typeof data !== "string") return null;
  try {
    const j = JSON.parse(data) as { message?: unknown };
    return typeof j.message === "string" ? decodificarTick(j.message) : null;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------- mezcla */

/** Simbolo de Yahoo del cambio que usa `QuotesPayload.fx` (unidades por euro). */
export const simboloFx = (cur: string) => `EUR${cur.toUpperCase()}=X`;

/**
 * Que pedir al streamer y a que corresponde cada simbolo.
 *
 * Posiciones con `yf_symbol` (el que resuelve el notebook: no se reimplementa
 * aqui) y los cambios de sus divisas. Los fondos entran tambien: no operan
 * durante el dia, asi que nunca llega un tick suyo y se quedan con su liquidativo.
 */
export function suscripcion(positions: Position[]): {
  simbolos: string[];
  ticker: Record<string, string[]>;
  divisa: Record<string, string>;
} {
  const ticker: Record<string, string[]> = {};
  const divisa: Record<string, string> = {};
  for (const p of positions) {
    if (!p.yf_symbol || !p.units) continue;
    (ticker[p.yf_symbol] ??= []).push(p.ticker);
    const cur = (p.currency || "EUR").toUpperCase();
    if (cur !== "EUR") divisa[simboloFx(cur)] = cur;
  }
  return { simbolos: [...Object.keys(ticker), ...Object.keys(divisa)].sort(), ticker, divisa };
}

/**
 * El payload del sondeo con los ticks del streamer encima.
 *
 * Un tick sustituye `price` y `at` de una cotizacion solo si:
 *
 *  - es POSTERIOR a lo que ya dice el payload. Una respuesta del sondeo mas nueva
 *    que el tick gana; una mas vieja (la ruta cachea 4 s) no hace retroceder el
 *    precio.
 *  - cae DENTRO de la sesion que el payload da por abierta. Cerrado es cerrado:
 *    con la bolsa cerrada no se toca nada, como hasta ahora.
 *  - es de la MISMA fase. Si el payload esta en pre-market (`ext`), solo valen
 *    ticks de pre-market, medidos contra el cierre oficial; si esta en sesion
 *    regular, solo regulares. En el cambio de fase manda el sondeo, que se entera
 *    en 5 s; mezclar daria un precio de after-hours con el `prevClose` de la
 *    sesion regular.
 *
 * Los cambios de divisa se aplican solo con alguna bolsa de la cartera en sesion:
 * con todo cerrado manda el sync, y mover el euro moveria el total sin que nada
 * de la cartera haya operado.
 *
 * Pura y sin reloj: todo se decide con la hora del propio tick.
 */
export function aplicarTicks(
  payload: QuotesPayload | null,
  ticks: ReadonlyMap<string, Tick>,
  sus: { ticker: Record<string, string[]>; divisa: Record<string, string> },
): QuotesPayload | null {
  if (!payload || ticks.size === 0) return payload;

  let quotes: QuotesPayload["quotes"] | null = null;
  let fx: QuotesPayload["fx"] | null = null;
  const abierta = (s: { start: number; end: number } | null, t: number) => !!s && t >= s.start && t <= s.end;

  for (const [sim, t] of ticks) {
    for (const tk of sus.ticker[sim] ?? []) {
      const q = payload.quotes[tk];
      if (!q || t.at <= q.at || !abierta(q.session, t.at)) continue;
      const faseQ: FaseTick = q.ext ? (q.extFase ?? "pre") : "regular";
      if (t.fase !== faseQ) continue;
      quotes ??= { ...payload.quotes };
      quotes[tk] = { ...q, price: t.price / (q.menor ?? 1), at: t.at };
    }
  }

  // Con la hora del tick del cambio, no con la de la ultima operacion: esa cae
  // dentro de su sesion para siempre, tambien con la bolsa ya cerrada.
  const sesiones = Object.values(payload.quotes).map((q) => q.session);
  for (const [sim, cur] of Object.entries(sus.divisa)) {
    const t = ticks.get(sim);
    if (!t || !(cur in payload.fx) || !sesiones.some((s) => abierta(s, t.at))) continue;
    fx ??= { ...payload.fx };
    fx[cur] = t.price;
  }

  if (!quotes && !fx) return payload;
  return { ...payload, quotes: quotes ?? payload.quotes, fx: fx ?? payload.fx };
}
