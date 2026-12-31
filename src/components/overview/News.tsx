"use client";

import { useMemo, type ReactNode } from "react";
import Avatar from "@/components/Avatar";
import type { Position } from "@/lib/data";
import { signedPct } from "@/lib/calc";
import { claveDeNombre, CUANTAS, haceCuanto, type Noticia } from "@/lib/noticias";
import { useSondeo } from "@/lib/useSondeo";

/** Las noticias no cambian cada 5 segundos: se piden al abrir y cada 10 minutos. */
const CADA_MS = 10 * 60_000;

/**
 * Las 5 noticias de tus posiciones, de Yahoo Finance (criterio en `elegirNoticias`).
 *
 * Titular, medio y hace cuanto, con el logo de la posicion a la que se refiere;
 * al pulsar se abre la noticia en su web (Yahoo no da el texto, y reproducirlo
 * aqui seria copiar el articulo).
 *
 * Las cinco filas se reparten el alto de la tarjeta, como las siete de
 * Distribution: ninguna queda cortada por abajo y no hay scroll. El titular va a
 * dos lineas como mucho para que quepa en cualquier alto.
 *
 * El orden de peso con el que se piden es el del sync, no el de los precios en
 * vivo: si no, la URL cambiaria cada segundo y se volverian a pedir.
 */
export default function News({
  positions,
  logos,
  titulo,
  hoy,
}: {
  positions: Position[];
  logos: Record<string, string | null>;
  titulo: ReactNode;
  /** Variacion de hoy (%) por ticker, de las posiciones en vivo (`revalue`). */
  hoy?: Record<string, number | null>;
}) {
  const { url, porSimbolo } = useMemo(() => {
    const conSimbolo = positions
      .filter((p) => p.yf_symbol && p.units)
      .sort((a, b) => (b.mkt_eur ?? 0) - (a.mkt_eur ?? 0));
    const porSimbolo = new Map<string, Position>();
    for (const p of conSimbolo) if (!porSimbolo.has(p.yf_symbol as string)) porSimbolo.set(p.yf_symbol as string, p);
    const lista = [...porSimbolo.entries()];
    const s = lista.map(([sim]) => sim).join(",");
    const k = lista.map(([, p]) => claveDeNombre(p.description) ?? "").join(",");
    return {
      url: s ? `/api/news?s=${encodeURIComponent(s)}&k=${encodeURIComponent(k)}` : "",
      porSimbolo,
    };
  }, [positions]);

  const r = useSondeo<{ noticias: Noticia[]; fetchedAt: number }>(url, url !== "", CADA_MS);
  // "Hace cuanto" contra la hora de la respuesta: se refresca con ella cada 10 min.
  const ahora = r?.fetchedAt ?? 0;

  const fila = { height: `calc(100cqh / ${CUANTAS})` };

  return (
    <div className="flex h-full min-h-0 flex-col card">
      {/* 74px fijos en las DOS tarjetas (Distribution y News): asi el interruptor de
          aqui queda a la misma altura que el Value/P&L del grafico de al lado (centro
          a 37,75px del borde, medido) y las pestañas no saltan al cambiar de panel. */}
      <div className="flex h-[74px] items-center justify-between border-b border-border px-5">
        {titulo}
        <a
          href="https://finance.yahoo.com/"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 text-[11px] font-500 text-text-dim transition-colors hover:text-text-muted"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- icono local, 18px */}
          <img src="/logos/yahoo-finance.png" alt="" width={18} height={18} className="rounded-[5px]" />
          Yahoo Finance
        </a>
      </div>

      {/* El envoltorio es el contenedor de tamaño: `cqh` mide contra el. En movil
          la tarjeta no tiene alto fijo y se le da uno. */}
      <div className="min-h-[440px] flex-1 px-3 py-2 [container-type:size] @min-[860px]:min-h-0">
        {r === null ? (
          <ul aria-busy className="flex flex-col">
            {Array.from({ length: CUANTAS }, (_, i) => (
              <li key={i} style={fila} className="flex items-center gap-3 px-2">
                <span className="h-14 w-14 shrink-0 animate-pulse rounded-[var(--radius-sm)] bg-white/[0.05]" />
                <span className="flex flex-1 flex-col gap-2">
                  <span className="h-3 w-full animate-pulse rounded bg-white/[0.05]" />
                  <span className="h-3 w-2/3 animate-pulse rounded bg-white/[0.05]" />
                </span>
              </li>
            ))}
          </ul>
        ) : r.noticias.length === 0 ? (
          <p className="px-2 py-6 text-[13px] text-text-dim">No recent news for your positions.</p>
        ) : (
          <ul className="flex flex-col">
            {r.noticias.map((n) => {
              const pos = porSimbolo.get(n.simbolo);
              return (
                <li key={n.id} style={fila}>
                  <a
                    href={n.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group grid h-full grid-cols-[56px_minmax(0,1fr)] items-center gap-3 rounded-xl px-2 transition-colors duration-150 hover:bg-white/[0.04]"
                  >
                    {n.miniatura ? (
                      // eslint-disable-next-line @next/next/no-img-element -- miniatura externa de Yahoo, 140x140
                      <img
                        src={n.miniatura}
                        alt=""
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="h-14 w-14 rounded-[var(--radius-sm)] object-cover"
                      />
                    ) : pos ? (
                      // Sin foto, el logo de la empresa: mejor que un hueco gris.
                      <Avatar ticker={pos.ticker} logo={logos[pos.ticker] ?? null} nombre={pos.description} size={56} />
                    ) : (
                      <span className="h-14 w-14 rounded-[var(--radius-sm)] bg-white/[0.05]" />
                    )}
                    <span className="flex min-w-0 flex-col gap-1.5">
                      <span className="line-clamp-2 text-[13.5px] font-500 leading-snug text-text group-hover:underline group-hover:decoration-white/30 group-hover:underline-offset-2">
                        {n.titulo}
                      </span>
                      <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-text-dim">
                        {pos && <Avatar ticker={pos.ticker} logo={logos[pos.ticker] ?? null} nombre={pos.description} size={16} />}
                        <span className="font-600 text-text-muted">{pos?.ticker ?? n.simbolo}</span>
                        {/* Como va hoy esa accion: el mismo dato que la columna
                            "Day +/-" de la tabla. Asi se ve si la noticia explica
                            lo que se esta moviendo. */}
                        {(() => {
                          const d = pos ? hoy?.[pos.ticker] : null;
                          if (d == null) return null;
                          const c = d > 0 ? "var(--pos)" : d < 0 ? "var(--neg)" : "var(--text-dim)";
                          return (
                            <span
                              className="shrink-0 rounded-[4px] px-1 text-[10.5px] font-600 leading-4 tnum"
                              style={{ color: c, background: `color-mix(in srgb, ${c} 14%, transparent)` }}
                            >
                              {signedPct(d)}
                            </span>
                          );
                        })()}
                        <span aria-hidden>·</span>
                        <span className="truncate">{n.medio}</span>
                        <span aria-hidden>·</span>
                        <span className="shrink-0 tnum">{haceCuanto(n.at, ahora)}</span>
                      </span>
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
