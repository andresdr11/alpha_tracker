import { signedEur } from "@/lib/calc";

/**
 * Un sync parado porque SnapTrade va por detras, no porque algo este roto.
 *
 * Lo escribe `notebook/motor.py` (`movimientos_pendientes`) al final del
 * mensaje de error, en una sola linea, porque `record_failure.py` solo conserva
 * la ultima linea del traceback:
 *
 *   ...Se actualizara solo. [movimientos_pendientes; broker=DEGIRO; importe=600.00; hasta=2026-11-21]
 *
 * Es el unico acoplamiento entre el motor y la web. El formato esta fijado por
 * `TestMovimientosPendientes` en notebook/test_motor.py; si se cambia uno, hay
 * que cambiar el otro.
 *
 * Desde la decision 0014 un ingreso o una retirada sueltos ya no llegan aqui (el motor
 * los apunta como provisionales): queda lo que no se puede suponer.
 *
 * No relaja nada: el sync SIGUE parando y la web SIGUE enseñando el ultimo sync
 * bueno. Publicar el efectivo nuevo sin su movimiento enseñaria una ganancia que
 * no existe. Esto solo dice POR QUE se espera, y que se arregla solo.
 */
export type AvisoPendiente = {
  broker: string;
  /** Efectivo con signo, o null si el desvio no es solo de caja (compra/venta pendiente). */
  importe: number | null;
  /** Ultimo dia del que SnapTrade tiene movimientos (ISO). */
  hasta: string;
};

const MARCA =
  /\[movimientos_pendientes; broker=([^;\]]+); importe=(-?\d+(?:\.\d+)?)?; hasta=(\d{4}-\d{2}-\d{2})\]/;

export function avisoMovimientosPendientes(
  message: string | null | undefined,
): AvisoPendiente | null {
  const m = message ? MARCA.exec(message) : null;
  if (!m) return null;
  return {
    broker: m[1],
    importe: m[2] === undefined ? null : Number(m[2]),
    hasta: m[3],
  };
}

/** «21 Nov». Sin zona horaria: es un dia de calendario, no un instante. */
export function diaCorto(iso: string): string {
  const [y, mo, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, mo - 1, d)).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

/**
 * La frase corta, con el broker y el importe delante.
 *
 * "deposit" / "withdrawal" es una INFERENCIA: el motor solo sabe que falta
 * efectivo puro (las posiciones cuadran), no de que. Con signo positivo lo
 * normal es un ingreso; con negativo, una retirada. Un dividendo o una
 * comision tambien cabrian, pero son raros frente a lo que mueve el usuario.
 * Sin importe (desvio que no es solo de caja) no se nombra ninguno.
 */
export function textoAviso(a: AvisoPendiente): string {
  if (a.importe === null) return `${a.broker}: waiting for movements to arrive`;
  const que = a.importe >= 0 ? "deposit" : "withdrawal";
  return `${a.broker}: waiting for your ${signedEur(a.importe)} ${que} to arrive`;
}

/** La explicacion completa, para el tooltip. Aqui si va la fecha del historial. */
export function detalleAviso(a: AvisoPendiente): string {
  return (
    `${a.broker} already has this on its side, but SnapTrade has not reported the ` +
    `movement yet — its movement list only reaches ${diaCorto(a.hasta)}. ` +
    `You are seeing the last sync that worked. It will update by itself.`
  );
}
