/**
 * Value o P&L en la vista movil. Vive aqui, sin "use client", porque lo leen
 * el servidor (`page.tsx`, para pintar ya el modo elegido) y el navegador.
 */
export type Modo = "value" | "pnl";

export const COOKIE_MODO = "alpha-modo";

/** Modo privado ("1" = importes tapados). En cookie, como el modo, para pintarlo desde el servidor. */
export const COOKIE_PRIVADO = "alpha-privado";
