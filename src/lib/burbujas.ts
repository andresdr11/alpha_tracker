/**
 * Distribution en burbujas (vista movil): el reparto de la cartera, como se agrupa y
 * donde va cada burbuja en cada vista. Puro, sin DOM: lo usan el servidor y el
 * navegador y da lo mismo en los dos, asi que el primer pintado ya es el definitivo.
 */

/** El lienzo en unidades propias; el componente lo escala al ancho que tenga. */
export const LIENZO = { W: 1000, H: 1130 } as const;

export type Porcion = {
  /** El ticker, o "Cash". */
  clave: string;
  valor: number;
  /** Peso sobre posiciones + efectivo, en %. */
  peso: number;
};

/**
 * El reparto: el valor de cada posicion (y el efectivo) sobre la suma de todo, de
 * mayor a menor. La misma cuenta que la vista Position de Distribution en
 * escritorio. Lo que vale cero o no tiene valor no ocupa sitio.
 */
export function repartoCartera(
  posiciones: { ticker: string; mkt_eur: number | null }[],
  cashEur: number | null,
): Porcion[] {
  const items = posiciones
    .filter((p) => (p.mkt_eur ?? 0) > 0)
    .map((p) => ({ clave: p.ticker, valor: p.mkt_eur as number }));
  if (cashEur && cashEur > 0) items.push({ clave: "Cash", valor: cashEur });
  const total = items.reduce((a, b) => a + b.valor, 0);
  if (total <= 0) return [];
  return items
    .map((it) => ({ ...it, peso: (it.valor / total) * 100 }))
    .sort((a, b) => b.valor - a.valor);
}

export type Burbuja = { x: number; y: number; r: number };

/**
 * Donde va cada burbuja en reposo. El area es proporcional al peso, y de la mas
 * grande a la mas pequeña cada una ocupa el hueco libre mas cercano a la esquina
 * de arriba a la izquierda: las grandes arriba a la izquierda, las pequeñas abajo
 * a la derecha. Si no caben, se encogen todas un poco y se vuelve a probar.
 *
 * `pesos` en el orden en que se quieren colocar (de mayor a menor); devuelve uno
 * por peso, en el mismo orden.
 */
export function colocarBurbujas(
  pesos: number[],
  { W = LIENZO.W, H = LIENZO.H, hueco = 14, paso = 8, rmax = 0.27 } = {},
): Burbuja[] {
  if (pesos.length === 0) return [];
  const total = pesos.reduce((a, b) => a + b, 0) || 1;
  let relleno = 0.56;
  let rs: number[] = [];
  for (let intento = 0; intento < 14; intento++) {
    const k = Math.sqrt((relleno * W * H) / (Math.PI * total));
    rs = pesos.map((w) => Math.max(W * 0.035, Math.min(W * rmax, k * Math.sqrt(Math.max(0, w)))));
    const sitio = probar(rs, W, H, hueco, paso);
    if (sitio) return centrar(sitio, W, H);
    relleno -= 0.035;
  }
  // No deberia pasar: en fila, aunque se toquen.
  return rs.map((r, i) => ({ x: Math.min(W - r, r + i * 2 * r), y: r, r }));
}

/** El conjunto en medio del lienzo, sin cambiar quien va al lado de quien. */
function centrar(bs: Burbuja[], W: number, H: number): Burbuja[] {
  const x0 = Math.min(...bs.map((b) => b.x - b.r));
  const x1 = Math.max(...bs.map((b) => b.x + b.r));
  const y0 = Math.min(...bs.map((b) => b.y - b.r));
  const y1 = Math.max(...bs.map((b) => b.y + b.r));
  const dx = (W - x0 - x1) / 2;
  const dy = (H - y0 - y1) / 2;
  return bs.map((b) => ({ x: b.x + dx, y: b.y + dy, r: b.r }));
}

