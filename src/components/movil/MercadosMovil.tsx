"use client";

import { useEffect, useMemo, useState } from "react";
import HojaInferior from "@/components/movil/HojaInferior";
import { nivel, signedPct } from "@/lib/calc";
import { FASES, type FaseCielo, faseCielo, fasePorReloj } from "@/lib/cielo";
import { type EstadoBolsa, type QuotesPayload, cuentaAtras, estadoBolsas, resumenMercado } from "@/lib/market";
import { TIRA, type TiraPayload, cambioPct } from "@/lib/tira";
import { useAhora } from "@/lib/useAhora";

/**
 * En que fase esta la bolsa, para el cielo y para el sol o la luna de junto a la cifra. Sale
 * de la sesion que da Yahoo (`estadoBolsas`); solo mientras no hay cotizaciones, del reloj.
 */
export function useFase(quotes: QuotesPayload | null, tickers: string[]) {
  const ahora = useAhora(quotes?.fetchedAt ?? null);
  const estados = useMemo(() => estadoBolsas(quotes, tickers, ahora), [quotes, tickers, ahora]);
  const real = faseCielo(estados);
  // El reloj del navegador, solo tras montar: el servidor no sabe que hora es aqui.
  const [reloj, setReloj] = useState<FaseCielo | null>(null);
  useEffect(() => {
    const id = requestAnimationFrame(() => setReloj(fasePorReloj(new Date())));
    return () => cancelAnimationFrame(id);
  }, []);
  return { fase: real ?? reloj, estados };
}

const TITULO: Record<FaseCielo, string> = {
  pre: "Pre-market",
  open: "The market is open",
  post: "After-hours",
  closed: "The market is closed",
};
const COLOR: Record<FaseCielo, string> = { pre: "#ffc069", open: "#ffffff", post: "#e0acff", closed: "#a9c2ff" };

/** El sol o la luna de junto a la cifra: dice como esta la bolsa y abre los mercados. */
export function BotonFase({ fase, onClick }: { fase: FaseCielo | null; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      aria-label={fase ? `${TITULO[fase]}. See the markets` : "See the markets"}
      className="m-fase"
      style={fase ? { color: COLOR[fase] } : { opacity: 0 }}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {fase === "pre" || fase === "open" ? (
          <path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 3v1.5M12 19.500V21M3 12h1.500M19.5 12H21M5.6 5.600l1.1 1.100M17.3 17.300l1.1 1.100M18.4 5.600l-1.1 1.100M6.7 17.300l-1.1 1.1" />
        ) : (
          <path d="M19.5 14.500A8 8 0 1 1 9.5 4.500a6.5 6.5 0 0 0 10 10z" />
        )}
      </svg>
    </button>
  );
}

/** "New York closes in 2h 10m". Sin dato no se inventa una hora. */
function cuando(estados: EstadoBolsa[]): string | null {
  const r = resumenMercado(estados);
  if (!r.nombre || r.enSeg == null) return null;
  return `${r.nombre} ${r.fase === "open" ? "closes" : "opens"} in ${cuentaAtras(r.enSeg)}`;
}

export default function MercadosMovil({
  abierta,
  onCerrar,
  fase,
  estados,
  tira,
  cielo,
  onCielo,
}: {
  abierta: boolean;
  onCerrar: () => void;
  fase: FaseCielo | null;
  estados: EstadoBolsa[];
  tira: TiraPayload | null;
  /** El cielo que se esta viendo: el de ahora o el que se ha elegido mirar. */
  cielo: FaseCielo | null;
  onCielo: (f: FaseCielo) => void;
}) {
  const filas = TIRA.filter((d) => tira?.items[d.sim]);
  const sub = cuando(estados);
  return (
    <HojaInferior abierta={abierta} onCerrar={onCerrar} titulo={fase ? TITULO[fase] : "Markets"}>
      {sub && <p className="m-hoja-sub">{sub}</p>}
      {filas.length > 0 ? (
        <ul className="m-lista-simple">
          {filas.map((d) => {
            const it = tira!.items[d.sim];
            const pct = cambioPct(it);
            return (
              <li key={d.sim}>
                <span>
                  {d.nombre}
                  <small>{nivel(it.price, d.dec)}</small>
                </span>
                <b style={{ color: pct >= 0 ? "var(--pos)" : "var(--neg)" }}>{signedPct(pct)}</b>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="m-hoja-sub">Prices are not available right now.</p>
      )}
      <p className="m-hoja-sub mt-4">See the sky at</p>
      <div className="m-seg" role="group" aria-label="See the sky at">
        {FASES.map((f) => (
          <button key={f.id} type="button" aria-pressed={f.id === cielo} onClick={() => onCielo(f.id)}>
            {f.nombre}
          </button>
        ))}
      </div>
    </HojaInferior>
  );
}
