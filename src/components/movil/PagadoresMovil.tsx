"use client";

import { type CSSProperties, useEffect, useId, useMemo, useRef, useState } from "react";
import type { Dividends, Summary, Txn } from "@/lib/data";
import { eur, nombreCorto } from "@/lib/calc";
import { logoDe } from "@/components/Avatar";
import { type Pagador, fechaCorta, fechaLarga, hoyISO, pagadores, textoPagos } from "@/lib/pagadores";

/**
 * Dividends en la vista movil: la tercera pastilla de Performance, bajo Monthly
 * returns y Attribution. Plegada dice lo que cobras al año, cuando es el proximo
 * pago y las caras de los pagadores; desplegada, una tarjeta por pagador, de la que mas
 * paga a la que menos. Tocar una tarjeta
 * la abre: cuanto falta para el proximo pago, y una linea con el ultimo cobro y los
 * proximos con su fecha y los dias que faltan.
 *
 * SOLO PINTA. El ingreso anual, el yield on cost y lo cobrado son los del motor;
 * el orden, las fechas y el ultimo cobro salen de `lib/pagadores.ts`. Las fechas
 * son EX-dividendo y los importes estimados (como en el escritorio): por eso los
 * futuros llevan "~" y el cobrado "+".
 */

/** Un color de composicion por tarjeta (violetas, azules y turquesas, nunca verde ni rojo). */
const TINTES = ["#9b8cff", "#5b9bff", "#3fc1ff", "#35d6c2", "#b58cff", "#7f86ff", "#8fa8ff", "#62d2ff", "#c4a8ff"];

const reducido = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Las caras de la pastilla plegada. */
const CARAS = 3;

function Logo({ p, logo }: { p: Pagador; logo: string | null }) {
  const src = logoDe(logo, p.descripcion);
  const inicial = (nombreCorto(p.descripcion) || p.ticker).replace(/[^A-Za-z0-9]/g, "").slice(0, 1).toUpperCase();
  return (
    <span className="m-logo m-pg-logo" aria-hidden>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" />
      ) : (
        inicial
      )}
    </span>
  );
}

function Fila({ p, logo }: { p: Pagador; logo: string | null }) {
  return (
    <span className="m-pg-fila">
      <Logo p={p} logo={logo} />
      <span className="m-pg-nombre">
        <b>{nombreCorto(p.descripcion) || p.ticker}</b>
        <span>{p.proximos[0] ? `${p.frecuencia ?? "Next"}${p.frecuencia ? ", next" : ""} ${fechaCorta(p.proximos[0].fecha)}` : textoPagos(p)}</span>
      </span>
      <span className="m-pg-anual">
        {eur(p.anualEur)}
        <small>a year</small>
      </span>
    </span>
  );
}

function Pila({
  lista,
  logos,
  tintes,
  alTocar,
}: {
  lista: Pagador[];
  logos: Record<string, string | null>;
  tintes: Map<string, string>;
  alTocar: (ticker: string) => void;
}) {
  return (
    <div className="m-pg-pila">
      {lista.map((p) => (
        <button
          key={`pila-${p.ticker}`}
          type="button"
          className="m-pg-tarjeta"
          style={{ "--pg": tintes.get(p.ticker) } as CSSProperties}
          aria-label={`${nombreCorto(p.descripcion) || p.ticker}, ${eur(p.anualEur)} a year. Open`}
          onClick={() => alTocar(p.ticker)}
        >
          <Fila p={p} logo={logos[p.ticker] ?? null} />
        </button>
      ))}
    </div>
  );
}

