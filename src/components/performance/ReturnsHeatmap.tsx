"use client";

import { useMemo, useState } from "react";
import { type Point } from "@/lib/data";
import { monthlyReturns, signedPct, signedEur } from "@/lib/calc";
import SegmentedTabs from "@/components/SegmentedTabs";

type View = "pct" | "eur";

const VIEW_OPTIONS = [
  { value: "pct" as View, label: "% Return" },
  { value: "eur" as View, label: "€ Profit" },
];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * Escala FIJA, la de Orion: `min(0.65, |pct| / 5 * 0.65)`, o sea que satura a
 * un ±5% mensual (portfolio.html:6631).
 *
 * Es la diferencia de fondo con lo que teniamos, y no es estetica. Escalando
 * al maximo del dato, un mes excepcional apaga a todos los demas y el mismo
 * verde significa cosas distintas segun el año que mires. Con la escala fija,
 * un color es siempre la misma rentabilidad.
 *
 * El color sale SIEMPRE del porcentaje, tambien en la vista de euros: el
 * numero cambia de unidad, el mapa de calor no.
 */
const HM_SATURATE_PCT = 5;
const HM_MAX_ALPHA = 0.65;

function cellStyle(pct: number | null): React.CSSProperties {
  if (pct === null) return { color: "var(--text-dim)" };
  const a = Math.min(HM_MAX_ALPHA, (Math.abs(pct) / HM_SATURATE_PCT) * HM_MAX_ALPHA);
  const tone = pct >= 0 ? "var(--pos)" : "var(--neg)";
  return {
    background: `color-mix(in srgb, ${tone} ${(a * 100).toFixed(1)}%, transparent)`,
  };
}

