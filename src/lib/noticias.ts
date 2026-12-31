/**
 * Las noticias de TUS posiciones, de Yahoo Finance.
 *
 * `v1/finance/search?q=<simbolo>&newsCount=N` da, gratis y sin clave, titular,
 * medio, hora, enlace, miniatura y los tickers relacionados. No da el texto: la
 * noticia se abre en su web. Yahoo no puntua la importancia, asi que el criterio
 * es nuestro: recientes, de lo que tienes, y sin que una sola posicion se lleve
 * todo el bloque.
 */

export type Noticia = {
  id: string;
  titulo: string;
  medio: string;
  url: string;
  /** Epoch en segundos. */
  at: number;
  miniatura: string | null;
  /** Simbolo de Yahoo de la posicion a la que se atribuye (la de mas peso de las relacionadas). */
  simbolo: string;
};

/** Lo que de un elemento de `news` de Yahoo interesa aqui. */
export type NoticiaYahoo = {
  uuid?: string;
  title?: string;
  publisher?: string;
  link?: string;
  providerPublishTime?: number;
  type?: string;
  thumbnail?: { resolutions?: { url?: string; width?: number; tag?: string }[] };
  relatedTickers?: string[];
};

/** Simbolos que se aceptan en la ruta: los de Yahoo ("AMZN", "GDX.AS", "EURUSD=X", "^GSPC"). */
export const SIMBOLO_VALIDO = /^[A-Z0-9.\-=^]{1,20}$/;
/** La palabra del nombre que se busca en los titulares (`claveDeNombre`). */
export const CLAVE_VALIDA = /^[\p{L}\p{N}&-]{3,30}$/u;

/** Cuantas noticias se ensenan, y cuantas como mucho de una misma posicion. */
export const CUANTAS = 5;
export const MAX_POR_POSICION = 2;

function miniatura(n: NoticiaYahoo): string | null {
  const r = n.thumbnail?.resolutions ?? [];
  return (r.find((x) => x.tag === "140x140") ?? r[r.length - 1])?.url ?? null;
}

/** Palabras de un nombre que no identifican a nadie. */
const GENERICAS = new Set(["the", "class", "inc", "corp", "corporation", "group", "holdings", "fund", "index", "ucits", "etf"]);

/**
 * La palabra con la que un titular nombra a la empresa: "Amazon" de "Amazon.com
 * Inc.", "NVIDIA" de "NVIDIA Corporation", "Robinhood" de "Robinhood Markets Inc.
 * Class A". La primera palabra del nombre, sin ".com" ni signos. null si no hay
 * una que sirva (menos de 3 letras o generica).
 */
export function claveDeNombre(nombre: string | null | undefined): string | null {
  const w = (nombre ?? "").trim().split(/\s+/)[0]?.replace(/\.com$/i, "").replace(/[^\p{L}\p{N}&-]/gu, "") ?? "";
  return w.length >= 3 && !GENERICAS.has(w.toLowerCase()) ? w : null;
}

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Si el titular nombra a la posicion: por su nombre (sin distinguir mayusculas:
 * "Nvidia" y "NVIDIA") o por su ticker tal cual ("AMZN", sin el sufijo de bolsa y
 * solo con 3 letras o mas: "F" o "GE" aparecen en cualquier frase).
 */
function enTitular(titulo: string, simbolo: string, clave: string | null): boolean {
  if (clave && new RegExp(`(^|[^\\p{L}])${escapar(clave)}(?![\\p{L}])`, "iu").test(titulo)) return true;
  const tk = simbolo.split(/[.=]/)[0];
  return tk.length >= 3 && new RegExp(`\\b${escapar(tk)}\\b`).test(titulo);
}

/**
 * Elige las noticias a ensenar.
 *
 * Yahoo no puntua la relevancia: la busqueda de "AMZN" devuelve tambien
 * articulos sobre otras empresas que citan a Amazon de pasada en
 * `relatedTickers` ("The Nuclear Stock AI Investors Loved... Constellation"). El
 * criterio:
 *
 *  1. Solo cuentan las que citan alguna de tus posiciones.
 *  2. PRIMERO las que la nombran en el TITULAR. Esas son de verdad sobre ella.
 *     Solo si no llegan a `cuantas` se rellena con las que la citan de pasada.
 *  3. Cada una se atribuye a la posicion que nombra el titular (o, si no nombra
 *     ninguna, a la de mas peso entre las citadas). `porSimbolo` va en orden de
 *     peso de la cartera.
 *  4. Como mucho `maxPorPosicion` de cada posicion, para que la mas ruidosa no se
 *     lleve el bloque entero; sin repetidas; y se ensenan de mas nueva a mas vieja.
 */
export function elegirNoticias(
  porSimbolo: { simbolo: string; clave?: string | null; news: NoticiaYahoo[] }[],
  cuantas = CUANTAS,
  maxPorPosicion = MAX_POR_POSICION,
): Noticia[] {
  const orden = porSimbolo.map((x) => x.simbolo);
  const claves = new Map(porSimbolo.map((x) => [x.simbolo, x.clave ?? null]));
  const vistas = new Map<string, Noticia & { directa: boolean }>();
  for (const { simbolo, news } of porSimbolo) {
    for (const n of news) {
      if (n.type && n.type !== "STORY") continue;
      if (!n.uuid || !n.title || !n.link || !n.providerPublishTime) continue;
      if (!/^https:\/\//.test(n.link)) continue;
      if (vistas.has(n.uuid)) continue;
      // Si Yahoo dice a quien cita, tiene que citar alguna de tus posiciones y
      // se atribuye a la de mas peso. Sin lista, a la que se busco.
      const rel = n.relatedTickers ?? [];
      const citadas = orden.filter((s) => rel.includes(s));
      if (rel.length > 0 && citadas.length === 0) continue;
      const candidatas = citadas.length ? citadas : [simbolo];
      const nombrada = orden.find((s) => enTitular(n.title as string, s, claves.get(s) ?? null));
      vistas.set(n.uuid, {
        id: n.uuid,
        titulo: n.title,
        medio: n.publisher ?? "",
        url: n.link,
        at: n.providerPublishTime,
        miniatura: miniatura(n),
        simbolo: nombrada ?? candidatas[0],
        directa: nombrada != null,
      });
    }
  }
  const porPosicion = new Map<string, number>();
  const elegidas: Noticia[] = [];
  const todas = [...vistas.values()].sort((a, b) => b.at - a.at);
  for (const directa of [true, false]) {
    for (const n of todas) {
      if (elegidas.length >= cuantas) break;
      if (n.directa !== directa) continue;
      const k = porPosicion.get(n.simbolo) ?? 0;
      if (k >= maxPorPosicion) continue;
      porPosicion.set(n.simbolo, k + 1);
      const { directa: _, ...noticia } = n;
      void _;
      elegidas.push(noticia);
    }
  }
  return elegidas.sort((a, b) => b.at - a.at);
}

/** "5m ago", "3h ago", "2d ago": la hora relativa de la tarjeta. */
export function haceCuanto(at: number, ahoraSec: number): string {
  const s = Math.max(0, ahoraSec - at);
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))}m ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86_400)}d ago`;
}