function Detalle({ p, logo, tinte }: { p: Pagador; logo: string | null; tinte: string }) {
  const prox = p.proximos[0];
  const filas = [
    ...(p.ultimo ? [{ clave: "ult", fecha: p.ultimo.fecha, sub: "Received", importe: `+${eur(p.ultimo.eur)}`, tono: "ok" }] : []),
    ...p.proximos.map((x, i) => ({
      clave: `prox-${x.fecha}`,
      fecha: x.fecha,
      sub: i === 0 ? `Next, ${x.dias === 0 ? "today" : `in ${x.dias} day${x.dias === 1 ? "" : "s"}`}` : `in ${x.dias} days`,
      importe: `~${eur(x.eur)}`,
      tono: i === 0 ? "sig" : "",
    })),
  ];
  return (
    <section className="m-pg-det" style={{ "--pg": tinte } as CSSProperties} aria-label={`${nombreCorto(p.descripcion) || p.ticker} dividends`}>
      <Fila p={p} logo={logo} />

      {prox ? (
        <div className="m-pg-bloque">
          <div className="m-pg-etq">Next payment in</div>
          <div className="m-pg-cuenta">
            <b>{prox.dias === 0 ? "Today" : prox.dias}</b>
            {prox.dias > 0 && <small>{prox.dias === 1 ? "day" : "days"}</small>}
          </div>
          <div className="m-pg-fecha">
            {prox.eur !== null && <b>+{eur(prox.eur)}</b>} on {fechaLarga(prox.fecha)}
          </div>
        </div>
      ) : (
        <p className="m-pg-vacio">No upcoming payment scheduled.</p>
      )}

      {filas.length > 0 && (
        <ol className="m-pg-linea" data-con-tramo={p.ultimo && prox ? "" : undefined}>
          {filas.map((f, i) => (
            <li key={f.clave} className="m-pg-paso" data-tono={f.tono || undefined} style={{ "--d": i } as CSSProperties}>
              <i aria-hidden />
              <span>
                {fechaLarga(f.fecha)}
                <small>{f.sub}</small>
              </span>
              <b>{f.importe}</b>
            </li>
          ))}
        </ol>
      )}

      <div className="m-pg-datos">
        <div>
          <span>Received so far</span>
          <b className="a">{eur(p.recibidoEur)}</b>
        </div>
        <div>
          <span>Yield on cost</span>
          <b>{p.yocPct !== null ? `${p.yocPct.toFixed(2)}%` : "—"}</b>
        </div>
      </div>
      <p className="m-pg-nota">Ex-dividend dates, estimated amounts.</p>
    </section>
  );
}

