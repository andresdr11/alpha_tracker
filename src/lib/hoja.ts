/** Fraccion del alto de la hoja que, arrastrada, la cierra. */
export const CIERRE_FRACCION = 0.3;
/** Velocidad (px/ms) a partir de la cual un golpe corto tambien cierra. */
export const CIERRE_VELOCIDAD = 0.5;
/** Por debajo de esto un golpe es un toque tembloroso, no un gesto. */
export const CIERRE_MINIMO = 24;

/** Al soltar la hoja inferior: se cierra o vuelve a su sitio. `dy` positivo es hacia abajo. */
export function debeCerrarHoja(dy: number, ms: number, alto: number): boolean {
  if (dy <= CIERRE_MINIMO) return false;
  if (alto > 0 && dy > alto * CIERRE_FRACCION) return true;
  return ms > 0 && dy / ms > CIERRE_VELOCIDAD;
}
