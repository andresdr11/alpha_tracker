// Solo `import type`: lo ejecutan tambien las pruebas con Node a secas.
import type { Point } from "./calc";
import type { Txn } from "./data";
import type { Barras } from "./indices";

/**
 * El historico de precio de UNA posicion, para su ficha.
 *
 * Es dato de mercado, no un calculo de la cartera: el precio de cierre de cada
 * sesion, tal como lo da Yahoo, en la moneda del instrumento. Lo que es de la
 * cartera —coste, P&L, peso, dividendos— sigue saliendo del motor y de
 * `revalue()`; aqui solo se coloca encima de la curva.
 */
export type Historico = {
  /**
   * Un cierre por sesion, dia AAAA-MM-DD (el de la bolsa), en orden. Diario en
   * los ultimos años; antes, uno de cada pocos (ver `compactarAntiguo`).
   */
  puntos: Point[];
  /** El cierre mas alto de TODA la serie diaria, medido antes de compactarla. */
  maximo: Point | null;
  /**
   * Para un instrumento que no cotiza en euros: cuantas unidades de su moneda
   * vale un euro el dia de cada punto (EURUSD=X de Yahoo, el mismo par que usan
   * el notebook y `revalue`), alineado uno a uno con `puntos`. null si cotiza en
   * euros o Yahoo no lo dio.
   */
  fx: (number | null)[] | null;
  /** El maximo historico EN EUROS (cada cierre a su cambio), sobre la serie diaria completa. */
  maximoEur: Point | null;
  /** Moneda del precio segun Yahoo. Si no es la de la posicion, no se dibuja el coste medio. */
  moneda: string | null;
  nombre: string | null;
  bolsa: string | null;
  /** `instrumentType` de Yahoo: "EQUITY", "ETF", "MUTUALFUND"... */
  tipo: string | null;
};

const diaDe = (sec: number) => new Date(sec * 1000).toISOString().slice(0, 10);

const formatosDia = new Map<string, Intl.DateTimeFormat>();
/** El dia (AAAA-MM-DD) de un instante en la zona `tz`; sin zona, el dia UTC. */
export function diaEnZona(sec: number, tz?: string | null): string {
  if (!tz) return diaDe(sec);
  let f = formatosDia.get(tz);
  if (!f) {
    // en-CA escribe las fechas como AAAA-MM-DD.
    f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
    formatosDia.set(tz, f);
  }
  return f.format(new Date(sec * 1000));
}

/**
 * Las velas diarias como serie: un punto por dia, el de la BOLSA (`tz`, el
 * `exchangeTimezoneName` de Yahoo), como `fecha_de_barra` en el notebook. Para
 * acciones da igual que el dia UTC (abren a las 08:00 o las 14:30 UTC), pero una
 * vela de divisas lleva la medianoche de Londres: en verano son las 23:00 UTC del
 * dia ANTERIOR, y en UTC cada cambio caeria un dia antes. Si dos velas caen el
 * mismo dia —la de la sesion y la del precio de ahora— manda la ultima.
 */
export function puntosDeBarras(barras: Barras, tz?: string | null, decimales = 4): Point[] {
  const k = 10 ** decimales;
  const out: Point[] = [];
  for (const [t, c] of barras) {
    const date = diaEnZona(t, tz);
    const v = Math.round(c * k) / k;
    if (out.length && out[out.length - 1].date === date) out[out.length - 1] = { date, value: v };
    else if (!out.length || date > out[out.length - 1].date) out.push({ date, value: v });
  }
  return out;
}

/**
 * El precio de ahora sobre el historico: si es de un dia posterior al ultimo
 * cierre se añade, si es del mismo dia lo sustituye. Si es ANTERIOR (un fondo
 * cuyo liquidativo llega con dias de retraso) no se toca nada: reescribir el
 * ultimo punto con un precio del martes le pondria la etiqueta del jueves.
 */
export function conPrecioDeAhora(puntos: Point[], precio: number | null, atSec: number | null): Point[] {
  if (!puntos.length || precio == null || atSec == null) return puntos;
  const dia = diaDe(atSec);
  const ultimo = puntos[puntos.length - 1];
  if (dia > ultimo.date) return [...puntos, { date: dia, value: precio }];
  if (dia === ultimo.date) return [...puntos.slice(0, -1), { date: dia, value: precio }];
  return puntos;
}

/**
 * Menos puntos para dibujar, la misma forma.
 *
 * 29 años de Amazon son 7.430 cierres para un grafico de unos 1.000 pixeles de
 * ancho: mas de siete por pixel. Se queda el ULTIMO cierre de cada tramo (lo que
 * vale el periodo al acabar, como una vela semanal) y siempre el primero y el
 * ultimo de la serie, para que el rendimiento del rango no cambie al aligerar.
 * Por debajo de `max` devuelve la misma serie.
 */
