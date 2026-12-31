"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  type EstadoBolsa,
  type FaseBolsa,
  type QuotesPayload,
  cuentaAtras,
  estadoBolsas,
  resumenMercado,
} from "@/lib/market";
import { useAhora } from "@/lib/useAhora";
import { useMontado } from "@/lib/useMontado";

/**
 * El estado del mercado en la cabecera: "New York open · closes in 3h 12m",
 * "Pre-market · New York", "Markets closed · New York opens in 2h 5m".
 *
 * Sustituye al texto suelto "Extended hours · 20:59". Dice QUE bolsa y CUANTO
 * falta, y al pulsarlo desglosa cada bolsa de la cartera. Todo sale de la sesion
 * que da Yahoo (`estadoBolsas`): ni horarios ni festivos escritos a mano.
 *
 * Con la sesion de hoy ya terminada NO se dice cuando abre la proxima: no se sabe
 * sin un calendario de festivos, y un "opens in 14h" inventado un viernes por la
 * noche seria mentira. Entonces dice la hora del ultimo sync, como antes.
 *
 * Es un boton con popover (no un tooltip): ninguna informacion existe solo en
 * hover, y en el movil se abre con un toque.
 */

const COLOR_FASE: Record<FaseBolsa, string> = {
  open: "var(--pos)",
  pre: "var(--pos)",
  post: "var(--pos)",
  closed: "var(--text-dim)",
};

function hora(sec: number): string {
  return new Date(sec * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

/** "Open · closes in 5h 30m" / "Pre-market" / "Closed · opens in 2h 5m". */
function textoFila(e: EstadoBolsa): string {
  if (e.fase === "open") return e.enSeg != null ? `Open · closes in ${cuentaAtras(e.enSeg)}` : "Open";
  if (e.fase === "pre") return "Pre-market";
  if (e.fase === "post") return "After-hours";
  return e.enSeg != null ? `Closed · opens in ${cuentaAtras(e.enSeg)}` : "Closed";
}

export default function EstadoMercado({
  quotes,
  tickers,
  activo,
  tickAt,
  sincronizado,
  className = "",
}: {
  quotes: QuotesPayload | null;
  /** Solo lo que cotiza en bolsa: los fondos no tienen sesion. */
  tickers: string[];
  /** Hay mercado abierto Y se esta revalorando de verdad: el punto late. */
  activo: boolean;
  /** Hora del ultimo precio (epoch s). */
  tickAt: number | null;
  /** "Synced 27 Nov, 20:55": lo que se dice cuando no hay nada mejor. */
  sincronizado: string;
  className?: string;
}) {
  const ahora = useAhora(quotes?.fetchedAt ?? null);
  const montado = useMontado();
  const estados = useMemo(() => estadoBolsas(quotes, tickers, ahora), [quotes, tickers, ahora]);
  const resumen = resumenMercado(estados);
  const [abierto, setAbierto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const idPopover = useId();

  useEffect(() => {
    if (!abierto) return;
    const alPulsar = (e: PointerEvent) => {
      if (raiz.current && !raiz.current.contains(e.target as Node)) setAbierto(false);
    };
    const alTeclear = (e: KeyboardEvent) => e.key === "Escape" && setAbierto(false);
    document.addEventListener("pointerdown", alPulsar);
    document.addEventListener("keydown", alTeclear);
    return () => {
      document.removeEventListener("pointerdown", alPulsar);
      document.removeEventListener("keydown", alTeclear);
    };
  }, [abierto]);

  const vivo = resumen.fase !== "closed";
  const latido = vivo && activo;

  // Sin cotizaciones (o ninguna bolsa que contar): lo de siempre, la hora del sync.
  if (estados.length === 0) {
    return (
      <div className={`flex items-center gap-2 text-[12px] text-text-dim ${className}`}>
        <span className="h-1.5 w-1.5 rounded-full" style={{ background: "var(--text-dim)" }} />
        {sincronizado}
      </div>
    );
  }

  const titulo =
    resumen.fase === "open"
      ? `${resumen.nombre} open`
      : resumen.fase === "pre"
        ? "Pre-market"
        : resumen.fase === "post"
          ? "After-hours"
          : "Markets closed";
  const detalle =
    resumen.fase === "open"
      ? resumen.enSeg != null
        ? `closes in ${cuentaAtras(resumen.enSeg)}`
        : null
      : resumen.fase === "closed"
        ? resumen.enSeg != null
          ? `${resumen.nombre} opens in ${cuentaAtras(resumen.enSeg)}`
          : sincronizado
        : resumen.nombre;

  return (
    <div ref={raiz} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        aria-expanded={abierto}
        aria-controls={abierto ? idPopover : undefined}
        aria-label={`Market status: ${titulo}${detalle ? `, ${detalle}` : ""}`}
        className="mkt-chip tap-44 flex h-9 items-center gap-2 rounded-lg px-2.5 text-[12px]"
      >
        <span
          className={`h-1.5 w-1.5 shrink-0 rounded-full${latido ? " dot-live" : ""}`}
          style={{ background: COLOR_FASE[resumen.fase] }}
        />
        <span className={`font-600 ${vivo ? "text-text" : "text-text-muted"}`}>{titulo}</span>
        {detalle && <span className="text-text-dim">· {detalle}</span>}
      </button>

      {abierto && (
        <div
          id={idPopover}
          role="group"
          aria-label="Markets"
          className="menu-in absolute right-0 top-11 z-20 w-[300px] max-w-[calc(100vw-32px)] rounded-[var(--radius-sm)] border border-border-strong bg-surface p-1.5 shadow-xl"
        >
          <div className="px-3 pb-1 pt-2 text-[11px] font-600 uppercase tracking-[0.1em] text-text-dim">
            Markets
          </div>
          {estados.map((e) => (
            <div key={e.nombre} className="flex items-center gap-2.5 px-3 py-2">
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full${e.fase !== "closed" && activo ? " dot-live" : ""}`}
                style={{ background: COLOR_FASE[e.fase] }}
              />
              <span className="min-w-0 flex-1 truncate text-[13px] font-500 text-text">{e.nombre}</span>
              <span className="shrink-0 text-[12px] text-text-dim tnum">{textoFila(e)}</span>
            </div>
          ))}
          <div className="my-1 h-px bg-border" />
          <p className="px-3 pb-2 pt-1 text-[11px] leading-relaxed text-text-dim">
            {/* La hora, con la pagina montada: el servidor pinta en UTC y el
                navegador en la hora de quien mira. */}
            {tickAt && montado ? `Last price ${hora(tickAt)} · ` : ""}
            {sincronizado}
          </p>
        </div>
      )}
    </div>
  );
}
