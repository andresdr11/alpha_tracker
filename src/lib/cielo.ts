// Solo `import type`: lo ejecutan tambien las pruebas con Node a secas.
import type { FaseBolsa } from "./market";

/**
 * El cielo de la vista movil (decision 0013): el planeta sigue a la bolsa de Nueva York.
 * Amanece en el pre-market, es de dia con la sesion abierta, anochece en el after-hours
 * y de noche, con la bolsa cerrada, se ven las ciudades encendidas.
 *
 * Aqui solo se decide de que color es la luz; pintarla es cosa de `cristal.ts`. Los
 * colores del cielo no son nunca verde ni rojo: eso es rendimiento.
 */

export type Rgb = [number, number, number];
export type Luz = {
  /** El borde encendido del planeta y su resplandor, en lineal. */
  c1: Rgb;
  c2: Rgb;
  /** 0 noche (ciudades y estrellas), 1 pleno dia (oceano y nubes). */
  dia: number;
  /** Cuanto brilla el sol en el borde; 0 si no esta. */
  sol: number;
  /** Por donde anda el sol, en radianes desde lo alto. */
  giro: number;
};

export const rgb = (h: string): Rgb =>
  [1, 3, 5].map((i) => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 1.5)) as Rgb;

/** La jornada: 0 abre el pre-market, .34 la sesion, .75 cierra y 1.2 es noche cerrada. */
const PASOS: [number, string, string, number, number, number][] = [
  [0, "#ff9a52", "#5a38e8", 0.12, 1.15, -0.46],
  [0.17, "#ffb765", "#7a4bff", 0.34, 1.45, -0.36],
  [0.36, "#8fdcff", "#2f74ff", 0.8, 1.15, -0.16],
  [0.55, "#5cd2ff", "#1f66ff", 1, 1, 0.02],
  [0.74, "#7fc4ff", "#3a62ff", 0.8, 1.1, 0.2],
  [0.85, "#e3a0ff", "#5a34ff", 0.36, 1.4, 0.36],
  [1, "#a985ff", "#3524b8", 0.12, 0.9, 0.46],
  [1.2, "#86a9ff", "#1c2f96", 0, 0, 0.3],
];

const mezcla = (a: number, b: number, q: number) => a + (b - a) * q;

export function cielo(hora: number): Luz {
  const t = Math.max(0, Math.min(1.2, hora));
  const i = Math.max(1, PASOS.findIndex((p) => p[0] >= t));
  const a = PASOS[i - 1];
  const b = PASOS[i];
  const q = (t - a[0]) / (b[0] - a[0]);
  const [a1, b1, a2, b2] = [rgb(a[1]), rgb(b[1]), rgb(a[2]), rgb(b[2])];
  return {
    c1: a1.map((v, n) => mezcla(v, b1[n], q)) as Rgb,
    c2: a2.map((v, n) => mezcla(v, b2[n], q)) as Rgb,
    dia: mezcla(a[3], b[3], q),
    sol: mezcla(a[4], b[4], q),
    giro: mezcla(a[5], b[5], q),
  };
}

export type FaseCielo = FaseBolsa;
export const FASES: { id: FaseCielo; nombre: string; hora: number }[] = [
  { id: "pre", nombre: "Pre-market", hora: 0.17 },
  { id: "open", nombre: "Open", hora: 0.55 },
  { id: "post", nombre: "After-hours", hora: 0.86 },
  { id: "closed", nombre: "Closed", hora: 1.2 },
];
export const horaDe = (f: FaseCielo) => FASES.find((x) => x.id === f)!.hora;

/**
 * La fase que pinta el cielo. Manda Nueva York; si la cartera no tiene nada alli, la
 * bolsa que tenga. Con Nueva York cerrada y Europa abierta, amanece.
 */
export function faseCielo(estados: { nombre: string; fase: FaseBolsa }[]): FaseCielo | null {
  if (estados.length === 0) return null;
  const ny = estados.find((e) => e.nombre === "New York");
  if (!ny) return estados.find((e) => e.fase !== "closed")?.fase ?? "closed";
  if (ny.fase === "closed" && estados.some((e) => e.fase === "open")) return "pre";
  return ny.fase;
}

/** Dia de la semana y hora (con decimales) en Nueva York. */
function enNuevaYork(d: Date): { dia: string; h: number } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  return { dia: p.weekday, h: Number(p.hour) + Number(p.minute) / 60 };
}

/**
 * La hora del cielo en un instante: es lo que se ve al recorrer el grafico de 1D. Va por el
 * reloj de Nueva York (pre-market de 4:00 a 9:30, sesion hasta las 16:00, after-hours hasta
 * las 20:00); la mañana europea, antes, es la del amanecer. null si la marca no lleva hora.
 */
export function horaDeInstante(stamp: string): number | null {
  const d = stamp.includes("T") ? new Date(stamp) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  const { h } = enNuevaYork(d);
  const tramo = (a: number, b: number, x: number, y: number) => x + ((h - a) / (b - a)) * (y - x);
  if (h < 2 || h >= 20) return 1.2;
  if (h < 4) return 0;
  if (h < 9.5) return tramo(4, 9.5, 0, 0.33);
  if (h < 16) return tramo(9.5, 16, 0.36, 0.74);
  return tramo(16, 20, 0.78, 1.04);
}

/** La luz de las secciones que no son Home: un color propio, a media tarde. */
export function luzFija(c1: string, c2?: string, extra: Partial<Luz> = {}): Luz {
  const uno = rgb(c1);
  return { c1: uno, c2: c2 ? rgb(c2) : (uno.map((v) => v * 0.45) as Rgb), dia: 0.5, sol: 1, giro: -0.3, ...extra };
}

/** Mientras no hay cotizaciones, el reloj de Nueva York (sin festivos). Solo un adelanto. */
export function fasePorReloj(ahora: Date): FaseCielo {
  const { dia, h } = enNuevaYork(ahora);
  if (dia === "Sat" || dia === "Sun" || h < 4 || h >= 20) return "closed";
  return h < 9.5 ? "pre" : h < 16 ? "open" : "post";
}