export function aligerar(puntos: Point[], max = 900): Point[] {
  if (puntos.length <= max) return puntos;
  const paso = Math.ceil((puntos.length - 1) / (max - 1));
  const out: Point[] = [puntos[0]];
  for (let i = paso; i < puntos.length - 1; i += paso) out.push(puntos[i]);
  out.push(puntos[puntos.length - 1]);
  return out;
}

export type Operacion = { date: string; tipo: "buy" | "sell"; importe: number };

/** Una moneda que no es el euro y cuantas unidades suyas vale un euro hoy. */
export type OtraMoneda = { codigo: string; tasa: number };

/**
 * El importe de un movimiento en la moneda que se mira. En euros, el del motor.
 * En otra moneda, el ORIGINAL si el movimiento se hizo en ella (una compra de AMZN
 * en DEGIRO son 329,25 USD de verdad, no 300,15 EUR al cambio de hoy); si se hizo
 * en otra, el de euros al cambio de hoy.
 */
export function importeEn(t: Txn, moneda?: OtraMoneda | null): number | null {
  if (!moneda) return t.amount_eur;
  if ((t.currency ?? "").toUpperCase() === moneda.codigo && t.amount_orig != null) return t.amount_orig;
  return t.amount_eur == null ? null : t.amount_eur * moneda.tasa;
}

/** Compras y ventas de la posicion, con su importe (positivo) en la moneda que se mira. */
export function operaciones(txns: Txn[], moneda?: OtraMoneda | null): Operacion[] {
  const out: Operacion[] = [];
  for (const t of txns) {
    if (t.type !== "buy" && t.type !== "sell") continue;
    const v = importeEn(t, moneda);
    if (v == null) continue;
    out.push({ date: t.date.slice(0, 10), tipo: t.type === "buy" ? "buy" : "sell", importe: Math.abs(v) });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

export type Marca = { i: number; compras: number; ventas: number; nCompras: number; nVentas: number };

/**
 * Donde cae cada operacion en la curva que se dibuja.
 *
 * En la primera sesion del tramo con fecha igual o posterior a la de la orden: una
 * compra un sabado (un fondo) se ejecuta el lunes. Con la serie aligerada, en el
 * punto que cierra su tramo. Las operaciones de antes de la ventana no se pintan
 * (no hay donde), y varias en el mismo punto se suman en una sola marca.
 */
export function marcasEnCurva(puntos: Point[], ops: Operacion[]): Marca[] {
  if (!puntos.length) return [];
  const inicio = puntos[0].date.slice(0, 10);
  const porIndice = new Map<number, Marca>();
  // El recorrido avanza a la vez por las dos listas: las operaciones tienen que
  // ir en orden, y no se confia en que quien llama las pase asi.
  const ordenadas = [...ops].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const cents = (x: number) => Math.round(x * 100) / 100;
  let k = 0;
  for (const op of ordenadas) {
    if (op.date < inicio) continue;
    while (k < puntos.length - 1 && puntos[k].date.slice(0, 10) < op.date) k++;
    const m = porIndice.get(k) ?? { i: k, compras: 0, ventas: 0, nCompras: 0, nVentas: 0 };
    if (op.tipo === "buy") {
      m.compras = cents(m.compras + op.importe);
      m.nCompras++;
    } else {
      m.ventas = cents(m.ventas + op.importe);
      m.nVentas++;
    }
    porIndice.set(k, m);
  }
  return [...porIndice.values()].sort((a, b) => a.i - b.i);
}

/** Maximo historico (el cierre mas alto) y su dia. */
export function maximoHistorico(puntos: Point[]): Point | null {
  let best: Point | null = null;
  for (const p of puntos) if (!best || p.value > best.value) best = p;
  return best;
}

/** Minimo y maximo de cierre desde `desde` (AAAA-MM-DD) hasta el final. */
export function rangoDesde(puntos: Point[], desde: string): { min: number; max: number } | null {
  let min = Infinity;
  let max = -Infinity;
  for (const p of puntos) {
    if (p.date.slice(0, 10) < desde) continue;
    if (p.value < min) min = p.value;
    if (p.value > max) max = p.value;
  }
  return Number.isFinite(min) ? { min, max } : null;
}

/** La serie de precio como rendimiento acumulado (%), que es lo que miden las estadisticas de `calc`. */
export function comoRendimiento(puntos: Point[]): Point[] {
  const p0 = puntos[0]?.value;
  if (!p0) return [];
  return puntos.map((p) => ({ date: p.date, value: (p.value / p0 - 1) * 100 }));
}

/**
 * Diario desde `desde` (AAAA-MM-DD); antes, uno de cada `paso` y siempre el
 * primero.
 *
 * Es lo que viaja del servidor a la ficha. 29 años de Amazon son 7.430 cierres,
 * ~260 KB, y lo antiguo solo se ve en "Max", que de todas formas se dibuja con
 * unos 900 puntos (`aligerar`). Los rangos hasta 5 años y las estadisticas de 1
 * año siguen teniendo todas sus sesiones.
 */
export function compactarAntiguo(puntos: Point[], desde: string, paso = 5): Point[] {
  const out: Point[] = [];
  let k = 0;
  for (let i = 0; i < puntos.length; i++) {
    const p = puntos[i];
    if (p.date.slice(0, 10) >= desde) {
      out.push(p);
      continue;
    }
    if (k % paso === 0) out.push(p);
    k++;
  }
  return out;
}

/** Rendimiento de precio de un tramo, del primer cierre al ultimo (%). */
export function rendimientoTramo(tramo: Point[]): number | null {
  if (tramo.length < 2 || !tramo[0].value) return null;
  return (tramo[tramo.length - 1].value / tramo[0].value - 1) * 100;
}

/** `k` meses despues del dia y/m/d, en epoch ms; el 31 de enero + 1 mes es el 28 de febrero. */
function sumarMeses(y: number, m: number, d: number, k: number): number {
  const t = new Date(Date.UTC(y, m - 1 + k, 1));
  const ultimo = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  return Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), Math.min(d, ultimo));
}

