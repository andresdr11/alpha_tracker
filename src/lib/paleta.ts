/**
 * La busqueda de la paleta de comandos (Ctrl+K). Pura: sin React ni red, para
 * poder probarla (`paleta.test.mjs`).
 *
 * Cuatro reglas, todas pensadas para una lista de unas pocas decenas de filas:
 *
 *  - Sin acentos y sin mayusculas: "fondo" encuentra "Fóndo" y "amzn" a AMZN.
 *  - Varias palabras = todas tienen que aparecer, en cualquier orden
 *    ("gold min" encuentra "VanEck Gold Miners").
 *  - Lo que EMPIEZA por lo escrito gana a lo que lo contiene, y contenerlo gana a
 *    tener las letras sueltas y en orden ("vnk" tambien encuentra VanEck).
 *  - Sin consulta no se ordena nada: la lista sale como la dejo quien la armo.
 */

export type GrupoPaleta = "go" | "cuentas" | "acciones" | "posiciones";

/** Lo minimo que tiene que tener una fila para poder buscarla. */
export type Buscable = {
  grupo: GrupoPaleta;
  etiqueta: string;
  /** Texto extra por el que tambien se encuentra: el ticker, el ISIN... */
  claves?: string;
};

export type Resultado<T extends Buscable> = {
  item: T;
  puntos: number;
  /** Tramos de la etiqueta que coinciden con lo escrito, para resaltarlos. */
  rangos: [number, number][];
};

/**
 * Minusculas y sin marcas de acento, caracter a caracter: asi cada posicion del
 * texto normalizado es la misma que la del original y los rangos sirven para
 * resaltar la etiqueta tal como se escribio.
 */
export function normalizar(s: string): string {
  let out = "";
  for (const c of s) out += c.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  return out;
}

const SEPARADOR = /[\s/\-._·,()]/;

/** Cuanto se parece `texto` (ya normalizado) a `q`, de 0 (nada) a 100 (igual). */
function puntuar(texto: string, q: string): number {
  if (!q) return 0;
  if (texto === q) return 100;
  const i = texto.indexOf(q);
  if (i === 0) return 90;
  if (i > 0) return SEPARADOR.test(texto[i - 1]) ? 70 : 50;
  // Letras sueltas pero en orden.
  let j = 0;
  for (const c of texto) {
    if (c === q[j]) j++;
    if (j === q.length) return 10;
  }
  return 0;
}

/** Une los tramos que se tocan o se solapan. */
function unir(rangos: [number, number][]): [number, number][] {
  const orden = [...rangos].sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const r of orden) {
    const ult = out[out.length - 1];
    if (ult && r[0] <= ult[1]) ult[1] = Math.max(ult[1], r[1]);
    else out.push([r[0], r[1]]);
  }
  return out;
}

/**
 * Las filas que casan con `consulta`, de mejor a peor. Con la consulta vacia
 * devuelve todas, en su orden, con 0 puntos.
 */
export function filtrar<T extends Buscable>(items: T[], consulta: string): Resultado<T>[] {
  const palabras = normalizar(consulta).split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return items.map((item) => ({ item, puntos: 0, rangos: [] }));

  const out: Resultado<T>[] = [];
  for (const item of items) {
    const etiqueta = normalizar(item.etiqueta);
    const claves = normalizar(item.claves ?? "");
    let total = 0;
    let vale = true;
    const rangos: [number, number][] = [];
    for (const p of palabras) {
      // La etiqueta pesa un poco mas que las claves: "amazon" gana a una fila
      // que solo lo lleva en su ticker.
      const enEtiqueta = puntuar(etiqueta, p);
      const enClaves = puntuar(claves, p) * 0.95;
      // Tambien por palabra suelta dentro de la etiqueta ("miners" en "VanEck
      // Gold Miners"): `puntuar` ya lo cubre con `indexOf`.
      const mejor = Math.max(enEtiqueta, enClaves);
      if (mejor === 0) {
        vale = false;
        break;
      }
      total += mejor;
      const i = etiqueta.indexOf(p);
      if (i >= 0) rangos.push([i, i + p.length]);
    }
    if (vale) out.push({ item, puntos: total / palabras.length, rangos: unir(rangos) });
  }
  // `sort` es estable: a igualdad de puntos queda el orden de entrada.
  return out.sort((a, b) => b.puntos - a.puntos);
}

export type GrupoResultados<T extends Buscable> = { grupo: GrupoPaleta; items: Resultado<T>[] };

/**
 * Las filas separadas por grupo. Sin consulta, los grupos van en el orden de
 * `orden`; con consulta, primero el grupo cuyo mejor resultado puntua mas (a
 * igualdad, el orden de siempre): escribir "amz" tiene que poner la posicion
 * delante de las secciones.
 */
export function agrupar<T extends Buscable>(
  resultados: Resultado<T>[],
  orden: GrupoPaleta[],
  hayConsulta: boolean,
): GrupoResultados<T>[] {
  const grupos = orden
    .map((grupo) => ({ grupo, items: resultados.filter((r) => r.item.grupo === grupo) }))
    .filter((g) => g.items.length > 0);
  if (!hayConsulta) return grupos;
  return grupos
    .map((g, i) => ({ g, i, mejor: Math.max(...g.items.map((r) => r.puntos)) }))
    .sort((a, b) => b.mejor - a.mejor || a.i - b.i)
    .map((x) => x.g);
}