function probar(rs: number[], W: number, H: number, hueco: number, paso: number): Burbuja[] | null {
  const sitio: Burbuja[] = [];
  for (const r of rs) {
    let mejor: Burbuja | null = null;
    let coste = Infinity;
    for (let y = r; y <= H - r; y += paso) {
      for (let x = r; x <= W - r; x += paso) {
        const c = x + y * 1.35;
        if (c >= coste) continue;
        let libre = true;
        for (const s of sitio) {
          const dx = x - s.x;
          const dy = y - s.y;
          const m = r + s.r + hueco;
          if (dx * dx + dy * dy < m * m) {
            libre = false;
            break;
          }
        }
        if (libre) {
          coste = c;
          mejor = { x, y, r };
        }
      }
    }
    if (!mejor) return null;
    sitio.push(mejor);
  }
  return sitio;
}

/* ── Las otras cuatro vistas: los mismos pesos, agrupados ─────────────────── */

export type Vista = "position" | "type" | "sector" | "currency" | "country";

export const VISTAS: { id: Vista; nombre: string }[] = [
  { id: "position", nombre: "Position" },
  { id: "type", nombre: "Type" },
  { id: "sector", nombre: "Sector" },
  { id: "currency", nombre: "Currency" },
  { id: "country", nombre: "Country" },
];

export type Agrupable = {
  ticker: string;
  kind?: string | null;
  sector?: string | null;
  currency?: string | null;
  country?: string | null;
};

export type Grupo = {
  clave: string;
  nombre: string;
  /** Suma de los pesos de sus porciones, en %. */
  peso: number;
  /** Que porciones son, por su indice en el reparto y de mayor a menor. */
  miembros: number[];
};

const DIVISAS: Record<string, string> = {
  EUR: "Euro",
  USD: "US dollar",
  GBP: "British pound",
  GBX: "British pound",
  GBp: "British pound",
  CHF: "Swiss franc",
  DKK: "Danish krone",
  SEK: "Swedish krona",
  NOK: "Norwegian krone",
  JPY: "Japanese yen",
  HKD: "Hong Kong dollar",
  CAD: "Canadian dollar",
};

/** Lo que el notebook no sabe llega vacio o como un guion. */
const oOtro = (v: string | null | undefined) => (v && v !== "—" ? v : "Other");

function grupoDe(p: Agrupable | undefined, vista: Exclude<Vista, "position">): string {
  // El efectivo: el resumen lo da en euros. En lo demas es su propio grupo.
  if (!p) return vista === "currency" ? DIVISAS.EUR : "Cash";
  if (vista === "type") return p.kind === "fund" ? "Funds" : p.kind === "option" ? "Options" : "Stocks";
  if (vista === "currency") return p.currency ? (DIVISAS[p.currency] ?? p.currency) : "Other";
  return oOtro(vista === "sector" ? p.sector : p.country);
}

/** El reparto agrupado, de mayor a menor. No valora nada: suma los pesos que ya hay. */
export function agrupar(
  porciones: Porcion[],
  posiciones: Agrupable[],
  vista: Exclude<Vista, "position">,
): Grupo[] {
  const por = new Map(posiciones.map((p) => [p.ticker, p]));
  const grupos = new Map<string, Grupo>();
  porciones.forEach((q, i) => {
    const nombre = grupoDe(q.clave === "Cash" ? undefined : (por.get(q.clave) ?? { ticker: q.clave }), vista);
    const g = grupos.get(nombre) ?? { clave: nombre, nombre, peso: 0, miembros: [] };
    g.peso += q.peso;
    g.miembros.push(i);
    grupos.set(nombre, g);
  });
  return [...grupos.values()].sort((a, b) => b.peso - a.peso);
}

/** Un grupo colocado: su disco y, dentro, cada burbuja respecto a su centro. */
export type Disco = { x: number; y: number; R: number; dentro: Burbuja[] };

/** El racimo a escala 10 (r = 10·√peso): crece en proporcion, asi que basta una vez. */
type Racimo = { R: number; dentro: Burbuja[] };

