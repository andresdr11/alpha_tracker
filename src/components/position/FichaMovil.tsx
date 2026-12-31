"use client";

import { usePegada } from "@/components/movil/CabeceraMovil";
import { useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { type RangeKey, type Point, signedPct } from "@/lib/calc";
import { PERIODO, etiquetaCursor } from "@/lib/cursor";
import { luzFija } from "@/lib/cielo";
import { usePaisaje } from "@/lib/paisaje";
import { vibrar } from "@/lib/haptico";
import { useColorLogo } from "@/lib/colorLogo";
import CifraAnimada from "@/components/CifraAnimada";
import RangeTabs from "@/components/RangeTabs";
import ScrubChart from "@/components/ScrubChart";
import { Centimos } from "@/components/movil/Cifra";

/**
 * La ficha de una posicion en la vista movil (decision 0013). El horizonte es tu precio
 * medio: el logo es una luna que flota por encima si ganas, mas alta cuanto mas, y se hunde
 * detras del planeta si pierdes. Debajo, lo que ganas con lo que tienes, y el resto en una
 * lista sin cajas.
 *
 * SOLO PINTA: todas las cifras llegan hechas y con formato de `FichaPosicion`, las mismas que
 * en escritorio.
 */
export type Fila = { etiqueta: string; valor: string; sub?: string | null; signo?: number | null };

export default function FichaMovil({
  volver,
  nombre,
  ticker,
  logo,
  inicial,
  moneda,
  precio,
  cambio,
  range,
  setRange,
  exclude,
  puntos,
  esperando,
  linea,
  hover,
  setHover,
  marcas,
  operacion,
  ready,
  frente,
  posicion,
  mercado,
  rango52,
  movimientos,
  nota,
}: {
  volver: { href: string; texto: string };
  nombre: string;
  ticker: string | null;
  logo: string | null;
  inicial: string;
  /** El interruptor EUR / USD, si cotiza en otra moneda. */
  moneda: { opciones: { id: string; texto: string }[]; valor: string; cambiar: (v: string) => void } | null;
  precio: string;
  cambio: { texto: string; pct: number | null };
  range: RangeKey;
  setRange: (r: RangeKey) => void;
  exclude: RangeKey[];
  puntos: Point[];
  esperando: boolean;
  /** La punteada: tu precio medio, o el cierre anterior en 1D. */
  linea: number | null;
  hover: number | null;
  setHover: (i: number | null) => void;
  marcas: { i: number; color: string }[];
  /** Lo que compraste o vendiste en el punto tocado. */
  operacion: string | null;
  ready: boolean;
  /** Lo tuyo contra tu precio medio; null si no hay coste con el que comparar. */
  frente: { pct: number; importe: string; de: string; pagado: string | null } | null;
  posicion: Fila[];
  mercado: Fila[];
  rango52: { min: string; max: string; precio: number; medio: number | null } | null;
  movimientos: Fila[];
  nota: ReactNode;
}) {
  const color = useColorLogo(ticker ?? nombre, logo);
  const pierde = (frente?.pct ?? 0) < 0;
  usePaisaje(luzFija(color, undefined, pierde ? { sol: 0.15, dia: 0.46 } : { sol: 1.15 }), `${color}-${pierde}`);

  // Cuanto sube o se hunde la luna. Con un tope: a partir de ahi solo cambia la cifra.
  const pct = frente?.pct ?? 0;
  const alto = pierde ? 6 + Math.min(1, -pct / 30) * 16 : -(38 + Math.min(1, pct / 70) * 46);
  const cara = logo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={logo} alt="" />
  ) : (
    <span>{inicial}</span>
  );
  const mover = (i: number | null) => {
    if (hover === null && i !== null) vibrar();
    setHover(i);
  };
  const sube = (cambio.pct ?? 0) >= 0;
  // Como en Home: el color es el del rango, tambien mientras se recorre la curva.
  const [subiaAntes, setSubiaAntes] = useState(sube);
  if (hover === null && subiaAntes !== sube) setSubiaAntes(sube);
  const lineaSube = hover !== null ? subiaAntes : sube;
  const cabeza = usePegada(8);

  return (
    <div className="m-ficha md:hidden">
      <div ref={cabeza} className="m-ficha-cabeza">
        <Link href={volver.href} aria-label={`Back to ${volver.texto}`} className="m-redondo m-vidrio">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M15 6l-6 6 6 6" />
          </svg>
        </Link>
        {moneda && (
          <div className="m-seg m-vidrio" role="group" aria-label="Currency">
            {moneda.opciones.map((o) => (
              <button key={o.id} type="button" aria-pressed={o.id === moneda.valor} onClick={() => moneda.cambiar(o.id)}>
                {o.texto}
              </button>
            ))}
          </div>
        )}
      </div>

      <section className="m-heroe" aria-label="Price">
        <h1 className="m-heroe-nombre">
          {nombre} {ticker && <span>{ticker}</span>}
        </h1>
        <div className="m-heroe-cifra">
          <CifraAnimada text={precio} ready={ready} pintar={(t) => <Centimos texto={t} />} />
        </div>
        <div className="m-cambio">
          {cambio.pct !== null && (
            <span style={{ color: sube ? "var(--pos)" : "var(--neg)" }}>
              {sube ? "▲ " : "▼ "}
              {cambio.texto} ({signedPct(cambio.pct)})
            </span>
          )}
          <span className="font-500 text-text">{hover !== null ? (operacion ?? "") : PERIODO[range]}</span>
        </div>
        <div className="m-grafico">
          {puntos.length > 1 ? (
            <ScrubChart
              limpio
              robinhood
              heightClass="h-full"
              points={puntos}
              color={lineaSube ? "var(--pos)" : "var(--neg)"}
              baseline={puntos[0].value}
              startLine={linea}
              etiqueta={(i) => etiquetaCursor(puntos[i].date, range)}
              hover={hover}
              onHover={mover}
              revealKey={`mf-${range}-${moneda?.valor ?? ""}`}
              marcas={marcas}
              tooltip={() => [{ label: "Price", value: precio }]}
            />
          ) : (
            <p className="grid h-full place-items-center text-[14px] text-text-dim">
              {esperando ? "" : range === "1D" ? "No prices today" : "No price history right now"}
            </p>
          )}
        </div>
        <div className="m-rangos">
          <RangeTabs range={range} onChange={setRange} exclude={exclude} />
        </div>
      </section>

      {frente && (
        <section className="m-luna" data-hundida={pierde || undefined} aria-label="Your gain" data-horizonte="0" style={{ "--y": `${alto}px` } as CSSProperties}>
          <div className="m-luna-cielo" aria-hidden>
            {!pierde && <i className="m-luna-hilo" />}
            {/* Dos veces la misma luna: tenue lo que queda detras del planeta y entera lo que asoma. */}
            <span className="m-luna-cara m-luna-detras">{cara}</span>
            <span className="m-luna-borde">
              <span className="m-luna-cara">{cara}</span>
            </span>
            <b style={{ color: pierde ? "var(--neg)" : "var(--pos)" }}>{signedPct(pct, 1)}</b>
          </div>
          <p className="m-arco-cifra" style={{ color: pierde ? "var(--neg)" : "var(--pos)" }}>
            <Centimos texto={frente.importe} />
          </p>
          <p className="m-arco-nombre">{frente.de}</p>
          {frente.pagado && <p className="m-luna-pie">{frente.pagado}</p>}
        </section>
      )}

      <Lista titulo="Your position" filas={posicion} />
      {(mercado.length > 0 || rango52) && (
        <Lista titulo="Price" filas={mercado}>
          {rango52 && (
            <div className="m-r52">
              <div aria-hidden>
                {rango52.medio !== null && <i data-medio style={{ left: `${rango52.medio}%` }} />}
                <i style={{ left: `${rango52.precio}%` }} />
              </div>
              <p>
                <span>{rango52.min}</span>
                <span>52 weeks</span>
                <span>{rango52.max}</span>
              </p>
            </div>
          )}
        </Lista>
      )}
      {movimientos.length > 0 && <Lista titulo="Activity" filas={movimientos} />}
      <div className="m-ficha-nota">{nota}</div>
    </div>
  );
}

function Lista({ titulo, filas, children }: { titulo: string; filas: Fila[]; children?: ReactNode }) {
  return (
    <section className="m-datos" aria-label={titulo}>
      <h2>{titulo}</h2>
      {children}
      <dl>
        {filas.map((f, i) => (
          <div key={`${f.etiqueta}-${i}`}>
            <dt>
              {f.etiqueta}
              {f.sub && <small>{f.sub}</small>}
            </dt>
            <dd style={f.signo ? { color: f.signo > 0 ? "var(--pos)" : "var(--neg)" } : undefined}>{f.valor}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
