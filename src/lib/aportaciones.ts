/**
 * Lo que entra y sale de la cartera, mes a mes y dia a dia, para la tarjeta
 * "Contributions" de la vista movil. Sin React.
 *
 * Sale de los MISMOS movimientos (ingresos y retiradas, ya en euros) que lista la
 * vista de escritorio: aqui solo se agrupan y se suman, asi que las casillas y el
 * detalle de sus dias no pueden decir cosas distintas.
 */

export type Movimiento = { fecha: string; importe: number };

type Fila = { date: string; type: string; amount_eur: number | null };

/** Ingresos (+) y retiradas (-), del mas antiguo al mas reciente. */
export function movimientos(filas: Fila[]): Movimiento[] {
  return filas
    .filter((t) => (t.type === "dep" || t.type === "wdw") && t.amount_eur)
    .map((t) => ({ fecha: t.date.slice(0, 10), importe: t.amount_eur as number }))
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
}

const centimos = (n: number) => Math.round(n * 100) / 100;

export type Suma = { neto: number; entra: number; sale: number };

export function sumar(lista: Movimiento[]): Suma {
  let entra = 0;
  let sale = 0;
  for (const m of lista) {
    if (m.importe > 0) entra += m.importe;
    else sale -= m.importe;
  }
  return { neto: centimos(entra - sale), entra: centimos(entra), sale: centimos(sale) };
}

/** Los movimientos de un mes ("2026-10") o de un año ("2026"). */
export function deEsePeriodo(lista: Movimiento[], periodo: string): Movimiento[] {
  return lista.filter((m) => m.fecha.startsWith(`${periodo}-`));
}

/** Del primer mes con movimiento al de hoy. */
export function limites(lista: Movimiento[], hoy: string): { desde: string; hasta: string } | null {
  if (lista.length === 0) return null;
  const ultimo = lista[lista.length - 1].fecha.slice(0, 7);
  const actual = hoy.slice(0, 7);
  return { desde: lista[0].fecha.slice(0, 7), hasta: ultimo > actual ? ultimo : actual };
}

/** Los años que hay que ofrecer, el mas reciente primero. */
export function años(l: { desde: string; hasta: string }): number[] {
  const a = Number(l.desde.slice(0, 4));
  const b = Number(l.hasta.slice(0, 4));
  return Array.from({ length: b - a + 1 }, (_, i) => b - i);
}

export type Casilla = {
  /** "2026-10" */
  mes: string;
  /** null: antes de empezar o todavia por venir. Un mes sin movimientos es 0. */
  neto: number | null;
  /** Intensidad, de 1 a 3 contra el mes mas grande del año; 0 si no se movio nada. */
  nivel: 0 | 1 | 2 | 3;
};

export function casillas(lista: Movimiento[], año: number, l: { desde: string; hasta: string }): Casilla[] {
  const netos = Array.from({ length: 12 }, (_, i) => {
    const mes = `${año}-${String(i + 1).padStart(2, "0")}`;
    return { mes, neto: mes < l.desde || mes > l.hasta ? null : sumar(deEsePeriodo(lista, mes)).neto };
  });
  const mayor = Math.max(...netos.map((c) => Math.abs(c.neto ?? 0)));
  return netos.map((c) => {
    const parte = c.neto ? Math.abs(c.neto) / mayor : 0;
    return { ...c, nivel: parte === 0 ? 0 : parte >= 0.66 ? 3 : parte >= 0.33 ? 2 : 1 };
  });
}

/** El mes de al lado, o null si se sale de lo que hay. */
export function mesVecino(mes: string, paso: 1 | -1, l: { desde: string; hasta: string }): string | null {
  const t = Number(mes.slice(0, 4)) * 12 + Number(mes.slice(5, 7)) - 1 + paso;
  const v = `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
  return v < l.desde || v > l.hasta ? null : v;
}

const DIAS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "Friday". Un dia sin hora no tiene zona: UTC de punta a punta. */
export function diaSemana(fecha: string): string {
  return DIAS[new Date(`${fecha}T00:00:00Z`).getUTCDay()];
}
