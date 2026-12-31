/** Tirar hacia abajo para refrescar: la cuenta del gesto, sin DOM. */

/** Lo que baja el indicador por cada pixel del dedo. */
export const RESISTENCIA = 0.5;
export const MAXIMO = 96;
/** A partir de aqui, soltar refresca. */
export const UMBRAL = 64;

export function distanciaTirada(dy: number): number {
  return dy <= 0 ? 0 : Math.min(MAXIMO, dy * RESISTENCIA);
}

export function debeRefrescar(distancia: number): boolean {
  return distancia >= UMBRAL;
}

/** Un gesto mas horizontal que vertical es del grafico o de un carrusel. */
export function esTirada(dx: number, dy: number): boolean {
  return dy > 0 && dy > Math.abs(dx);
}
