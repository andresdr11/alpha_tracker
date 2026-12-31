"use client";

import { useState } from "react";
import { type Point, type RangeKey, fmtDate, signedPct, signedPp } from "@/lib/calc";
import { etiquetaCursor } from "@/lib/cursor";
import { vibrar } from "@/lib/haptico";
import type { compararConIndice } from "@/lib/indices";
import ScrubChart from "@/components/ScrubChart";
import RangeTabs from "@/components/RangeTabs";
import { Centimos } from "@/components/movil/Cifra";
import HojaInferior from "@/components/movil/HojaInferior";
import { BENCHMARKS, type BenchmarkId } from "@/components/performance/BenchmarkPicker";

type ComparacionIndice = ReturnType<typeof compararConIndice>;

/**
 * El rendimiento en Performance (vista movil, decision 0013): la cifra, y debajo cuanto se
 * gana o se pierde contra un indice. Esa linea ES el boton del indice: abre la hoja para
 * elegir otro o ninguno. Tu linea va en blanco y el indice en ambar. SOLO PINTA: la tabla
 * cartera contra indice llega hecha de `PerformanceHero` (`compararConIndice`), la misma que
 * en escritorio.
 */
export default function RendimientoMovil({
  range,
  setRange,
  puntos,
  comparacion,
  indice,
  cartera,
  elegir,
  hover,
  setHover,
}: {
  range: RangeKey;
  setRange: (r: RangeKey) => void;
  /** La cartera rebasada al inicio del rango, fila a fila de `comparacion`. */
  puntos: Point[];
  comparacion: ComparacionIndice;
  /** El indice que se compara, o null si esta apagado. */
  indice: { id: BenchmarkId; nombre: string } | null;
  /** El nombre de la cartera si no son todas. */
  cartera: string | null;
  elegir: (id: BenchmarkId | null) => void;
  hover: number | null;
  setHover: (i: number | null) => void;
}) {
  const [hoja, setHoja] = useState(false);
  const fila = hover !== null ? comparacion.filas[hover] : comparacion.ultima;
  const tuyo = hover !== null ? (puntos[hover]?.value ?? 0) : (puntos[puntos.length - 1]?.value ?? 0);
  const diferencia = indice ? (fila?.diferencia ?? null) : null;
  // La cifra grande es neutra: solo lleva signo si es negativa.
  const cifra = signedPct(tuyo).replace(/^\+/, "");
  // Si el indice no llega al ultimo punto dibujado, su linea dice hasta que dia.
  const hasta =
    hover === null && range !== "ALL" && !comparacion.completa && comparacion.ultima
      ? `to ${fmtDate(comparacion.ultima.date).replace(/ \d{4}$/, "")}`
      : "";
  const mover = (i: number | null) => {
    if (hover === null && i !== null) vibrar();
    setHover(i);
  };
  const overlay =
    indice && comparacion.ultima
      ? { values: comparacion.filas.map((f) => f.indice), label: indice.nombre }
      : null;

  return (
    <section aria-label="Performance" className="m-heroe">
      <p className="m-heroe-nombre">{cartera ? `${cartera}, time-weighted return` : "Time-weighted return"}</p>
      <h2 className="m-heroe-cifra">
        <Centimos texto={cifra} />
      </h2>
      <button type="button" onClick={() => setHoja(true)} aria-haspopup="dialog" aria-expanded={hoja} className="m-cambio m-cambio-boton">
        {indice && diferencia !== null ? (
          <>
            <span style={{ color: diferencia >= 0 ? "var(--pos)" : "var(--neg)" }}>
              {diferencia >= 0 ? "▲ " : "▼ "}
              {signedPp(diferencia)}
            </span>
            vs <i className="m-indice-punto" aria-hidden /> {indice.nombre}
            {hasta && ` ${hasta}`}
          </>
        ) : indice ? (
          <>
            <i className="m-indice-punto" aria-hidden /> {indice.nombre}
          </>
        ) : (
          "Compare with an index"
        )}
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>

      <div className="m-grafico">
        {puntos.length > 1 ? (
          <ScrubChart
            limpio
            robinhood
            heightClass="h-full"
            points={puntos}
            color="var(--text)"
            baseline={0}
            // La punteada es el 0% del rango.
            startLine={0}
            etiqueta={(i) => etiquetaCursor(puntos[i].date, range)}
            hover={hover}
            onHover={mover}
            revealKey={`m-rend-${range}`}
            overlay={overlay}
            // Lo que anuncia el lector de pantalla; en pantalla lo dice la cabecera.
            tooltip={(i) => {
              const f = comparacion.filas[i];
              const filas = [{ label: "You", value: signedPct(f.cartera) }];
              if (overlay && f.indice != null && f.diferencia != null) {
                filas.push({ label: overlay.label, value: signedPct(f.indice) });
                filas.push({ label: "Difference", value: signedPp(f.diferencia) });
              }
              return filas;
            }}
          />
        ) : (
          <p className="grid h-full place-items-center text-[14px] text-text-dim">Not enough history yet</p>
        )}
      </div>

      <div className="m-rangos">
        <RangeTabs range={range} onChange={setRange} exclude={["1D", "1W"]} />
      </div>

      <HojaInferior abierta={hoja} onCerrar={() => setHoja(false)} titulo="Compare with">
        {[...BENCHMARKS.map((b) => ({ id: b.id as BenchmarkId | null, nombre: b.name })), { id: null, nombre: "Nothing" }].map((b) => (
          <button
            key={b.id ?? "nada"}
            type="button"
            className="m-fila text-[16px] font-600"
            aria-pressed={b.id === (indice?.id ?? null)}
            onClick={() => {
              elegir(b.id);
              setHoja(false);
            }}
          >
            <span className="flex-1">{b.nombre}</span>
            {b.id === (indice?.id ?? null) && (
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="var(--accent)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M4.5 10.5l3.8 3.8L15.5 6.5" />
              </svg>
            )}
          </button>
        ))}
      </HojaInferior>
    </section>
  );
}
