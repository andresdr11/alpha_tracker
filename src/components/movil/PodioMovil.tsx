"use client";

import { type CSSProperties, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import type { PnlBreakdown } from "@/lib/data";
import { eur, esIsin, nombreCorto, signedEur } from "@/lib/calc";
import { hrefPosicion } from "@/lib/rutas";
import { logoDe } from "@/components/Avatar";

/**
 * Attribution en la vista movil: una tarjeta plegable bajo "Monthly returns".
 * Plegada dice el beneficio total ("All time · +2.864,53 EUR") y las caras de las
 * tres primeras; desplegada, un podio con las tres posiciones que MAS aportan a la
 * parte elegida (no realizado, realizado o dividendos) y el resto en una lista.
 * El orden es por importe CON signo: una posicion en perdidas nunca queda por
 * encima de una en ganancias. SOLO PINTA: las partes y las filas por posicion llegan hechas de
 * `ReturnAttribution` (las mismas de escritorio, en vivo con `filasVivas`).
 *
 * Las comisiones llegan del broker como un solo total, sin reparto por posicion:
 * su pestaña enseña ese total y lo dice, en vez de inventar un podio.
 */

export type ParteAtribucion = {
  label: string;
  value: number;
  metric: "unrealized_eur" | "realized_eur" | "dividends_eur" | null;
};

const METALES = [
  { claro: "#FFF1B8", medio: "#F2B84B", oscuro: "#A86B0F", numero: "#6b4300" },
  { claro: "#FFFFFF", medio: "#CBD5E1", oscuro: "#6B7A99", numero: "#3f4a63" },
  { claro: "#F8CBA6", medio: "#CD7F32", oscuro: "#7C3F14", numero: "#4f240a" },
];
/** Fondo de las iniciales cuando una posicion no tiene logo. */
const FONDOS = [
  "linear-gradient(135deg,#4c6ef5,#1e2a7a)",
  "linear-gradient(135deg,#2dd4bf,#1d4ed8)",
  "linear-gradient(135deg,#a78bfa,#4338ca)",
  "linear-gradient(135deg,#f59e0b,#b45309)",
  "linear-gradient(135deg,#38bdf8,#0369a1)",
  "linear-gradient(135deg,#94a3b8,#475569)",
];

/** Con signo y sin centimos: "+€1,155". */
export const redondo = (v: number) => `${v < 0 ? "−" : "+"}${eur(Math.abs(v), { decimals: 0 })}`;

function nombreDe(f: PnlBreakdown): string {
  return nombreCorto(f.description) || f.ticker;
}
/** Lo que cabe bajo el logo del podio: el ticker, o el nombre si el ticker es un ISIN. */
function etiquetaDe(f: PnlBreakdown): string {
  return esIsin(f.ticker) ? nombreDe(f) : f.ticker.replace(/\.[A-Z]+$/, "");
}

function Logo({ f, logos, i, tam }: { f: PnlBreakdown; logos: Record<string, string>; i: number; tam: "grande" | "chico" }) {
  const src = logoDe(logos[f.ticker] ?? null, f.description);
  const ini = nombreDe(f).replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase();
  return (
    <span className={tam === "grande" ? "m-podio-logo" : "m-podio-logo-chico"} style={src ? undefined : { background: FONDOS[i % FONDOS.length] }} aria-hidden>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" />
      ) : (
        ini
      )}
    </span>
  );
}

/** Retrasos de la entrada: crece el bronce, luego la plata y al final el oro. */
const RETRASO = { 1: 0.22, 2: 0.1, 3: 0 } as Record<number, number>;

