"use client";

/**
 * El icono del pre-market, igual que el de Yahoo Finance (estilo iOS): un circulo
 * de fondo en naranja tenue y, encima, en plano y sin degradados, la flecha hacia
 * arriba, el palito, dos rayos en diagonal, medio sol y la barra del horizonte.
 */
export const NARANJA = "#F7952A";

export function IconoSol() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
      <circle cx="12" cy="12" r="12" fill={NARANJA} fillOpacity=".22" />
      <g fill={NARANJA}>
        <path d="M12 4.6 14.7 7.5H9.3Z" stroke={NARANJA} strokeWidth=".7" strokeLinejoin="round" />
        <rect x="11" y="9.3" width="2" height="2.9" rx=".7" />
        <rect x="6.6" y="10.7" width="1.7" height="2.9" rx=".6" transform="rotate(-45 7.45 12.15)" />
        <rect x="15.7" y="10.7" width="1.7" height="2.9" rx=".6" transform="rotate(45 16.55 12.15)" />
        <path d="M8.2 16.7a3.8 3.8 0 0 1 7.6 0Z" />
        <rect x="4.4" y="16.4" width="15.2" height="1.8" rx=".5" />
      </g>
    </svg>
  );
}

/** Luna del after-hours, con el mismo circulo de fondo que el sol (en azul tenue). */
export function IconoLuna() {
  const AZUL = "#9FB3FF";
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
      <circle cx="12" cy="12" r="12" fill={AZUL} fillOpacity=".2" />
      <path d="M16.4 14.6A5.2 5.2 0 1 1 9.9 7.6a4.3 4.3 0 0 0 6.5 7Z" fill={AZUL} />
    </svg>
  );
}