/**
 * Cuanto tiempo va de `desde` a `hasta` (AAAA-MM-DD), en años, meses y dias de
 * calendario: lo que se lee en "Held 1 yr 4 mo". Se cuentan los meses enteros que
 * caben (sumando meses de calendario, como se cuenta a mano) y el resto en dias:
 * del 31 de enero al 1 de marzo va 1 mes y 1 dia, no 1 mes y -2 dias.
 */
export function tenencia(desde: string, hasta: string): { anios: number; meses: number; dias: number } {
  const [y1, m1, d1] = desde.slice(0, 10).split("-").map(Number);
  const [y2, m2, d2] = hasta.slice(0, 10).split("-").map(Number);
  const fin = Date.UTC(y2, m2 - 1, d2);
  if (fin < Date.UTC(y1, m1 - 1, d1)) return { anios: 0, meses: 0, dias: 0 };
  let meses = (y2 - y1) * 12 + (m2 - m1);
  while (meses > 0 && sumarMeses(y1, m1, d1, meses) > fin) meses--;
  const dias = Math.round((fin - sumarMeses(y1, m1, d1, meses)) / 86_400_000);
  return { anios: Math.floor(meses / 12), meses: meses % 12, dias };
}

/**
 * La tasa de cada punto: la del ultimo dia con cambio en o antes de su fecha (un
 * festivo de la bolsa no tiene por que serlo del mercado de divisas, y al reves).
 * null antes del primer cambio conocido.
 */
export function alinearTasas(puntos: Point[], tasas: Point[]): (number | null)[] {
  const out: (number | null)[] = [];
  let k = -1;
  for (const p of puntos) {
    const d = p.date.slice(0, 10);
    while (k + 1 < tasas.length && tasas[k + 1].date.slice(0, 10) <= d) k++;
    out.push(k >= 0 && tasas[k].value > 0 ? tasas[k].value : null);
  }
  return out;
}

/**
 * El precio en euros: cada cierre dividido por el cambio de SU dia, como el motor
 * valora una posicion en dolares en el pasado. Desde `diaAhora` (el dia del precio
 * en vivo) se usa `tasaAhora`, el cambio de la misma lectura con la que `revalue()`
 * calcula el valor del KPI: asi el ultimo punto por los titulos es ese valor.
 * Los puntos sin cambio conocido (antes del primero: EURUSD=X empieza en 2003) no
 * se pueden convertir y se quedan fuera.
 */
export function aEuros(
  puntos: Point[],
  tasas: (number | null)[],
  diaAhora: string | null,
  tasaAhora: number | null,
): Point[] {
  const out: Point[] = [];
  puntos.forEach((p, i) => {
    const enVivo = diaAhora != null && tasaAhora != null && tasaAhora > 0 && p.date.slice(0, 10) >= diaAhora;
    const t = enVivo ? tasaAhora : (tasas[i] ?? null);
    if (t == null || !(t > 0)) return;
    out.push({ date: p.date, value: p.value / t });
  });
  return out;
}

/**
 * La jornada de hoy de UN instrumento, para el 1D de su ficha: sus velas de 5 minutos, con
 * pre-market y after-hours, y al final el precio de ahora. Solo el ultimo dia que tenga
 * velas, en la zona de su bolsa. `escala` pasa el precio a la moneda que se mira.
 */
export function puntosDeHoy(o: {
  velas: [number, number][];
  fuera: [number, number][];
  tz: string | null | undefined;
  precio: number | null;
  atSec: number | null;
  escala: number;
}): Point[] {
  const todas = [...o.velas, ...o.fuera].sort((a, b) => a[0] - b[0]);
  if (o.precio != null && o.atSec != null && (!todas.length || o.atSec > todas[todas.length - 1][0]))
    todas.push([o.atSec, o.precio]);
  if (!todas.length) return [];
  const hoy = diaEnZona(todas[todas.length - 1][0], o.tz);
  return todas
    .filter(([t]) => diaEnZona(t, o.tz) === hoy)
    .map(([t, v]) => ({ date: new Date(t * 1000).toISOString(), value: v * o.escala }));
}