export default function PodioMovil({
  total,
  partes,
  filas,
  logos,
  abiertas,
  accountId,
}: {
  total: number;
  partes: ParteAtribucion[];
  /** Las filas por posicion, ya en vivo (`filasVivas`). */
  filas: PnlBreakdown[];
  logos: Record<string, string>;
  /** Tickers que siguen abiertos en esta cartera: esos llevan a su ficha. */
  abiertas: Set<string>;
  accountId: string;
}) {
  const id = useId();
  const tarjeta = useRef<HTMLElement>(null);
  const [desplegada, setDesplegada] = useState(false);
  // Al desplegar, la pantalla sube hasta la tarjeta: arriba del todo, bajo la tira de
  // indices (scroll-margin-top en el CSS), para que se vea solo Attribution. Espera a
  // que el pliegue haya abierto, como "Monthly returns".
  useEffect(() => {
    if (!desplegada) return;
    const reducido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(
      () => tarjeta.current?.scrollIntoView({ block: "start", behavior: reducido ? "auto" : "smooth" }),
      440,
    );
    return () => window.clearTimeout(t);
  }, [desplegada]);
  const [elegida, setElegida] = useState(0);
  const parte = partes[elegida];
  const metric = parte.metric;
  // De la que mas suma a la que mas resta. Ordenar por |importe| subia una perdida
  // de -299 EUR por encima de una ganancia de +200.
  const orden = metric
    ? filas
        .filter((f) => f.ticker !== "Comisiones" && (f[metric] ?? 0) !== 0)
        .map((f) => ({ f, v: f[metric] ?? 0 }))
        .sort((a, b) => b.v - a.v)
    : [];
  const sumaAbs = orden.reduce((a, x) => a + Math.abs(x.v), 0) || 1;
  // Con menos de tres no hay podio que montar: van a la lista. Las caras de la tarjeta
  // plegada salen igual.
  const caras = orden.slice(0, 3);
  const podio = orden.length > 2 ? caras : [];
  const maxPodio = Math.max(...podio.map((x) => Math.abs(x.v)), 1e-9);
  const resto = orden.slice(podio.length);
  const tono = (v: number) => (v >= 0 ? "var(--pos)" : "var(--neg)");

  const columna = (x: { f: PnlBreakdown; v: number } | undefined, puesto: number) => {
    if (!x) return <div className="min-w-0 flex-1" />;
    const metal = METALES[puesto - 1];
    const d = RETRASO[puesto];
    const alto = 66 + (Math.abs(x.v) / maxPodio) * 90;
    return (
      <div className="m-podio-col" style={{ "--d": `${d}s` } as CSSProperties}>
        <div className="m-podio-cara">
          <Logo f={x.f} logos={logos} i={puesto - 1} tam="grande" />
          <span className="m-podio-nombre">{etiquetaDe(x.f)}</span>
        </div>
        <span
          className="m-podio-pedestal"
          style={{
            height: alto,
            color: metal.numero,
            background: `linear-gradient(180deg, ${metal.claro} 0%, ${metal.medio} 42%, ${metal.oscuro} 100%)`,
          }}
          aria-hidden
        >
          <span className="m-podio-destello" />
          <span className="m-podio-puesto">{puesto}</span>
        </span>
        <div className="m-podio-pie">
          <span style={{ color: tono(x.v) }}>{redondo(x.v)}</span>
          <small>
            {Math.round((Math.abs(x.v) / sumaAbs) * 100)}%
          </small>
        </div>
      </div>
    );
  };

  return (
    <section ref={tarjeta} aria-label="Attribution" className="m-tarjeta m-ret m-atr">
      <button
        type="button"
        className="m-ret-cabecera"
        aria-expanded={desplegada}
        aria-controls={id}
        onClick={() => setDesplegada((d) => !d)}
      >
        <span className="min-w-0 flex-1 text-left">
          <span className="m-ret-titulo">Attribution</span>
          <span className="m-ret-sub">
            <b style={{ color: tono(total) }}>{signedEur(total)}</b> all time
          </span>
        </span>
        {caras.length > 0 && (
          <span className="m-atr-caras" aria-hidden>
            {caras.map((x, i) => (
              <Logo key={x.f.ticker} f={x.f} logos={logos} i={i} tam="chico" />
            ))}
          </span>
        )}
        <svg
          className="m-ret-chevron"
          width="18"
          height="18"
          viewBox="0 0 18 18"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M4.5 7l4.5 4.5L13.5 7" />
        </svg>
      </button>

      <div id={id} className="m-ret-envoltorio" data-abierta={desplegada} inert={!desplegada}>
        <div className="m-ret-cuerpo">
          <div className="m-ret-cuerpo-in m-atr-cuerpo">
      <div role="group" aria-label="Component" className="m-podio-partes">
        {partes.map((p, i) => (
          <button key={p.label} type="button" aria-pressed={i === elegida} onClick={() => setElegida(i)}>
            {p.label}
          </button>
        ))}
      </div>

      {metric ? (
        <>
          {/* La clave por parte y por apertura vuelve a montar el podio: la entrada se repite. */}
          {podio.length > 0 && (
          <div key={`podio-${elegida}-${desplegada}`} className="m-podio">
            <ol className="m-podio-fila" aria-label={`Top 3 · ${parte.label}`}>
              {podio.map((x, i) => (
                <li key={x.f.ticker} className="sr-only">
                  {i + 1}. {nombreDe(x.f)}, {signedEur(x.v)}
                </li>
              ))}
            </ol>
            <div className="m-podio-fila" aria-hidden>
              {columna(podio[1], 2)}
              {columna(podio[0], 1)}
              {columna(podio[2], 3)}
            </div>
          </div>
          )}
          {orden.length === 0 && <p className="m-nada">Nothing here yet.</p>}
          {resto.length > 0 && (
            <ul className="m-podio-lista">
              {resto.map((x, i) => {
                const contenido = (
                  <>
                    <Logo f={x.f} logos={logos} i={i + podio.length} tam="chico" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-600 text-text">{nombreDe(x.f)}</span>
                      {!x.f.is_open && <span className="mt-0.5 block text-[12px] text-text-dim">Closed</span>}
                    </span>
                    <span className="shrink-0 text-[14px] font-800 tnum" style={{ color: tono(x.v) }}>
                      {signedEur(x.v)}
                    </span>
                  </>
                );
                return (
                  <li key={x.f.ticker}>
                    {abiertas.has(x.f.ticker) ? (
                      <Link href={hrefPosicion(x.f.ticker, accountId)} className="m-podio-fila-lista">
                        {contenido}
                      </Link>
                    ) : (
                      <div className="m-podio-fila-lista">{contenido}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      ) : (
        <div className="m-nada">
          <b>{signedEur(parte.value)}</b>
          Brokers send fees as one total, not by position.
        </div>
      )}
          </div>
        </div>
      </div>
    </section>
  );
}
