"use client";

import { useState } from "react";
import HojaInferior from "@/components/movil/HojaInferior";
import SegmentedTabs from "@/components/SegmentedTabs";
import { nombreCorto, signedEur, signedPct } from "@/lib/calc";
import type { ParteDelDia } from "@/lib/market";

type Vista = { eur: number; pct: number | null; partes: ParteDelDia[]; at: number };
type Cual = "sesion" | "ahora";

const DIVISAS: Record<string, string> = {
  USD: "US dollar",
  GBP: "British pound",
  CHF: "Swiss franc",
  DKK: "Danish krone",
  SEK: "Swedish krona",
  NOK: "Norwegian krone",
  CAD: "Canadian dollar",
  HKD: "Hong Kong dollar",
  JPY: "Japanese yen",
};

/** Menos de medio centimo se leeria "+€0.00": no se ha movido. */
const seMueve = (p: ParteDelDia) => Math.abs(p.eur) >= 0.005;

/** El dia de la sesion. En UTC, como `revalue()`: ninguna bolsa de la cartera cruza medianoche. */
const dia = (at: number) =>
  new Date(at * 1000).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" });

function detalle(p: ParteDelDia): string {
  const cuanto = p.pct == null ? "" : `${p.pct >= 0 ? "Up" : "Down"} ${signedPct(Math.abs(p.pct)).replace("+", "")}`;
  if (!p.ticker) return `${cuanto} against the euro.`;
  if (p.moneda === "EUR") return `${cuanto}.`;
  return `${cuanto} in ${p.moneda}. With the currency, ${signedEur(p.conDivisa)}.`;
}

/**
 * Por que se ha movido hoy la cartera (elegida por el autor el 27/12/2026 entre tres). SOLO
 * PINTA: las partes llegan hechas de `partesDelDia()` y suman la cifra de arriba.
 */
export default function HoyMovil({
  abierta,
  onCerrar,
  hoy,
  fase,
  desdeAviso,
}: {
  abierta: boolean;
  onCerrar: () => void;
  hoy: { ahora: Vista; sesion: Vista | null } | null;
  /** Pre-market o after-hours en curso: la cifra de Home es la de esas horas. */
  fase: "pre" | "post" | null;
  /** Se abrio con el aviso del cierre, que habla de la sesion. */
  desdeAviso: boolean;
}) {
  return (
    <HojaInferior abierta={abierta && hoy !== null} onCerrar={onCerrar} titulo="What moved your portfolio">
      {hoy && <Contenido hoy={hoy} fase={fase} desdeAviso={desdeAviso} />}
    </HojaInferior>
  );
}

function Contenido({ hoy, fase, desdeAviso }: { hoy: { ahora: Vista; sesion: Vista | null }; fase: "pre" | "post" | null; desdeAviso: boolean }) {
  const [elegida, setElegida] = useState<Cual>(desdeAviso ? "sesion" : "ahora");
  const [tocada, setTocada] = useState<string | null>(null);
  const cual: Cual = hoy.sesion ? elegida : "ahora";
  const v = cual === "sesion" && hoy.sesion ? hoy.sesion : hoy.ahora;

  const filas = v.partes.filter(seMueve);
  const quietas = v.partes.filter((p) => p.ticker && !seMueve(p)).length;
  // Un solo cero para todas las barras, donde lo piden la mayor subida y la mayor bajada.
  const arriba = Math.max(0, ...filas.map((p) => p.eur));
  const abajo = Math.max(0, ...filas.map((p) => -p.eur));
  const ancho = arriba + abajo || 1;
  const cero = (abajo / ancho) * 100;
  const momento = cual === "ahora" && fase ? (fase === "pre" ? "Pre-market" : "After-hours") : dia(v.at);

  return (
    <>
      <div className="m-hoy-cifra">{signedEur(v.eur)}</div>
      <p className="m-hoy-pie">{[v.pct == null ? null : signedPct(v.pct), momento].filter(Boolean).join(", ")}</p>
      {hoy.sesion && (
        <SegmentedTabs
          className="mb-4"
          variant="boxed"
          size="md"
          label="Hours"
          options={[
            { value: "sesion" as Cual, label: "Session" },
            { value: "ahora" as Cual, label: "After-hours" },
          ]}
          value={cual}
          onChange={(x) => {
            setElegida(x);
            setTocada(null);
          }}
        />
      )}
      <div key={cual}>
        {filas.map((p, i) => {
          const abierta = tocada === p.id;
          return (
            <button
              key={p.id}
              type="button"
              aria-expanded={abierta}
              onClick={() => setTocada(abierta ? null : p.id)}
              className="m-hoy-fila"
              style={{ "--d": Math.min(i, 9) } as React.CSSProperties}
            >
              <span className="m-hoy-linea">
                <span className="truncate">{p.ticker ? nombreCorto(p.nombre) || p.ticker : (DIVISAS[p.moneda] ?? p.moneda)}</span>
                <span className="m-hoy-barra" aria-hidden>
                  <span
                    style={{
                      left: `${p.eur < 0 ? cero - (-p.eur / ancho) * 100 : cero}%`,
                      width: `${(Math.abs(p.eur) / ancho) * 100}%`,
                      background: p.eur < 0 ? "var(--neg)" : "var(--pos)",
                      transformOrigin: p.eur < 0 ? "right" : "left",
                    }}
                  />
                </span>
                <span>{signedEur(p.eur)}</span>
              </span>
              {abierta && <span className="m-hoy-mas">{detalle(p)}</span>}
            </button>
          );
        })}
        {quietas > 0 && (
          <p className="m-hoy-pie" style={{ borderTop: "1px solid var(--vidrio-linea)", paddingTop: 14 }}>
            {filas.length === 0 ? "Nothing has moved yet." : `${quietas} more did not move.`}
          </p>
        )}
      </div>
    </>
  );
}