/** Circulos apretados unos contra otros, centrados en el circulo que los encierra. */
export function racimo(pesos: number[], sep = 4): Racimo {
  const o: Burbuja[] = [];
  for (const w of pesos) {
    const r = 10 * Math.sqrt(Math.max(0.05, w));
    if (o.length === 0) {
      o.push({ x: 0, y: 0, r });
      continue;
    }
    let mejor: Burbuja = { x: 0, y: 0, r };
    let coste = Infinity;
    for (const s of o) {
      const d = s.r + r + sep;
      for (let a = 0; a < Math.PI * 2; a += 0.08) {
        const x = s.x + Math.cos(a) * d;
        const y = s.y + Math.sin(a) * d;
        if (o.some((q) => Math.hypot(x - q.x, y - q.y) < q.r + r + sep - 0.1)) continue;
        let x0 = x - r, x1 = x + r, y0 = y - r, y1 = y + r;
        for (const q of o) {
          x0 = Math.min(x0, q.x - q.r);
          x1 = Math.max(x1, q.x + q.r);
          y0 = Math.min(y0, q.y - q.r);
          y1 = Math.max(y1, q.y + q.r);
        }
        const c = Math.hypot(x1 - x0, y1 - y0) + Math.max(x1 - x0, y1 - y0);
        if (c < coste) {
          coste = c;
          mejor = { x, y, r };
        }
      }
    }
    o.push(mejor);
  }
  // El centro del circulo mas pequeño que los cubre, acercandose al mas lejano.
  let cx = 0;
  let cy = 0;
  for (let i = 1; i < 300 && o.length > 1; i++) {
    let lejos = o[0];
    let dist = -1;
    for (const q of o) {
      const d = Math.hypot(q.x - cx, q.y - cy) + q.r;
      if (d > dist) {
        dist = d;
        lejos = q;
      }
    }
    const l = Math.hypot(lejos.x - cx, lejos.y - cy) || 1;
    const s = (dist / (i + 1)) * 0.5;
    cx += ((lejos.x - cx) / l) * s;
    cy += ((lejos.y - cy) / l) * s;
  }
  const dentro = o.map((q) => ({ x: q.x - cx, y: q.y - cy, r: q.r }));
  return { dentro, R: Math.max(0, ...dentro.map((q) => Math.hypot(q.x, q.y) + q.r)) };
}

const escalar = (z: Racimo, k: number, margen: number): Omit<Disco, "x" | "y"> => ({
  R: (z.R * k) / 10 + margen,
  dentro: z.dentro.map((q) => ({ x: (q.x * k) / 10, y: (q.y * k) / 10, r: (q.r * k) / 10 })),
});

/** Las unidades del lienzo que mide un pixel: los nombres van en px y no encogen. */
export type Medida = { W?: number; H?: number; u?: number };

/** Lo que ocupa debajo de un disco su porcentaje y su nombre, en px. */
export const ALTO_ETIQUETA = 42;

/** El valor mas alto de k para el que `cabe` devuelve algo, y ese algo. */
function apurar<T>(cabe: (k: number) => T | null, min: number, max: number): T | null {
  let mejor = cabe(min);
  if (!mejor) return null;
  let a = min;
  let b = max;
  for (let i = 0; i < 9; i++) {
    const k = (a + b) / 2;
    const q = cabe(k);
    if (q) {
      mejor = q;
      a = k;
    } else b = k;
  }
  return mejor;
}

/** Los repartos en filas: todos hasta siete grupos; con mas, solo sin cambiar el orden. */
function repartos(n: number): number[][][] {
  const out: number[][][] = [];
  if (n <= 7) {
    for (let m = 0; m < 3 ** n; m++) {
      const f: number[][] = [[], [], []];
      for (let i = 0, q = m; i < n; i++, q = Math.floor(q / 3)) f[q % 3].push(i);
      if (f[0].length === 0 || (f[1].length === 0 && f[2].length > 0)) continue;
      out.push(f.filter((r) => r.length > 0));
    }
    return out;
  }
  for (let m = 0; m < 1 << (n - 1); m++) {
    const f = [[0]];
    for (let i = 1; i < n; i++) {
      if ((m >> (i - 1)) & 1) f.push([i]);
      else f[f.length - 1].push(i);
    }
    if (f.length <= 5) out.push(f);
  }
  return out;
}

/**
 * Los grupos en filas, con su nombre debajo y las burbujas lo mas grandes que quepan.
 * El area sigue siendo el peso, a la misma escala en todos los grupos.
 */
