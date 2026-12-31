"use client";

import { type CSSProperties, useEffect, useId, useMemo, useRef, useState } from "react";
import { type Point } from "@/lib/data";
import { type MonthCell, eur, monthlyReturns, signedEur, signedPct } from "@/lib/calc";
import {
  type ModoMes,
  acumuladoAnual,
  añosConDatos,
  maximoAbs,
  mesesDelAño,
  resumenMeses,
  totalDelAño,
  valorMes,
} from "@/lib/meses";

/**
 * "Monthly returns" en la vista movil: una tarjeta plegable justo debajo de la del
 * rendimiento. Plegada dice el total del año elegido y doce barritas, una por mes;
 * desplegada, un selector de año, el interruptor % | €, la cuadricula de los doce
 * meses (tocar uno abre su detalle) y el mes medio, el mejor y el peor.
 *
 * SOLO PINTA: los meses salen de `monthlyReturns` (el % del TWR del motor, los
 * euros del P&L) y todo lo que se agrega, de `lib/meses.ts`. El total del año en
 * curso es el TWR de YTD de la tarjeta de arriba.
 */

const MESES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Con signo: el detalle, el subtitulo y Avg / Best / Worst. */
const conSigno = (v: number, modo: ModoMes, decimales = 2) =>
  modo === "pct" ? signedPct(v, decimales) : `${v >= 0 ? "+" : "−"}${eur(Math.abs(v), { decimals: decimales })}`;

/** En la cuadricula, sin el "+": el color ya dice el signo y la casilla es estrecha. */
const enCasilla = (v: number, modo: ModoMes) =>
  modo === "pct" ? signedPct(v, 1).replace(/^\+/, "") : `${v < 0 ? "−" : ""}${eur(Math.abs(v), { decimals: 0 })}`;

const tono = (v: number) => (v >= 0 ? "var(--pos)" : "var(--neg)");

function Interruptor<T extends string | number>({
  opciones,
  valor,
  cambiar,
  etiqueta,
  className,
}: {
  opciones: { valor: T; texto: string; nombre?: string }[];
  valor: T;
  cambiar: (v: T) => void;
  etiqueta: string;
  className?: string;
}) {
  return (
    <div role="group" aria-label={etiqueta} className={`m-ret-seg ${className ?? ""}`}>
      {opciones.map((o) => (
        <button
          key={o.valor}
          type="button"
          aria-pressed={o.valor === valor}
          aria-label={o.nombre}
          onClick={() => cambiar(o.valor)}
        >
          {o.texto}
        </button>
      ))}
    </div>
  );
}

/** Las doce barritas de la tarjeta plegada: altura por |valor| / maximo del año. */
function Barritas({ porMes, modo, maximo, anima }: { porMes: Map<number, MonthCell>; modo: ModoMes; maximo: number; anima: boolean }) {
  return (
    <span className="m-ret-barritas" data-anima={anima || undefined} aria-hidden>
      {MESES.map((_, i) => {
        const c = porMes.get(i + 1);
        const v = c ? valorMes(c, modo) : null;
        if (v === null) return <i key={i} data-vacio style={{ "--i": i } as CSSProperties} />;
        const alto = Math.max(3, Math.round((Math.abs(v) / maximo) * 34));
        return <i key={i} style={{ height: `${alto}px`, background: tono(v), "--i": i } as CSSProperties} />;
      })}
    </span>
  );
}

