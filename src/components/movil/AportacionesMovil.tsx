"use client";

import { type CSSProperties, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { type Txn } from "@/lib/data";
import { eur, signedEur } from "@/lib/calc";
import {
  años as añosDe,
  casillas,
  deEsePeriodo,
  diaSemana,
  limites,
  mesVecino,
  movimientos,
  sumar,
} from "@/lib/aportaciones";
import { eurCorto } from "@/lib/calc";

/**
 * "Contributions" en la vista movil: cuanto se ha metido cada mes, y nada mas. Una
 * tarjeta plegable como la de Monthly returns: plegada, el total del año y doce
 * barritas; desplegada, doce casillas. Tocar una abre sus dias, con lo que entro y lo
 * que salio, en el mismo sitio.
 *
 * SOLO PINTA: agrupar y sumar vive en `lib/aportaciones.ts`, con pruebas.
 *
 * El movimiento dice de donde viene cada cosa: las casillas entran en diagonal, el
 * detalle crece desde la casilla tocada, al pasar de mes entra por el lado hacia el que
 * se va, y al volver la cascada sale de la casilla que se deja.
 */

const CORTO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LARGO = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const COLUMNAS = 3;

/** Centimos solo si los hay. */
const importe = (n: number) => eur(n, { decimals: Number.isInteger(n) ? 0 : 2 });
const conMenos = (n: number, texto: string) => `${n < 0 ? "−" : ""}${texto}`;
const enCasilla = (n: number) => {
  const a = Math.abs(n);
  return conMenos(n, a >= 100_000 ? eurCorto(a) : eur(a, { decimals: 0 }));
};
const indice = (mes: string) => Number(mes.slice(5, 7)) - 1;
const nombreLargo = (mes: string) => `${LARGO[indice(mes)]} ${mes.slice(0, 4)}`;
const reducido = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function Icono({ d }: { d: string }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={d} />
    </svg>
  );
}

