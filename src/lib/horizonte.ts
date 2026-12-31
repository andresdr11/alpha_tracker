/**
 * El borde del planeta como linea de dibujo (decision 0013). El planeta tiene un radio de
 * 1,5 veces el ancho de la pantalla (`RADIO`, el mismo que usa `cristal.ts`), asi que todo
 * lo que se apoya en el horizonte (el beneficio en Performance, las paradas en Planning)
 * se coloca con esto y cae encima del borde en cualquier movil.
 *
 * Las medidas van en un lienzo de 1000 de ancho.
 */
export const RADIO = 1.5;
const W = 1000;
const R = W * RADIO;

/** Cuanto cae el horizonte en `x` (0 a 1000) respecto al centro. */
export function caida(x: number): number {
  return R - Math.sqrt(R * R - (x - W / 2) ** 2);
}

/** El arco del horizonte entre dos x, `alto` por encima (negativo: por debajo). */
export function arco(x1: number, x2: number, y0: number, alto = 0): string {
  const r = R + alto;
  const p = (x: number) => {
    const t = Math.asin((x - W / 2) / R);
    return `${(W / 2 + Math.sin(t) * r).toFixed(1)} ${(y0 + R - Math.cos(t) * r).toFixed(1)}`;
  };
  return `M${p(x1)}A${r} ${r} 0 0 1 ${p(x2)}`;
}

export type Tramo = { i: number; x1: number; x2: number };

/**
 * Reparte el horizonte entre las partes, segun su tamaño sin signo. Las que no existen no
 * salen. Ninguna baja de `minimo` del ancho, o una comision de un 2 % ni se veria ni se
 * podria tocar: lo que le falta lo cede la mayor.
 */
export function repartir(partes: number[], { margen = 50, hueco = 44, minimo = 0.05 } = {}): Tramo[] {
  const vivas = partes.map((v, i) => ({ i, v: Math.abs(v) })).filter((p) => p.v >= 0.005);
  const total = vivas.reduce((a, p) => a + p.v, 0);
  if (!total) return [];
  const f = vivas.map((p) => Math.max(minimo, p.v / total));
  f[f.indexOf(Math.max(...f))] -= f.reduce((a, x) => a + x, 0) - 1;
  const util = W - 2 * margen - hueco * (vivas.length - 1);
  let x = margen;
  return vivas.map((p, k) => {
    const x1 = x;
    const x2 = x1 + f[k] * util;
    x = x2 + hueco;
    return { i: p.i, x1, x2 };
  });
}

/** El tramo que hay bajo un dedo en `x`: el que lo contiene o el mas cercano. */
export function tramoEn(tramos: Tramo[], x: number): number | null {
  let mejor: Tramo | null = null;
  let d = Infinity;
  for (const t of tramos) {
    const q = x < t.x1 ? t.x1 - x : x > t.x2 ? x - t.x2 : 0;
    if (q < d) [d, mejor] = [q, t];
  }
  return mejor?.i ?? null;
}