export default function RetornosMovil({ portfolio, pnl, twr }: { portfolio: Point[]; pnl: Point[]; twr: Point[] }) {
  const id = useId();
  const celdas = useMemo(() => monthlyReturns(portfolio, pnl, twr), [portfolio, pnl, twr]);
  const años = useMemo(() => añosConDatos(celdas), [celdas]);
  const [desplegada, setDesplegada] = useState(false);
  const [modo, setModo] = useState<ModoMes>("pct");
  const [añoElegido, setAño] = useState<number | null>(null);
  const [tocado, setTocado] = useState<number | null>(null);
  // Las barritas solo se animan al volver a plegar: en el primer pintado ya son las definitivas.
  const [animaBarras, setAnimaBarras] = useState(false);
  const tarjeta = useRef<HTMLElement>(null);
  // Por defecto, el año en curso (el ultimo con datos).
  const año = añoElegido !== null && años.includes(añoElegido) ? añoElegido : años[años.length - 1];

  const meses = useMemo(() => (año === undefined ? [] : mesesDelAño(celdas, año)), [celdas, año]);
  const porMes = useMemo(() => new Map(meses.map((c) => [c.month, c])), [meses]);
  const maximo = Math.max(1e-9, maximoAbs(meses, modo));
  const resumen = useMemo(() => resumenMeses(meses, modo), [meses, modo]);
  const conValor = meses.filter((c) => valorMes(c, modo) !== null).length;

  // Al desplegar, la tarjeta se asegura de quedar entera por encima de la barra inferior
  // (scroll-margin-bottom en el CSS), una vez que el pliegue ha abierto.
  useEffect(() => {
    if (!desplegada) return;
    const reducido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(() => tarjeta.current?.scrollIntoView({ block: "nearest", behavior: reducido ? "auto" : "smooth" }), 440);
    return () => window.clearTimeout(t);
  }, [desplegada]);

  if (año === undefined) return null;
  const total = totalDelAño(celdas, año, modo);
  const celdaTocada = tocado !== null ? porMes.get(tocado) : undefined;
  const valorTocado = celdaTocada ? valorMes(celdaTocada, modo) : null;
  const ytd = celdaTocada ? acumuladoAnual(celdas, año, celdaTocada.month, modo) : null;

  return (
    <section ref={tarjeta} aria-label="Monthly returns" className="m-tarjeta m-ret m-ret-meses">
      <button
        type="button"
        className="m-ret-cabecera"
        aria-expanded={desplegada}
        aria-controls={id}
        onClick={() => {
          setDesplegada((d) => !d);
          setAnimaBarras(true);
        }}
      >
        <span className="min-w-0 flex-1 text-left">
          <span className="m-ret-titulo">Monthly returns</span>
          <span className="m-ret-sub">
            {total !== null && (
              <>
                <b style={{ color: tono(total) }}>{conSigno(total, modo)}</b> in{" "}
              </>
            )}
            {año}
          </span>
        </span>
        {!desplegada && <Barritas porMes={porMes} modo={modo} maximo={maximo} anima={animaBarras} />}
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
          <div className="m-ret-cuerpo-in">
          <div className="m-ret-controles">
            {años.length > 1 && (
              <Interruptor
                etiqueta="Year"
                className="m-ret-años"
                valor={año}
                cambiar={(a) => {
                  setAño(a);
                  setTocado(null);
                }}
                opciones={años.map((a) => ({ valor: a, texto: String(a) }))}
              />
            )}
            <Interruptor
              etiqueta="Metric"
              className="ml-auto"
              valor={modo}
              cambiar={setModo}
              opciones={[
                { valor: "pct", texto: "%", nombre: "Return in percent" },
                { valor: "eur", texto: "€", nombre: "Profit in euros" },
              ]}
            />
          </div>

          <div className="m-ret-rejilla">
            {MESES.map((nombre, i) => {
              const mes = i + 1;
              const c = porMes.get(mes);
              const v = c ? valorMes(c, modo) : null;
              const marcado = tocado === mes && v !== null;
              // Cascada en diagonal: cada casilla espera segun su fila + su columna.
              const diagonal = Math.floor(i / 3) + (i % 3);
              return (
                <button
                  key={`${año}-${mes}`}
                  type="button"
                  className="m-ret-mes"
                  disabled={v === null}
                  aria-pressed={v === null ? undefined : marcado}
                  aria-label={v === null ? `${nombre} ${año}, no data` : `${nombre} ${año}, ${conSigno(v, modo)}`}
                  data-signo={v === null ? undefined : v >= 0 ? "mas" : "menos"}
                  style={({ "--d": diagonal, ...(v === null ? {} : { "--t": Math.min(1, Math.abs(v) / maximo) }) }) as CSSProperties}
                  onClick={() => setTocado(marcado ? null : mes)}
                >
                  <span className="m-ret-mes-nombre">{nombre}</span>
                  <span className="m-ret-mes-valor">{v === null ? "·" : enCasilla(v, modo)}</span>
                </button>
              );
            })}
          </div>

          {celdaTocada && valorTocado !== null && (
            <div className="m-ret-detalle" aria-live="polite">
              <div>
                <span>{MESES[celdaTocada.month - 1]} return</span>
                <b style={{ color: tono(celdaTocada.pct ?? 0) }}>
                  {celdaTocada.pct !== null ? signedPct(celdaTocada.pct) : "·"}
                </b>
              </div>
              <div>
                <span>Profit</span>
                <b style={{ color: tono(celdaTocada.eur) }}>{signedEur(celdaTocada.eur)}</b>
              </div>
              <div>
                <span>Year to date</span>
                <b style={{ color: tono(ytd ?? 0) }}>{ytd !== null ? conSigno(ytd, modo) : "·"}</b>
              </div>
            </div>
          )}

          {conValor >= 3 && resumen.mejor && resumen.peor && (
            <div className="m-ret-pie">
              <span>
                Avg <b style={{ color: tono(resumen.media) }}>{conSigno(resumen.media, modo)}</b>
              </span>
              <span>
                Best <b style={{ color: tono(resumen.mejor.valor) }}>{conSigno(resumen.mejor.valor, modo)}</b>
              </span>
              <span>
                Worst <b style={{ color: tono(resumen.peor.valor) }}>{conSigno(resumen.peor.valor, modo)}</b>
              </span>
            </div>
          )}
          </div>
        </div>
      </div>
    </section>
  );
}