export default function ReturnsHeatmap({
  portfolio,
  pnl,
  twr,
}: {
  portfolio: Point[];
  pnl: Point[];
  /** Percentages come from here, so the calendar and the chart agree. */
  twr: Point[];
}) {
  const [view, setView] = useState<View>("pct");
  // Locked selection (click) and the cell under the pointer, which lights up
  // its whole row and column.
  const [sel, setSel] = useState<{ year: number; month: number | null } | null>(null);
  const [lit, setLit] = useState<{ year: number; month: number } | null>(null);
  const cells = useMemo(() => monthlyReturns(portfolio, pnl, twr), [portfolio, pnl, twr]);

  const years = useMemo(() => {
    const ys = [...new Set(cells.map((c) => c.year))].sort((a, b) => b - a);
    return ys;
  }, [cells]);

  const byKey = useMemo(() => {
    const m = new Map<string, (typeof cells)[number]>();
    for (const c of cells) m.set(`${c.year}-${c.month}`, c);
    return m;
  }, [cells]);

  const now = new Date();
  const curYear = now.getFullYear();
  const curMonth = now.getMonth() + 1;

  // Picking a cell scopes the whole card to its year and rings the month.
  // Scoping to a single month instead would leave "best month" and "average
  // month" answering themselves, so the year is the unit that stays meaningful.
  const scopeYear = sel?.year ?? null;
  const scopeCells = scopeYear === null ? cells : cells.filter((c) => c.year === scopeYear);
  const selCell = sel?.month ? (byKey.get(`${sel.year}-${sel.month}`) ?? null) : null;

  // Stats — over whatever is in scope
  const pctCells = scopeCells.filter((c) => c.pct !== null);
  const cumulative = pctCells.reduce((acc, c) => acc * (1 + (c.pct ?? 0) / 100), 1) - 1;
  const avgMonth =
    pctCells.length > 0 ? pctCells.reduce((a, c) => a + (c.pct ?? 0), 0) / pctCells.length : 0;
  const best = pctCells.reduce<(typeof cells)[number] | null>(
    (b, c) => (b === null || (c.pct ?? 0) > (b.pct ?? 0) ? c : b),
    null,
  );
  const worst = pctCells.reduce<(typeof cells)[number] | null>(
    (b, c) => (b === null || (c.pct ?? 0) < (b.pct ?? 0) ? c : b),
    null,
  );
  const monthLbl = (c: (typeof cells)[number] | null) =>
    c ? `${MONTHS[c.month - 1]} ${c.year}` : "—";

  function toggleCell(year: number, month: number) {
    setSel((cur) => (cur?.year === year && cur.month === month ? null : { year, month }));
  }

  function annual(year: number): number {
    return (
      cells
        .filter((c) => c.year === year && c.pct !== null)
        .reduce((acc, c) => acc * (1 + (c.pct ?? 0) / 100), 1) - 1
    ) * 100;
  }

  return (
    <div className="overflow-hidden card p-5">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-3 w-0.5 rounded-full" style={{ background: "var(--pos)" }} />
            <h2 className="font-display text-lg font-600 text-text">Returns Calendar</h2>
          </div>
          <div className="mt-0.5 flex items-center gap-2 pl-3 text-[11px] uppercase tracking-[0.1em] text-text-dim">
            {sel === null ? (
              <span>Monthly performance</span>
            ) : (
              <>
                <span style={{ color: "var(--text-muted)" }}>
                  {selCell ? `${MONTHS[selCell.month - 1]} ${sel.year}` : sel.year}
                  {selCell?.pct != null && ` · ${signedPct(selCell.pct)}`}
                </span>
                {/* Only exists while there is something to clear. */}
                <button
                  type="button"
                  onClick={() => setSel(null)}
                  className="rounded px-1.5 py-0.5 uppercase tracking-[0.1em] transition-colors hover:text-text"
                  style={{ color: "var(--text-dim)" }}
                >
                  ✕ clear
                </button>
              </>
            )}
          </div>
        </div>
        <SegmentedTabs
          variant="boxed"
          label="Calendar units"
          options={VIEW_OPTIONS}
          value={view}
          onChange={setView}
        />
      </div>

      {/* Stats strip — keyed on the scope so the tiles re-enter when the
          numbers behind them change. A figure that moves without moving is a
          figure you miss. */}
      <div key={scopeYear ?? "all"} className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="enter-up rounded-[var(--radius-sm)] border border-border bg-bg/30 px-4 py-3 text-center" style={{ animationDelay: "0ms" }}>
          <div className="text-[11px] uppercase tracking-[0.1em] text-text">Cumulative</div>
          <div
            className="mt-1 font-display text-lg font-600 tnum"
            style={{ color: cumulative >= 0 ? "var(--pos)" : "var(--neg)" }}
          >
            {signedPct(cumulative * 100)}
          </div>
        </div>
        <div className="enter-up rounded-[var(--radius-sm)] border border-border bg-bg/30 px-4 py-3 text-center" style={{ animationDelay: "60ms" }}>
          <div className="text-[11px] uppercase tracking-[0.1em] text-text">Avg Month</div>
          <div
            className="mt-1 font-display text-lg font-600 tnum"
            style={{ color: avgMonth >= 0 ? "var(--pos)" : "var(--neg)" }}
          >
            {signedPct(avgMonth)}
          </div>
        </div>
        <div className="enter-up rounded-[var(--radius-sm)] border border-border bg-bg/30 px-4 py-3 text-center" style={{ animationDelay: "120ms" }}>
          <div className="text-[11px] uppercase tracking-[0.1em] text-text">Best Month</div>
          <div className="mt-1 font-display text-lg font-600 tnum text-pos">
            {best ? signedPct(best.pct) : "—"}
          </div>
          <div className="text-[11px] text-text-dim">{monthLbl(best)}</div>
        </div>
        <div className="enter-up rounded-[var(--radius-sm)] border border-border bg-bg/30 px-4 py-3 text-center" style={{ animationDelay: "180ms" }}>
          <div className="text-[11px] uppercase tracking-[0.1em] text-text">Worst Month</div>
          <div className="mt-1 font-display text-lg font-600 tnum text-neg">
            {worst ? signedPct(worst.pct) : "—"}
          </div>
          <div className="text-[11px] text-text-dim">{monthLbl(worst)}</div>
        </div>
      </div>

      {/* Heatmap grid */}
      <div className="overflow-x-auto">
        {/* Orion: table-layout fijo, 2px de separacion y 700px minimos
            (portfolio.html:1235). Con `auto` las columnas bailan segun cuantas
            cifras lleve cada mes. */}
        <table className="w-full min-w-[700px] table-fixed border-separate border-spacing-[2px] text-center tnum">
          <thead>
            <tr className="text-[11px] font-600 uppercase tracking-[0.08em] text-text-dim">
              <th className="w-16 px-2 py-1.5" />
              {MONTHS.map((m, mi) => {
                const month = mi + 1;
                const isNow = month === curMonth;
                return (
                  <th
                    key={m}
                    /* Pasar por la cabecera enciende la columna entera: en
                       Orion es como se lee "todos los marzos" de un vistazo. */
                    onPointerEnter={() => setLit({ year: -1, month })}
                    onPointerLeave={() => setLit(null)}
                    className="cursor-default px-1 py-1.5 font-600 transition-colors"
                    style={{
                      color: lit?.month === month || isNow ? "var(--text)" : undefined,
                      borderBottom: isNow
                        ? "2px solid color-mix(in srgb, var(--pos) 45%, transparent)"
                        : undefined,
                    }}
                  >
                    {m}
                  </th>
                );
              })}
              <th className="w-[118px] px-2 py-1.5 font-600">Year</th>
            </tr>
          </thead>
          <tbody>
            {years.map((year, yi) => {
              const out = scopeYear !== null && year !== scopeYear;
              return (
              <tr key={year} className={out ? "hm-row--out" : undefined}>
                <td
                  className="px-1 text-center font-600"
                  style={{
                    borderLeft:
                      year === curYear
                        ? "2px solid color-mix(in srgb, var(--pos) 55%, transparent)"
                        : "2px solid transparent",
                  }}
                >
                  {/* The year label stays clickable even in a faded row, so you
                      can jump straight from one year to another. */}
                  <button
                    type="button"
                    onClick={() => setSel((cur) => (cur?.year === year && cur.month === null ? null : { year, month: null }))}
                    className="tap-44 rounded px-1 transition-colors"
                    style={{
                      color:
                        scopeYear === year || year === curYear
                          ? "var(--pos)"
                          : "var(--text-muted)",
                      pointerEvents: "auto",
                    }}
                  >
                    {year}
                  </button>
                </td>
                {MONTHS.map((_, mi) => {
                  const month = mi + 1;
                  const c = byKey.get(`${year}-${month}`);
                  const raw = c ? (view === "pct" ? c.pct : c.eur) : null;
                  const live = c != null && raw !== null;
                  const isLit =
                    live && lit != null && (lit.year === year || lit.month === month);
                  const isLocked = sel?.year === year && sel.month === month;
                  return (
                    <td
                      key={mi}
                      className={`hm-cell hm-cell-in h-[50px] p-0${live ? " hm-cell--live" : ""}${
                        isLit ? " hm-cell--lit" : ""
                      }${isLocked ? " hm-cell--locked" : ""}${
                        year === curYear || month === curMonth ? " hm-now" : ""
                      }`}
                      style={
                        {
                          "--row-tone": (c?.pct ?? 0) >= 0 ? "var(--pos)" : "var(--neg)",
                          // Topado a 900ms como Orion: ocho años de tabla no
                          // pueden tardar ocho segundos en entrar.
                          animationDelay: `${Math.min(900, yi * 45 + mi * 16)}ms`,
                        } as React.CSSProperties
                      }
                    >
                      {/* A button, not a bare cell: the grid is a control, so
                          it has to be reachable with the keyboard too. */}
                      <span
                        role={live ? "button" : undefined}
                        tabIndex={live ? 0 : undefined}
                        aria-pressed={live ? isLocked : undefined}
                        aria-label={
                          live
                            ? `${MONTHS[mi]} ${year}: ${signedPct(c!.pct ?? 0)}`
                            : undefined
                        }
                        className="h-full w-full font-600 text-[13px]"
                        style={cellStyle(c?.pct ?? null)}
                        onPointerEnter={live ? () => setLit({ year, month }) : undefined}
                        onPointerLeave={live ? () => setLit(null) : undefined}
                        onFocus={live ? () => setLit({ year, month }) : undefined}
                        onBlur={live ? () => setLit(null) : undefined}
                        onClick={live ? () => toggleCell(year, month) : undefined}
                        onKeyDown={
                          live
                            ? (e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  toggleCell(year, month);
                                }
                              }
                            : undefined
                        }
                      >
                        {live
                          ? view === "pct"
                            ? `${raw! >= 0 ? "+" : "−"}${Math.abs(raw!).toFixed(1)}`
                            : signedEur(raw!).replace("€", "")
                          : " "}
                      </span>
                    </td>
                  );
                })}
                {/* .mh-th-annual / .mh-annual-pct: 118px, 3px de filo a la
                    izquierda y la cifra a 18px. Es el total del año y se lee
                    como un total, no como un mes más. */}
                <td
                  className="rounded-[3px] px-3 font-display text-[18px] font-600"
                  style={{
                    color: annual(year) >= 0 ? "var(--pos)" : "var(--neg)",
                    borderLeft: "3px solid var(--border)",
                  }}
                >
                  {signedPct(annual(year), 1)}
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* .mh-scale-footer: la barra de 130px con sus topes. Sin ella la escala
          fija es un secreto — con ella, un verde a media saturación se lee
          como "algo más de 2%" sin tener que pasar el ratón. */}
      <div className="-mx-5 -mb-5 mt-4 flex items-center justify-end gap-2.5 border-t border-border px-[18px] py-[9px]">
        <span className="text-[9px] font-600 uppercase tracking-[0.08em] text-text-dim">
          Monthly return
        </span>
        <div className="flex flex-col gap-0.5">
          <div
            className="h-[5px] w-[130px] rounded-[2px] border border-border"
            style={{
              background:
                "linear-gradient(to right," +
                " color-mix(in srgb, var(--neg) 80%, transparent) 0%," +
                " color-mix(in srgb, var(--neg) 12%, transparent) 38%," +
                " rgba(255,255,255,0.05) 50%," +
                " color-mix(in srgb, var(--pos) 12%, transparent) 62%," +
                " color-mix(in srgb, var(--pos) 80%, transparent) 100%)",
            }}
          />
          <div className="flex w-[130px] justify-between text-[8px] tnum text-text-dim">
            <span>−{HM_SATURATE_PCT}%</span>
            <span>0</span>
            <span>+{HM_SATURATE_PCT}%</span>
          </div>
        </div>
      </div>
    </div>
  );
}
