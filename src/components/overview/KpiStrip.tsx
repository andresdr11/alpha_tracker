"use client";

import { type Summary } from "@/lib/data";
import { useCountUp } from "@/lib/useCountUp";
import { type Cifras } from "@/lib/cifras";
import { eur, signedEur, signedPct } from "@/lib/calc";

/**
 * Una cifra de la franja de KPIs. Exportada para que la ficha de una posicion use
 * LA MISMA celda: misma reticula, misma cuenta, mismo silencio hasta que el dato
 * es el definitivo.
 */
export function Cell({
  label,
  value,
  sub,
  tone,
  primary,
  live,
  index = 0,
  ready,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "pos" | "neg" | "alpha" | "muted";
  primary?: boolean;
  live?: boolean;
  /** Staggers the count-up across the strip, 80ms apart. */
  index?: number;
  /**
   * El dato definitivo ya esta (han llegado los precios en vivo). Hasta
   * entonces la cifra se ve a cero y la linea de abajo y el color se callan:
   * traian el valor del ultimo sync, que luego cambiaba (Today pasaba de -1.174
   * a -82, el beneficio de 1.995 a 2.791) y saltaba a la vista.
   */
  ready: boolean;
}) {
  const shown = useCountUp(value, 80 + index * 80, ready);
  // Sin color hasta que el signo sea el definitivo: pintar en rojo un "0" que al
  // llegar el dato pasa a verde es el mismo salto con otra forma.
  const color = !ready
    ? "var(--text)"
    : tone === "pos"
      ? "var(--pos)"
      : tone === "neg"
        ? "var(--neg)"
        : tone === "alpha"
          ? "var(--alpha)"
          : "var(--text)";
  return (
        /* Rejilla de tres filas con las de fuera FIJAS, que es como lo resolvio
       Orion (portfolio.html:470): "This pins every label to the same vertical
       position regardless of child count". La etiqueta y el pie no pueden
       moverse aunque uno lleve mas texto que otro.
       Las TRES filas van fijas y no solo las de fuera, porque la cifra
       primaria es de 24px y el resto de 20: con la de en medio en `auto`, esa
       diferencia descolocaba dos pixeles a las otras seis.
       El separador entra 20px por arriba y por abajo en vez de ir de borde a
       borde: hace que la franja se lea como un bloque y no como siete cajas
       pegadas. */
    <div className="relative grid content-center justify-items-center items-center gap-y-1.5 px-5 py-4 text-center [grid-template-rows:16px_28px_17px] lg:before:absolute lg:before:inset-y-5 lg:before:left-0 lg:before:w-px lg:before:bg-border lg:first:before:hidden">
      <div className="flex items-center gap-1.5 whitespace-nowrap text-[11px] font-600 uppercase leading-4 tracking-[0.13em] text-text">
        {live && (
          <span
            className="dot-live h-1.5 w-1.5 rounded-full"
            style={{ background: "var(--pos)" }}
          />
        )}
        {label}
      </div>
      <div
        className={`whitespace-nowrap font-display font-600 leading-none tnum ${primary ? "text-2xl" : "text-xl"}`}
        style={{ color }}
      >
        {shown}
      </div>
      {/* Siempre presente aunque venga vacio: si la fila desapareciera, la
          celda encogeria y se llevaria por delante la alineacion. Y nowrap
          para que un texto que no quepa se vea al instante en vez de romper
          la reticula en silencio, que es como llegamos aqui. */}
      <div className="whitespace-nowrap text-[12px] leading-[17px] text-text-muted tnum">
        {ready ? (sub ?? "") : ""}
      </div>
    </div>
  );
}

/**
 * Las cifras de beneficio, arriba de Performance. Estaban en Overview y se comian
 * la primera pantalla: el valor y el cambio del dia ya los dice el grafico, y el
 * efectivo es un trozo del donut, asi que aqui quedan las tres que no salen en
 * otro sitio. Todas leen `cifras` (calculadas UNA vez en Dashboard): el Total
 * Profit es el mismo que el P&L del grafico.
 */
export default function KpiStrip({
  summary,
  cifras,
  ready,
}: {
  summary: Summary | null;
  cifras: Cifras;
  /** Han llegado los precios en vivo (o se agoto la espera): ya se pueden contar las cifras. */
  ready: boolean;
}) {
  if (!summary) return null;
  return (
    <div className="grid grid-cols-1 divide-y divide-border overflow-hidden card sm:grid-cols-3 sm:divide-y-0">
      <Cell
        ready={ready}
        label="Total Profit"
        index={0}
        value={signedEur(cifras.gainEur)}
        // Sobre lo invertido (ponderado por dinero), no el TWR de los graficos:
        // por eso lo dice.
        sub={`${signedPct(cifras.returnPct)} on invested`}
        tone={cifras.gainEur !== null && cifras.gainEur >= 0 ? "pos" : "neg"}
        primary
      />
      <Cell
        ready={ready}
        label="Unrealized"
        index={1}
        value={signedEur(cifras.unrealizedEur)}
        sub="Open positions"
        tone={cifras.unrealizedEur !== null && cifras.unrealizedEur >= 0 ? "pos" : "neg"}
      />
      <Cell
        ready={ready}
        label="Dividends"
        index={2}
        value={eur(summary.dividendos_eur)}
        sub={`${eur(summary.dividendos_ytd_eur)} YTD`}
        tone="alpha"
      />
    </div>
  );
}
