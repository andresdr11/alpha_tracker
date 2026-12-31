/**
 * Lo que sabe el formulario "Add transaction": que se pide para cada tipo de
 * movimiento y como se lee un numero tecleado en el movil.
 *
 * NO valida nada financiero (precio contra valor liquidativo, caja contra el
 * saldo de la app, fecha de valor): eso es de `notebook/importadores/cola.py`,
 * que corre en el sync. Aqui solo se evita mandar basura.
 */

export type Operacion =
  | "compra" | "venta" | "ingreso" | "retirada" | "interes" | "dividendo" | "comision" | "impuesto";

export const OPERACIONES: {
  id: Operacion;
  label: string;
  /** Pide fondo y participaciones. */
  fondo: boolean;
}[] = [
  { id: "compra", label: "Buy fund", fondo: true },
  { id: "venta", label: "Sell fund", fondo: true },
  { id: "ingreso", label: "Deposit", fondo: false },
  { id: "retirada", label: "Withdrawal", fondo: false },
  { id: "interes", label: "Interest", fondo: false },
  { id: "dividendo", label: "Dividend", fondo: false },
  { id: "comision", label: "Fee", fondo: false },
  { id: "impuesto", label: "Tax", fondo: false },
];

/**
 * "1.250,4387" -> 1250.4387, "1250.4387" -> 1250.4387, "3.500" -> 3500.
 *
 * Con coma, la coma es el decimal y los puntos son millares (como la app de
 * MyInvestor). Sin coma, un punto es decimal salvo que lo que le sigue sean
 * grupos de tres cifras exactos ("3.500", "1.234.567"), que en espanol son
 * millares. Es ambiguo por naturaleza ("161.292"), por eso el formulario
 * ensena de vuelta lo que ha entendido antes de guardar.
 */
export function parseNumero(texto: string): number | null {
  const t = texto.trim().replace(/\s/g, "");
  if (!t) return null;
  let limpio: string;
  if (t.includes(",")) {
    if (!/^\d{1,3}(\.\d{3})*(,\d+)?$|^\d+(,\d+)?$/.test(t)) return null;
    limpio = t.replace(/\./g, "").replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(t)) {
    limpio = t.replace(/\./g, "");
  } else if (/^\d+(\.\d+)?$/.test(t)) {
    limpio = t;
  } else {
    return null;
  }
  const n = Number(limpio);
  return Number.isFinite(n) ? n : null;
}

/** Hoy en la zona de quien mira, como YYYY-MM-DD (toISOString daria el dia UTC). */
export function hoyISO(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** 'isin:ES0165265002' -> 'ES0165265002'; cualquier otra cosa, null. */
export function isinDe(instrumentId: string | null | undefined): string | null {
  return instrumentId?.startsWith("isin:") ? instrumentId.slice(5) : null;
}

/** Un ISIN: 2 letras, 9 alfanumericos y un digito de control. */
export function isinValido(s: string): boolean {
  return /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(s.trim().toUpperCase());
}