export default function AportacionesMovil({ transactions, hoy }: { transactions: Txn[]; hoy: string }) {
  const id = useId();
  const [abierta, setAbierta] = useState(false);
  const [añoElegido, setAño] = useState<number | null>(null);
  const [mes, setMes] = useState<string | null>(null);
  // De donde arranca la proxima cascada de casillas (0: la esquina de arriba).
  const [origen, setOrigen] = useState(0);
  // Por donde entra el detalle: crece desde su casilla o llega de un lado.
  const [entrada, setEntrada] = useState<"crece" | "antes" | "despues">("crece");
  // Las barritas solo se animan al volver a plegar, como en Monthly returns.
  const [animaBarras, setAnimaBarras] = useState(false);
  const tarjeta = useRef<HTMLElement>(null);
  const marco = useRef<HTMLDivElement>(null);
  const vista = useRef<HTMLDivElement>(null);
  const altoPrevio = useRef<number | null>(null);
  const mesPrevio = useRef<string | null>(null);

  const lista = movimientos(transactions);
  const rango = limites(lista, hoy);
  const años = rango ? añosDe(rango) : [];
  const año = añoElegido !== null && años.includes(añoElegido) ? añoElegido : años[0];

  // Casillas y detalle no miden lo mismo: la tarjeta va de un alto al otro en vez de
  // saltar. Y el foco sigue a lo que se ha abierto o cerrado.
  useLayoutEffect(() => {
    const alto = vista.current?.offsetHeight ?? null;
    if (altoPrevio.current && alto && altoPrevio.current !== alto && !reducido()) {
      marco.current?.animate([{ height: `${altoPrevio.current}px` }, { height: `${alto}px` }], {
        duration: 420,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      });
    }
    altoPrevio.current = alto;
    if (mes && !mesPrevio.current) vista.current?.querySelector<HTMLElement>("[data-volver]")?.focus({ preventScroll: true });
    if (!mes && mesPrevio.current)
      vista.current?.querySelector<HTMLElement>(`[data-mes="${mesPrevio.current}"]`)?.focus({ preventScroll: true });
    mesPrevio.current = mes;
  }, [mes, año]);

  // Lo que se abre se asoma entero por encima de la barra inferior.
  useEffect(() => {
    if (!abierta) return;
    const t = window.setTimeout(
      () => tarjeta.current?.scrollIntoView({ block: "nearest", behavior: reducido() ? "auto" : "smooth" }),
      440,
    );
    return () => window.clearTimeout(t);
  }, [abierta, mes]);

  if (!rango || año === undefined) return null;

  const delAño = casillas(lista, año, rango);
  const total = sumar(deEsePeriodo(lista, String(año))).neto;
  const mayor = Math.max(1, ...delAño.map((c) => Math.abs(c.neto ?? 0)));
  const dias = mes ? deEsePeriodo(lista, mes) : [];
  const suma = sumar(dias);
  const antes = mes ? mesVecino(mes, -1, rango) : null;
  const despues = mes ? mesVecino(mes, 1, rango) : null;

  const irA = (m: string, desde: "crece" | "antes" | "despues") => {
    setEntrada(desde);
    setMes(m);
    setAño(Number(m.slice(0, 4)));
  };
  const volver = () => {
    if (mes) setOrigen(indice(mes));
    setMes(null);
  };

  return (
    <section ref={tarjeta} aria-label="Contributions" className="m-tarjeta m-ret m-apo">
      <button
        type="button"
        className="m-ret-cabecera"
        aria-expanded={abierta}
        aria-controls={id}
        onClick={() => {
          setAbierta((a) => !a);
          setAnimaBarras(true);
          setOrigen(0);
          setMes(null);
        }}
      >
        <span className="min-w-0 flex-1 text-left">
          <span className="m-ret-titulo">Contributions</span>
          <span className="m-ret-sub">
            <b className="text-text">{conMenos(total, importe(Math.abs(total)))}</b> in {año}
          </span>
        </span>
        {!abierta && (
          <span className="m-ret-barritas m-apo-barritas" data-anima={animaBarras || undefined} aria-hidden>
            {delAño.map((c, i) => (
              <i
                key={c.mes}
                data-vacio={c.neto ? undefined : true}
                data-signo={c.neto ? (c.neto > 0 ? "entra" : "sale") : undefined}
                style={
                  {
                    "--i": i,
                    ...(c.neto ? { height: `${Math.max(3, Math.round((Math.abs(c.neto) / mayor) * 34))}px` } : {}),
                  } as CSSProperties
                }
              />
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

      <div id={id} className="m-ret-envoltorio" data-abierta={abierta} inert={!abierta}>
        <div className="m-ret-cuerpo">
          <div className="m-ret-cuerpo-in">
            {años.length > 1 && (
              <div className="m-ret-controles">
                <div role="group" aria-label="Year" className="m-ret-seg m-ret-años m-apo-años">
                  {años.map((a) => (
                    <button
                      key={a}
                      type="button"
                      aria-pressed={a === año}
                      onClick={() => {
                        setAño(a);
                        setMes(null);
                        setOrigen(0);
                      }}
                    >
                      {a}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div ref={marco} className="m-apo-marco">
              <div ref={vista}>
                {mes === null ? (
                  <div key={`rejilla-${año}`} className="m-apo-rejilla">
                    {delAño.map((c, i) => {
                      const fila = Math.floor(i / COLUMNAS) - Math.floor(origen / COLUMNAS);
                      const columna = (i % COLUMNAS) - (origen % COLUMNAS);
                      return (
                        <button
                          key={c.mes}
                          type="button"
                          className="m-apo-mes"
                          data-mes={c.mes}
                          data-signo={c.neto ? (c.neto > 0 ? "entra" : "sale") : undefined}
                          data-nivel={c.nivel || undefined}
                          disabled={c.neto === null}
                          aria-label={
                            c.neto === null
                              ? `${LARGO[i]} ${año}, no data`
                              : `${LARGO[i]} ${año}, ${conMenos(c.neto, importe(Math.abs(c.neto)))}`
                          }
                          style={{ "--d": Math.abs(fila) + Math.abs(columna) } as CSSProperties}
                          onClick={() => irA(c.mes, "crece")}
                        >
                          <span>{CORTO[i]}</span>
                          <b>{c.neto === null ? "" : enCasilla(c.neto)}</b>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div
                    key={`detalle-${mes}`}
                    className="m-apo-detalle"
                    data-entrada={entrada}
                    style={
                      {
                        "--ox": `${((indice(mes) % COLUMNAS) + 0.5) * (100 / COLUMNAS)}%`,
                        "--oy": `${(Math.floor(indice(mes) / COLUMNAS) + 0.5) * 25}%`,
                      } as CSSProperties
                    }
                  >
                    <div className="m-apo-barra">
                      <button type="button" data-volver aria-label={`Back to ${año}`} onClick={volver}>
                        <Icono d="M6 6l12 12M18 6L6 18" />
                      </button>
                      <button
                        type="button"
                        className="ml-auto"
                        aria-label="Previous month"
                        disabled={!antes}
                        onClick={() => antes && irA(antes, "antes")}
                      >
                        <Icono d="M15 6l-6 6 6 6" />
                      </button>
                      <button
                        type="button"
                        aria-label="Next month"
                        disabled={!despues}
                        onClick={() => despues && irA(despues, "despues")}
                      >
                        <Icono d="M9 6l6 6-6 6" />
                      </button>
                    </div>
                    <div className="m-apo-paso" style={{ "--d": 0 } as CSSProperties} aria-live="polite">
                      <p className="m-apo-nombre">{nombreLargo(mes)}</p>
                      <p className="m-apo-cifra">{conMenos(suma.neto, importe(Math.abs(suma.neto)))}</p>
                    </div>
                    <dl className="m-apo-cajas">
                      <div className="m-apo-paso" data-signo="entra" style={{ "--d": 1 } as CSSProperties}>
                        <dt>In</dt>
                        <dd>{importe(suma.entra)}</dd>
                      </div>
                      <div className="m-apo-paso" data-signo="sale" style={{ "--d": 2 } as CSSProperties}>
                        <dt>Out</dt>
                        <dd>{importe(suma.sale)}</dd>
                      </div>
                    </dl>
                    {dias.length === 0 ? (
                      <p className="m-apo-paso m-apo-nada" style={{ "--d": 3 } as CSSProperties}>
                        No money in or out this month.
                      </p>
                    ) : (
                      <ol>
                        {dias.map((m, i) => (
                          <li
                            key={`${m.fecha}-${i}`}
                            className="m-apo-paso m-apo-dia"
                            data-signo={m.importe > 0 ? "entra" : "sale"}
                            style={{ "--d": 3 + Math.min(i, 8) } as CSSProperties}
                          >
                            <i>{Number(m.fecha.slice(8, 10))}</i>
                            <span>
                              {diaSemana(m.fecha)}
                              <small>{m.importe > 0 ? "Money in" : "Money out"}</small>
                            </span>
                            <b>{Number.isInteger(m.importe) ? signedEur(m.importe).replace(/\.00$/, "") : signedEur(m.importe)}</b>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
