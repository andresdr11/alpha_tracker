"use client";

import { useEffect, useId, useRef, useState } from "react";
import { eur, fmtDate, nombreCorto, signedEur } from "@/lib/calc";
import { type Ejercicio, aPagar, diasParaCerrar } from "@/lib/impuestos";
import { logoDe } from "@/components/Avatar";
import { useRodar } from "@/components/movil/Cifra";

/**
 * Los impuestos del año en Planning (decisiones 0012 y 0013). Una ESTIMACION, y lo dice. La
 * cifra es lo que tocaria pagar; tocando una posicion en perdidas, lo que tocaria si se
 * vendiera entera hoy.
 *
 * NO CALCULA: cada combinacion viene resuelta del motor (`si_vendes`), porque los efectos no
 * se suman (hay tramos y topes). Y no aconseja: enseña que pasaria y hasta cuando no se
 * puede recomprar.
 */
export default function ImpuestosMovil({
  ejercicio,
  anteriores,
  logos,
  hoy,
  deUnaCuenta,
  abrirAl,
}: {
  ejercicio: Ejercicio | null;
  anteriores: Ejercicio[];
  logos: Record<string, string | null>;
  hoy: string;
  /** Se mira una sola cartera: Hacienda las cuenta juntas y hay que decirlo. */
  deUnaCuenta: boolean;
  /** Se llega desde la tarjeta de Home: sale ya desplegada. */
  abrirAl: boolean;
}) {
  const id = useId();
  const tarjeta = useRef<HTMLElement>(null);
  const [abierta, setAbierta] = useState(abrirAl);
  const [elegidas, setElegidas] = useState<string[]>([]);

  useEffect(() => {
    if (!abierta) return;
    const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(() => tarjeta.current?.scrollIntoView({ block: "start", behavior: quieto ? "auto" : "smooth" }), 440);
    return () => window.clearTimeout(t);
  }, [abierta]);

  const pago = ejercicio ? (aPagar(ejercicio, elegidas) ?? ejercicio.a_pagar) : 0;
  const cifra = useRodar(pago, elegidas.join("|"));
  const dias = diasParaCerrar(hoy);

  if (!ejercicio)
    return (
      <section aria-label="Taxes" className="m-tarjeta m-ret">
        <div className="m-ret-cabecera">
          <span className="min-w-0 flex-1 text-left">
            <span className="m-ret-titulo">Taxes {hoy.slice(0, 4)}</span>
            <span className="m-ret-sub">Your estimate arrives with the next sync</span>
          </span>
        </div>
      </section>
    );

  const e = ejercicio;
  const opciones = (e.opciones ?? []).map((t) => e.posiciones?.find((p) => p.ticker === t)).filter((p) => p !== undefined);
  const marcadas = opciones.filter((p) => elegidas.includes(p.ticker));
  const entero = (n: number) => eur(Math.abs(n), { decimals: 0 });
  const alternar = (t: string) => setElegidas((x) => (x.includes(t) ? x.filter((y) => y !== t) : [...x, t]));
  const cuentas: [string, number][] = [
    ["Gained selling", e.ganado],
    ["Lost selling", e.perdido],
    ["Losses on hold (you bought back)", e.diferido],
    ["Losses from past years", -Math.abs(e.arrastre_usado)],
    ["Dividends", e.dividendos],
    ["Already paid abroad", -Math.abs(e.credito_fuera)],
  ];

  return (
    <section ref={tarjeta} aria-label="Taxes" className="m-tarjeta m-ret m-pg-pastilla">
      <button type="button" className="m-ret-cabecera" aria-expanded={abierta} aria-controls={id} onClick={() => setAbierta((a) => !a)}>
        <span className="min-w-0 flex-1 text-left">
          <span className="m-ret-titulo">Taxes {e.anio}</span>
          <span className="m-ret-sub">
            <b className="text-text">{entero(e.a_pagar)}</b> {e.a_pagar < 0 ? "back" : "so far"}
          </span>
        </span>
        {dias <= 45 && <span className="m-chip">{dias === 0 ? "Last day" : dias === 1 ? "1 day left" : `${dias} days left`}</span>}
        <svg className="m-ret-chevron" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M4.5 7l4.5 4.5L13.5 7" />
        </svg>
      </button>

      <div id={id} className="m-ret-envoltorio" data-abierta={abierta} inert={!abierta}>
        <div className="m-ret-cuerpo">
          <div className="m-ret-cuerpo-in m-imp">
            <div aria-live="polite">
              <p className="m-imp-etq">
                {pago < 0 ? "You'd get back" : "You'd pay"} for {e.anio}
                {deUnaCuenta && ", all your brokers together"}
              </p>
              <p className="m-imp-cifra">{entero(cifra)}</p>
            </div>

            {opciones.length > 0 && (
              <div>
                <p className="m-imp-tit">
                  If you sold all of it today <span>Less tax</span>
                </p>
                {opciones.map((p) => {
                  const src = logoDe(logos[p.ticker] ?? null, p.nombre);
                  const nombre = nombreCorto(p.nombre) || p.ticker;
                  return (
                    <button key={p.ticker} type="button" className="m-imp-fila" aria-pressed={elegidas.includes(p.ticker)} onClick={() => alternar(p.ticker)}>
                      <span className="m-logo" aria-hidden>
                        {src ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={src} alt="" />
                        ) : (
                          nombre.slice(0, 1).toUpperCase()
                        )}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-left">{nombre}</span>
                      <span>−{entero(p.efecto)}</span>
                      <i aria-hidden>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M5 12.5l4.5 4.5L19 7.5" />
                        </svg>
                      </i>
                    </button>
                  );
                })}
                {marcadas.length > 0 && (
                  <p className="m-imp-aviso">
                    {marcadas.some((p) => p.recientes > 0) && "Some of these shares are recent, so the loss only counts in full if you sell all of them. "}
                    {marcadas.length === 1 ? (
                      <>
                        If you buy it back before <b>{fmtDate(marcadas[0].no_recomprar_hasta)}</b>, the loss waits.
                      </>
                    ) : (
                      <>
                        If you buy back too soon, the loss waits:{" "}
                        {marcadas.map((p, i) => (
                          <span key={p.ticker}>
                            {i > 0 && ", "}
                            {nombreCorto(p.nombre) || p.ticker} until <b>{fmtDate(p.no_recomprar_hasta)}</b>
                          </span>
                        ))}
                        .
                      </>
                    )}
                  </p>
                )}
              </div>
            )}

            <details className="m-imp-cuenta">
              <summary>
                How it&apos;s calculated
                <svg width="14" height="14" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M4.5 7l4.5 4.5L13.5 7" />
                </svg>
              </summary>
              <dl>
                {cuentas
                  .filter(([, v]) => Math.abs(v) >= 0.005)
                  .map(([t, v]) => (
                    <div key={t}>
                      <dt>{t}</dt>
                      <dd>{signedEur(v)}</dd>
                    </div>
                  ))}
                {anteriores.map((a) => (
                  <div key={a.anio}>
                    <dt>{a.anio}</dt>
                    <dd>{eur(a.a_pagar)}</dd>
                  </div>
                ))}
              </dl>
            </details>
            <p className="m-imp-nota">
              An estimate with your last sync, not tax advice. It does not know about savings income from outside the app.
              {(e.avisos?.length ?? 0) > 0 && ` Check ${e.avisos!.map((a) => a.ticker).join(", ")}: the shares don't match your broker.`}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