export default function PagadoresMovil({
  summary,
  dividends,
  transactions,
  logos,
  sinDesglose = false,
  abrirAl = false,
}: {
  summary: Summary | null;
  dividends: Dividends;
  transactions: Txn[];
  logos: Record<string, string | null>;
  /** Con una cartera concreta el motor aun no desglosa los dividendos: la pastilla no se abre. */
  sinDesglose?: boolean;
  /** Se llega desde la tarjeta de Home: sale ya desplegada. */
  abrirAl?: boolean;
}) {
  const id = useId();
  const tarjeta = useRef<HTMLElement>(null);
  const hoy = hoyISO();
  const lista = useMemo(() => pagadores(dividends, transactions, hoy), [dividends, transactions, hoy]);
  const tintes = useMemo(() => new Map(lista.map((p, i) => [p.ticker, TINTES[i % TINTES.length]])), [lista]);
  const [desplegada, setDesplegada] = useState(abrirAl && !sinDesglose);
  const [abierto, setAbierto] = useState<string | null>(null);

  const proyectado = summary?.dividends_projected_annual_eur ?? 0;
  const p = lista.find((x) => x.ticker === abierto) ?? null;
  // El proximo pago de la cartera: el mas cercano de todos los pagadores.
  const proximo = lista
    .map((x) => x.proximos[0])
    .filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => a.fecha.localeCompare(b.fecha))[0];

  // Al desplegar, la pantalla sube hasta la tarjeta (bajo el notch y la tira de
  // indices: scroll-margin-top en el CSS), una vez que el pliegue ha abierto, como
  // Attribution. Sin animacion con movimiento reducido.
  useEffect(() => {
    if (!desplegada) return;
    const t = window.setTimeout(
      () => tarjeta.current?.scrollIntoView({ block: "start", behavior: reducido() ? "auto" : "smooth" }),
      440,
    );
    return () => window.clearTimeout(t);
  }, [desplegada]);
  // Abrir un pagador o volver a la lista cambia el alto del cuerpo: se vuelve a la cabecera de la tarjeta.
  const previo = useRef(abierto);
  useEffect(() => {
    if (previo.current === abierto) return;
    previo.current = abierto;
    tarjeta.current?.scrollIntoView({ block: "start", behavior: reducido() ? "auto" : "smooth" });
  }, [abierto]);

  const alternar = () => {
    if (sinDesglose) return;
    if (desplegada) setAbierto(null);
    setDesplegada((d) => !d);
  };

  const sub = sinDesglose ? (
    "Not split by account yet"
  ) : lista.length === 0 ? (
    "No payers yet"
  ) : (
    <>
      {eur(proyectado)} a year
      {proximo && (
        <>
          {", next "}
          <b style={{ color: "var(--alpha)" }}>{fechaCorta(proximo.fecha)}</b>
        </>
      )}
    </>
  );

  return (
    <section ref={tarjeta} aria-label="Dividends" className="m-tarjeta m-ret m-pg-pastilla">
      <button
        type="button"
        className="m-ret-cabecera"
        aria-expanded={sinDesglose ? undefined : desplegada}
        aria-controls={sinDesglose ? undefined : id}
        aria-disabled={sinDesglose || undefined}
        onClick={alternar}
      >
        <span className="min-w-0 flex-1 text-left">
          <span className="m-ret-titulo">Dividends</span>
          <span className="m-ret-sub">{sub}</span>
        </span>
        {!sinDesglose && lista.length > 0 && (
          <span className="m-atr-caras" aria-hidden>
            {lista.slice(0, CARAS).map((x, i) => {
              const src = logoDe(logos[x.ticker] ?? null, x.descripcion);
              const ini = (nombreCorto(x.descripcion) || x.ticker).replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase();
              return (
                <span
                  key={`cara-${x.ticker}`}
                  className="m-podio-logo-chico"
                  style={src ? undefined : { background: TINTES[i % TINTES.length] }}
                >
                  {src ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={src} alt="" />
                  ) : (
                    ini
                  )}
                </span>
              );
            })}
          </span>
        )}
        {!sinDesglose && (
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
        )}
      </button>

      {!sinDesglose && (
        <div id={id} className="m-ret-envoltorio" data-abierta={desplegada} inert={!desplegada}>
          <div className="m-ret-cuerpo">
            <div className="m-ret-cuerpo-in m-pg-cuerpo">
              <Cuerpo
                lista={lista}
                p={p}
                logos={logos}
                tintes={tintes}
                abrir={setAbierto}
                cerrar={() => setAbierto(null)}
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function Cuerpo({
  lista,
  p,
  logos,
  tintes,
  abrir,
  cerrar,
}: {
  lista: Pagador[];
  p: Pagador | null;
  logos: Record<string, string | null>;
  tintes: Map<string, string>;
  abrir: (ticker: string) => void;
  cerrar: () => void;
}) {
  if (lista.length === 0) {
    return <p className="m-pg-vacio">No dividend-paying positions yet.</p>;
  }

  if (p) {
    return (
      <>
        <button type="button" className="m-pg-atras" onClick={cerrar}>
          <svg width="10" height="16" viewBox="0 0 10 16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M8 2L2 8l6 6" />
          </svg>
          All payers
        </button>
        <Detalle key={`det-${p.ticker}`} p={p} logo={logos[p.ticker] ?? null} tinte={tintes.get(p.ticker) ?? TINTES[0]} />
      </>
    );
  }
  return <Pila lista={lista} logos={logos} tintes={tintes} alTocar={abrir} />;
}
