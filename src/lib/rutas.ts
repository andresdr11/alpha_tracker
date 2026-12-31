/**
 * Las URLs de la app, en un solo sitio.
 *
 * La cartera viaja en `?account=` (la agregada no lo lleva: es la portada) y la
 * ficha de una posicion es `/position/<ticker>` con la cartera desde la que se
 * abrio, para que volver deje a cada uno donde estaba.
 */
const AGREGADA = "ALL";

export function hrefCartera(accountId?: string | null): string {
  return !accountId || accountId === AGREGADA ? "/" : `/?account=${encodeURIComponent(accountId)}`;
}

export function hrefPosicion(ticker: string, accountId?: string | null): string {
  const base = `/position/${encodeURIComponent(ticker)}`;
  return !accountId || accountId === AGREGADA ? base : `${base}?account=${encodeURIComponent(accountId)}`;
}

/**
 * Las secciones de la portada, en el orden del menu. Vive AQUI y no en `Sidebar`
 * porque lo lee tambien el servidor (`page.tsx` valida `?section=`): un modulo
 * `"use client"` solo entrega al servidor una referencia, no sus valores, y
 * llamar `.find()` sobre ella tumbo la pagina en produccion.
 */
export const SECCIONES = ["overview", "performance", "income", "planning"] as const;

/**
 * Una seccion de la portada (`overview` es la de por defecto y no lleva nada).
 * Las secciones son estado local del Dashboard; este parametro solo sirve para
 * llegar a una desde otra pagina (la paleta de comandos, desde la ficha de una
 * posicion), y el Dashboard lo quita de la URL al leerlo.
 */
export function hrefSeccion(seccion: string, accountId?: string | null): string {
  const q = new URLSearchParams();
  if (accountId && accountId !== AGREGADA) q.set("account", accountId);
  if (seccion !== "overview") q.set("section", seccion);
  const s = q.toString();
  return s ? `/?${s}` : "/";
}
