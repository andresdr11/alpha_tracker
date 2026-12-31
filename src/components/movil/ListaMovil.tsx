"use client";

import { useState } from "react";
import Link from "next/link";
import type { Position } from "@/lib/data";
import { esIsin, eur, fmtUnidades, nombreCorto, precioEn, signedEur, signedPct } from "@/lib/calc";
import { hrefPosicion } from "@/lib/rutas";
import { logoDe } from "@/components/Avatar";

/**
 * Las posiciones en Home (vista movil), como la cartera de DEGIRO: a la izquierda
 * el nombre y "ticker | precio x titulos" (el precio en la moneda del
 * instrumento); a la derecha el valor en euros y debajo lo que ha subido o bajado
 * hoy, en euros y en %. Mismas posiciones y mismas cifras que la tabla de
 * escritorio (`posicionesAMostrar()` en Dashboard); aqui solo se ordenan y se pintan.
 * De primeras salen cuatro; "See all" enseña las demas y el efectivo. Cada fila abre la
 * ficha de la posicion.
 */

function Logo({ p, logo }: { p: Position; logo: string | null }) {
  const src = logoDe(logo, p.description);
  const inicial = (nombreCorto(p.description) || p.ticker).replace(/[^A-Za-z0-9]/g, "").slice(0, 1).toUpperCase();
  return (
    <span className="m-logo" aria-hidden>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" />
      ) : (
        inicial
      )}
    </span>
  );
}

/**
 * De mejor a peor en el dia (el % que ya trae cada fila, no se recalcula nada), con
 * los fondos AL FINAL: no cotizan en tiempo real y casi siempre dicen +0,00%. Entre
 * dos filas iguales manda el valor, y los fondos van por valor entre ellos.
 */
export function ordenarPorRendimiento(positions: Position[]): Position[] {
  // "Sin precio en vivo": fondo (o ISIN) que hoy no se ha movido. Un ETF que cotiza
  // (GDX.MI, -0,16%) se ordena como cualquier accion.
  const esFondo = (p: Position) =>
    (p.kind === "fund" || esIsin(p.ticker)) && (p.day_pct == null || Math.abs(p.day_pct) < 0.005);
  const valor = (p: Position) => p.mkt_eur ?? 0;
  return [...positions].sort((a, b) => {
    const fa = esFondo(a);
    const fb = esFondo(b);
    if (fa !== fb) return fa ? 1 : -1;
    if (!fa) {
      const pa = a.day_pct ?? -Infinity;
      const pb = b.day_pct ?? -Infinity;
      if (pa !== pb) return pb - pa;
    }
    return valor(b) - valor(a);
  });
}

/** Las que se ven sin abrir la lista. */
const PRIMERAS = 4;

export default function ListaMovil({
  positions,
  logos,
  accountId,
  cashEur,
}: {
  positions: Position[];
  logos: Record<string, string | null>;
  accountId: string;
  cashEur: number | null;
}) {
  const [todas, setTodas] = useState(false);
  const filas = ordenarPorRendimiento(positions);
  const sobran = filas.length > PRIMERAS;
  const visibles = sobran && !todas ? filas.slice(0, PRIMERAS) : filas;
  const conEfectivo = visibles.length === filas.length && (cashEur ?? 0) >= 0.005;
  return (
    <section aria-label="Positions">
      <h2 className="m-seccion">
        Positions <span>{filas.length}</span>
      </h2>
      {filas.length === 0 ? (
        <p className="m-filas py-5 text-center text-[14px] text-text-dim">No positions yet. They appear after the first sync.</p>
      ) : (
        <ul className="m-filas">
          {visibles.map((p) => {
            const pct = p.day_pct ?? null;
            const dia = p.day_eur ?? null;
            const color = (pct ?? dia ?? 0) >= 0 ? "var(--pos)" : "var(--neg)";
            const etiqueta = [dia != null ? signedEur(dia) : null, pct != null ? `(${signedPct(pct)})` : null]
              .filter(Boolean)
              .join(" ");
            return (
              <li key={p.ticker}>
                <Link href={hrefPosicion(p.ticker, accountId)} className="m-fila-pos">
                  <Logo p={p} logo={logos[p.ticker] ?? null} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-600">{nombreCorto(p.description) || p.ticker}</span>
                    <span className="mt-[3px] block truncate text-[12px] text-text-muted tnum">
                      {!esIsin(p.ticker) && <span>{p.ticker} | </span>}
                      {precioEn(p.price, p.currency)}
                      {p.units != null && <span> × {fmtUnidades(p.units)}</span>}
                    </span>
                  </span>
                  <span className="shrink-0 text-right tnum">
                    <span className="block text-[15px] font-600">{eur(p.mkt_eur)}</span>
                    {etiqueta && (
                      <span className="mt-[3px] block text-[12px]" style={{ color }} aria-label={`Today ${etiqueta}`}>
                        {etiqueta}
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            );
          })}
          {conEfectivo && (
            <li key="efectivo">
              <div className="m-fila-pos">
                <span className="m-logo" aria-hidden>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/logos/efectivo.jpg" alt="" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-600">Cash</span>
                  <span className="mt-[3px] block text-[12px] text-text-muted">Ready to invest</span>
                </span>
                <span className="shrink-0 text-[15px] font-600 tnum">{eur(cashEur)}</span>
              </div>
            </li>
          )}
          {sobran && (
            <li key="todas">
              <button type="button" className="m-mas" aria-expanded={todas} onClick={() => setTodas((t) => !t)}>
                {todas ? "Show less" : "See all"}
              </button>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}