export function colocarGrupos(
  grupos: Grupo[],
  pesos: number[],
  { W = LIENZO.W, H = LIENZO.H, u = 2.7 }: Medida = {},
): Disco[] {
  const n = grupos.length;
  if (n === 0) return [];
  const raws = grupos.map((g) => racimo(g.miembros.map((i) => pesos[i])));
  const anchos = grupos.map((g) => (g.nombre.length * 7 + 8) * u);
  const etiqueta = ALTO_ETIQUETA * u;
  const hueco = 8 * u;
  const todos = repartos(n);

  const probarK = (k: number) => {
    const c = raws.map((z, i) => {
      const d = escalar(z, k, 6 * u);
      return { ...d, w: Math.max(2 * d.R, anchos[i]) };
    });
    let mejor: { coste: number; alto: number; filas: number[][] } | null = null;
    for (const filas of todos) {
      let alto = (filas.length - 1) * hueco;
      let desorden = 0;
      let previo = Infinity;
      let cabe = true;
      for (const f of filas) {
        let w = (f.length - 1) * hueco;
        let R = 0;
        let peso = 0;
        for (const i of f) {
          w += c[i].w;
          R = Math.max(R, c[i].R);
          peso += grupos[i].peso;
        }
        if (w > W) {
          cabe = false;
          break;
        }
        alto += 2 * R + etiqueta;
        if (peso > previo) desorden += 30 * u;
        previo = peso;
      }
      if (!cabe || alto > H) continue;
      if (!mejor || alto + desorden < mejor.coste) mejor = { coste: alto + desorden, alto, filas };
    }
    return mejor && { c, ...mejor };
  };
  const q = apurar(probarK, 2, 90) ?? {
    // Mas grupos de los que caben: una rejilla, aunque se toquen.
    c: raws.map((z) => ({ ...escalar(z, 6, 6 * u), w: W / 4 })),
    alto: H,
    filas: Array.from({ length: Math.ceil(n / 4) }, (_, f) =>
      Array.from({ length: Math.min(4, n - f * 4) }, (_, i) => f * 4 + i),
    ),
  };

  const out: Disco[] = [];
  const aire = Math.max(0, (H - q.alto) / (q.filas.length + 1));
  let y = aire;
  for (const f of q.filas) {
    const R = Math.max(...f.map((i) => q.c[i].R));
    const lado = Math.max(0, (W - f.reduce((a, i) => a + q.c[i].w, 0)) / (f.length + 1));
    let x = lado;
    for (const i of f) {
      out[i] = { x: x + q.c[i].w / 2, y: y + R, R: q.c[i].R, dentro: q.c[i].dentro };
      x += q.c[i].w + lado;
    }
    y += 2 * R + etiqueta + hueco + aire;
  }
  return out;
}

/**
 * Un grupo abierto: ocupa la vista y los demas quedan debajo, en fila, como lunas a su
 * escala entre ellas. `base` es la colocacion de `colocarGrupos`.
 */
export function abrirGrupo(
  base: Disco[],
  grupos: Grupo[],
  pesos: number[],
  abierto: number,
  { W = LIENZO.W, H = LIENZO.H, u = 2.7 }: Medida = {},
): Disco[] {
  const otros = base.map((_, i) => i).filter((i) => i !== abierto);
  const alto = otros.length > 0 ? 84 * u : 0;
  const Rmax = Math.min(W / 2 - 4 * u, (H - alto - (ALTO_ETIQUETA + 8) * u) / 2);
  const z = racimo(grupos[abierto].miembros.map((i) => pesos[i]));
  const mayor = Math.max(...z.dentro.map((q) => q.r));
  const k = Math.min(((Rmax - 9 * u) / z.R) * 10, ((92 * u) / mayor) * 10);
  const out: Disco[] = [];
  out[abierto] = { ...escalar(z, k, 9 * u), x: W / 2, y: 4 * u + Rmax };
  const paso = W / Math.max(1, otros.length);
  const luna = Math.min(27 * u, (paso - 6 * u) / 2);
  const grande = Math.max(1, ...otros.map((i) => base[i].R));
  otros.forEach((i, m) => {
    const R = Math.max(Math.min(17 * u, luna), luna * Math.sqrt(base[i].R / grande));
    const s = R / base[i].R;
    out[i] = {
      x: paso * (m + 0.5),
      y: H - 20 * u - luna,
      R,
      dentro: base[i].dentro.map((q) => ({ x: q.x * s, y: q.y * s, r: q.r * s })),
    };
  });
  return out;
}
