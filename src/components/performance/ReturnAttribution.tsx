"use client";

import { useMemo, useState } from "react";
import { type Summary, type PnlBreakdown, type Position } from "@/lib/data";
import Link from "next/link";
import { signedEur, signedPct, signedPp, eur } from "@/lib/calc";
import { hrefPosicion } from "@/lib/rutas";
import { type Cifras, filasVivas } from "@/lib/cifras";
import Avatar from "@/components/Avatar";
import HorizonteMovil from "@/components/movil/HorizonteMovil";
import PodioMovil from "@/components/movil/PodioMovil";

export default function ReturnAttribution({
  summary,
  cifras,
  positions,
  breakdown,
  logos,
  accountId,
  variante = "escritorio",
}: {
  /** Vista movil: "horizonte" pinta el total y sus partes, y "movil" el podio, con las MISMAS cifras. */
  variante?: "escritorio" | "movil" | "horizonte";
  summary: Summary | null;
  /** Beneficio total, no realizado y % ya llevados al presente (`cifrasVivas`). */
  cifras: Cifras;
  /** Las posiciones que ensena la tabla de Overview, en vivo o del sync segun toque. */
  positions: Position[];
  breakdown: PnlBreakdown[];
  /** Logo por ticker, abiertas y cerradas. Es lo que permite que Tesla o el
   *  VanEck Junior salgan con su logo aqui aunque ya no esten en cartera. */
  logos: Record<string, string>;
  /** La cartera que se mira: una fila abierta lleva a la ficha de su posicion en ella. */
  accountId: string;
}) {
  // Solo las posiciones que siguen abiertas en esta cartera tienen ficha.
  const abiertas = new Set(positions.map((p) => p.ticker));
  const total = cifras.gainEur ?? 0;
  // Las filas por posicion, a la misma fecha que el total de arriba: sin esto
  // sumaban 1.995,40 EUR con la bolsa abierta y el titular decia 2.807,75.
  const rows = useMemo(
    () => filasVivas(breakdown, positions, summary?.capital_neto_eur ?? null, cifras.enVivo),
    [breakdown, positions, summary?.capital_neto_eur, cifras.enVivo],
  );
  // Locking a component re-ranks the contributors below by that component
  // alone. Clicking it again releases, as everywhere else.
  const [sel, setSel] = useState<number | null>(null);

  // Split total gain into its sources (all positive magnitudes for the bar).
  const parts = useMemo(() => {
    const unrealized = cifras.unrealizedEur ?? 0;
    const realized = summary?.realized_total_eur ?? 0;
    const dividends = summary?.dividendos_eur ?? 0;
    const fees = -(summary?.commissions_eur ?? 0);
    return [
      { label: "Unrealized", value: unrealized, color: "var(--pos)", metric: "unrealized_eur" as const },
      { label: "Realized", value: realized, color: "#4d9fff", metric: "realized_eur" as const },
      { label: "Dividends", value: dividends, color: "var(--alpha)", metric: "dividends_eur" as const },
      // Commissions arrive as a single aggregate, not per position.
      { label: "Fees", value: fees, color: "var(--neg)", metric: null },
    ];
  }, [summary, cifras.unrealizedEur]);

  const sumAbs = parts.reduce((a, p) => a + Math.abs(p.value), 0) || 1;

  const selPart = sel !== null ? parts[sel] : null;
  const metric = selPart?.metric ?? "total_pnl_eur";

  /**
   * Sin tope de filas. Habia un `.slice(0, 8)` y con un solo broker apenas se
   * notaba —eran 8 de 9 posiciones abiertas—, pero con dos carteras esconde
   * una entera: Interactive Brokers es el 4% del total, asi que sus posiciones
   * caen por debajo de la octava y no aparecian nunca. Bloom Energy era la 10.
   *
   * El contenedor ya tiene `max-h` y scroll, con su degradado al pie avisando
   * de que hay mas. El tope no ahorraba espacio: solo tiraba datos que el
   * scroll podia enseñar.
   */
  const top = useMemo(
    () =>
      [...rows]
        .filter((b) => b.ticker !== "Comisiones" && (b[metric] ?? 0) !== 0)
        .sort((a, b) => Math.abs(b[metric] ?? 0) - Math.abs(a[metric] ?? 0)),
    [rows, metric],
  );

  const dim = (i: number) => sel !== null && sel !== i;


  // Orion desvanece el pie de la lista mientras quede algo por debajo.
  const [atEnd, setAtEnd] = useState(false);

  if (variante === "horizonte") return <HorizonteMovil total={total} partes={parts} />;

  if (variante === "movil") {
    return (
      <PodioMovil
        total={total}
        partes={parts}
        filas={rows}
        logos={logos}
        abiertas={abiertas}
        accountId={accountId}
      />
    );
  }

  return (
    <div className="card p-5">
      <div className="mb-4">
        <div className="flex items-center gap-2">
          <span className="h-3 w-0.5 rounded-full" style={{ background: "var(--pos)" }} />
          <h2 className="font-display text-lg font-600 text-text">Return Attribution</h2>
        </div>
        <div className="mt-0.5 pl-3 text-[11px] uppercase tracking-[0.1em] text-text-dim">
          Where your return came from
        </div>
      </div>

      {/* Hero total + stacked bar */}
      <div className="grid gap-5 lg:grid-cols-[0.8fr_1.2fr]">
        {/* La celda de KpiStrip, tal cual: `16px 28px 17px`, `gap-y-1.5`,
            etiqueta en `--text` y cifra de 24px. Es el KPI primario de esta
            tarjeta, asi que le toca el mismo tamano que al Portfolio Value —
            no uno propio. Ver docs/design-system.md -> Los KPIs van centrados. */}
        <div className="grid content-center items-center justify-items-center gap-y-1.5 text-center [grid-template-rows:16px_28px_17px]">
          <div className="whitespace-nowrap text-[11px] font-600 uppercase leading-4 tracking-[0.13em] text-text">
            Total return
          </div>
          <div
            className="whitespace-nowrap font-display text-2xl font-600 leading-none tnum"
            style={{ color: total >= 0 ? "var(--pos)" : "var(--neg)" }}
          >
            {signedEur(total)}
          </div>
          <div className="whitespace-nowrap text-[12px] leading-[17px] text-text-muted tnum">
            {signedPct(cifras.returnPct)}
          </div>
        </div>

        <div className="flex flex-col justify-center gap-3">
          <div className="flex h-3 overflow-hidden rounded-full bg-bg/40">
            {parts.map((p, i) => (
              <button
                key={p.label}
                type="button"
                aria-pressed={sel === i}
                aria-label={`${p.label}: ${signedEur(p.value)}`}
                onClick={() => setSel((c) => (c === i ? null : i))}
                className="cursor-pointer transition-opacity"
                style={{
                  width: `${(Math.abs(p.value) / sumAbs) * 100}%`,
                  background: p.color,
                  opacity: dim(i) ? 0.25 : 1,
                }}
                title={`${p.label}: ${signedEur(p.value)}`}
              />
            ))}
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
            {parts.map((p, i) => (
              <button
                key={p.label}
                type="button"
                aria-pressed={sel === i}
                onClick={() => setSel((c) => (c === i ? null : i))}
                className="-mx-1.5 rounded-md px-1.5 py-1 text-center transition-[opacity,background-color] duration-200"
                style={{
                  opacity: dim(i) ? 0.3 : 1,
                  backgroundColor: sel === i ? "rgba(255,255,255,0.04)" : "transparent",
                }}
              >
                <div className="flex items-center justify-center gap-1.5 text-[11px] font-600 uppercase leading-4 tracking-[0.13em] text-text">
                  <span className="h-2 w-2 rounded-sm" style={{ background: p.color }} />
                  {p.label}
                </div>
                <div
                  className="mt-1.5 whitespace-nowrap font-display text-xl font-600 leading-none tnum"
                  style={{ color: p.value >= 0 ? "var(--text)" : "var(--neg)" }}
                >
                  {signedEur(p.value)}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Top contributors */}
      <div className="mt-6 border-t border-border pt-4">
        <div className="mb-3 flex items-center gap-2 text-[11px] font-600 uppercase tracking-[0.12em] text-text-dim">
          <span>Top contributors</span>
          {selPart && (
            <span style={{ color: selPart.color }}>· {selPart.label}</span>
          )}
        </div>

        {selPart && selPart.metric === null ? (
          /* Commissions come as one aggregate, so there is nothing to rank.
             Say so rather than showing an empty list. */
          <div className="rounded-[var(--radius-sm)] border border-border bg-bg/30 px-4 py-5 text-center text-[13px] text-text-muted">
            Commissions are charged per trade, not per position — DEGIRO reports them as a
            single total of{" "}
            <span className="font-600 tnum" style={{ color: "var(--neg)" }}>
              {eur(Math.abs(selPart.value))}
            </span>
            .
          </div>
        ) : (
        <div
          className={`atr-fade relative${atEnd ? " atr-fade--end" : ""}`}
        >
          {/* Cabecera pegada arriba, misma reticula que las filas. */}
          <div className="sticky top-0 z-[2] grid grid-cols-[36px_1fr_110px] items-center gap-0 border-b border-border bg-surface py-2 pl-2 pr-3.5 text-[10px] font-700 uppercase tracking-[0.06em] text-text-muted">
            <span className="text-center">#</span>
            <span className="pl-2.5">Position</span>
            <span className="text-center">P&amp;L</span>
          </div>

          <div
            key={metric}
            onScroll={(e) => {
              const el = e.currentTarget;
              setAtEnd(el.scrollHeight - el.scrollTop - el.clientHeight < 8);
            }}
            className="max-h-[294px] overflow-y-auto max-md:max-h-none max-md:overflow-visible"
          >
            {top.map((t, i) => {
              const v = t[metric] ?? 0;
              const pos = v >= 0;
              const tone = pos ? "var(--pos)" : "var(--neg)";
              return (
                <div
                  key={t.ticker}
                  /* Orion: `36px 1fr 120px 110px` (portfolio.html:1077); la
                     columna de 120 era la barra de "Share" y se quito — decia
                     el porcentaje sobre el mayor contribuyente, con lo que el
                     primero salia siempre al 100% y no significaba nada. */
                  className="atr-row grid grid-cols-[36px_1fr_110px] items-center border-b border-border py-2.5 pl-2 pr-3.5 last:border-b-0"
                  style={
                    {
                      "--row-tone": tone,
                      animationDelay: `${Math.min(i, 9) * 45}ms`,
                    } as React.CSSProperties
                  }
                >
                  <span className="text-center text-[9px] font-600 tnum text-text-dim">
                    {String(i + 1).padStart(2, "0")}
                  </span>

                  <div className="flex min-w-0 items-center gap-[7px] pl-2.5">
                    <Avatar ticker={t.ticker} logo={logos[t.ticker] ?? null} nombre={t.description} />
                    <div className="flex min-w-0 flex-col">
                      {t.is_open && abiertas.has(t.ticker) ? (
                        <Link
                          href={hrefPosicion(t.ticker, accountId)}
                          className="truncate text-[13px] font-600 text-text underline-offset-2 hover:underline"
                        >
                          {t.description || t.ticker}
                        </Link>
                      ) : (
                        <span className="truncate text-[13px] font-600 text-text">
                          {t.description || t.ticker}
                        </span>
                      )}
                      <span className="mt-px text-[10px] tracking-[0.02em] text-text-muted">
                        {t.ticker}
                      </span>
                    </div>
                  </div>

                  <div className="text-center">
                    <div className="text-[13px] font-600 tnum" style={{ color: tone }}>
                      {signedEur(v)}
                    </div>
                    {metric === "total_pnl_eur" && t.contribution_pp !== null && (
                      <div className="mt-px text-[10px] tnum text-text-dim">
                        {signedPp(t.contribution_pp)}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {top.length === 0 && (
            <div className="px-4 py-5 text-center text-[13px] text-text-dim">
              No position contributed to {selPart?.label.toLowerCase()}.
            </div>
          )}
        </div>
        )}
      </div>
    </div>
  );
}
