"use client";

import { useMemo, useState } from "react";
import { type Txn } from "@/lib/data";
import { eur, signedEur, fmtDate, sinCifras } from "@/lib/calc";
import SegmentedTabs from "@/components/SegmentedTabs";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

type Flow = { date: string; type: string; description: string | null; amount: number };
type MonthCell = { key: string; year: number; month: number; net: number; in: number; out: number };

/** Deposits and withdrawals only — the money you put in or took out. */
function isFlow(t: Txn): boolean {
  return t.type === "dep" || t.type === "wdw";
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: "pos" | "neg" }) {
  const color = tone === "pos" ? "var(--pos)" : tone === "neg" ? "var(--neg)" : "var(--text)";
  return (
    <div className="enter-up rounded-[var(--radius-sm)] border border-border bg-bg/30 px-4 py-3 text-center">
      <div className="text-[11px] uppercase tracking-[0.1em] text-text">{label}</div>
      <div className="mt-1 font-display text-lg font-600 tnum" style={{ color }}>
        {value}
      </div>
      <div className="text-[11px] text-text-dim">{sub}</div>
    </div>
  );
}

export default function Contributions({ transactions }: { transactions: Txn[] }) {
  // "all" or a year. Picking a month scopes the detail panel below.
  const [scope, setScope] = useState<string>("all");
  const [openMonth, setOpenMonth] = useState<string | null>(null);
  const [hoverMonth, setHoverMonth] = useState<string | null>(null);

  const flows = useMemo<Flow[]>(
    () =>
      transactions.filter(isFlow).map((t) => ({
        date: t.date,
        type: t.type,
        description: t.description,
        amount: t.amount_eur ?? 0,
      })),
    [transactions],
  );

  // Monthly buckets, built from the same rows the day view lists, so the bars
  // and the detail can never disagree.
  const byMonth = useMemo(() => {
    const m = new Map<string, MonthCell>();
    for (const f of flows) {
      const key = f.date.slice(0, 7);
      const [year, month] = key.split("-").map(Number);
      const c = m.get(key) ?? { key, year, month, net: 0, in: 0, out: 0 };
      c.net += f.amount;
      if (f.amount >= 0) c.in += f.amount;
      else c.out += f.amount;
      m.set(key, c);
    }
    return m;
  }, [flows]);

  const years = useMemo(
    () => [...new Set([...byMonth.values()].map((c) => c.year))].sort((a, b) => b - a),
    [byMonth],
  );

  const options = useMemo(
    () => [
      { value: "all", label: "All" },
      ...years.map((y) => ({ value: String(y), label: String(y) })),
    ],
    [years],
  );

  // The bars on screen. A year shows all twelve months even where nothing
  // happened, so an empty month reads as "nothing went in" rather than
  // disappearing; "All" shows only months that exist.
  const cells = useMemo<MonthCell[]>(() => {
    if (scope === "all") return [...byMonth.values()].sort((a, b) => a.key.localeCompare(b.key));
    const y = Number(scope);
    return MONTHS.map((_, i) => {
      const key = `${y}-${String(i + 1).padStart(2, "0")}`;
      return byMonth.get(key) ?? { key, year: y, month: i + 1, net: 0, in: 0, out: 0 };
    });
  }, [byMonth, scope]);

  // Same months a year earlier, drawn as a ghost behind — that is the
  // comparison, without a second chart to read.
  const previous = useMemo<(MonthCell | null)[]>(() => {
    if (scope === "all") return cells.map(() => null);
    const y = Number(scope) - 1;
    return MONTHS.map((_, i) => byMonth.get(`${y}-${String(i + 1).padStart(2, "0")}`) ?? null);
  }, [cells, byMonth, scope]);

  const hasPrevious = previous.some((p) => p !== null && p.net !== 0);

  const stats = useMemo(() => {
    const live = cells.filter((c) => c.net !== 0 || scope === "all");
    const net = live.reduce((a, c) => a + c.net, 0);
    const paidIn = live.reduce((a, c) => a + c.in, 0);
    const takenOut = live.reduce((a, c) => a + c.out, 0);
    const months = live.length || 1;
    return { net, paidIn, takenOut, avg: net / months, months };
  }, [cells, scope]);

  const maxAbs = Math.max(
    ...cells.map((c) => Math.abs(c.net)),
    ...previous.map((p) => Math.abs(p?.net ?? 0)),
    1,
  );

  // Runs of consecutive months belonging to the same year, so "All" can label
  // each year once underneath instead of stamping it on all twelve columns.
  const yearRuns = useMemo(() => {
    const runs: { year: number; count: number }[] = [];
    for (const c of cells) {
      const last = runs[runs.length - 1];
      if (last && last.year === c.year) last.count += 1;
      else runs.push({ year: c.year, count: 1 });
    }
    return runs;
  }, [cells]);

  const readout = useMemo(() => {
    const key = hoverMonth ?? openMonth;
    return key ? (byMonth.get(key) ?? null) : null;
  }, [hoverMonth, openMonth, byMonth]);

  const detail = useMemo(() => {
    if (!openMonth) return null;
    const rows = flows
      .filter((f) => f.date.startsWith(openMonth))
      .sort((a, b) => b.date.localeCompare(a.date));
    const cell = byMonth.get(openMonth);
    return { rows, cell };
  }, [openMonth, flows, byMonth]);

  function pickMonth(key: string, empty: boolean) {
    if (empty) return;
    setOpenMonth((cur) => (cur === key ? null : key));
  }

  function changeScope(v: string) {
    setOpenMonth(null); // the months underneath are a different set now
    setScope(v);
  }

  return (
    <div className="card p-5">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:flex-nowrap sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="h-3 w-0.5 rounded-full" style={{ background: "var(--pos)" }} />
            <h2 className="font-display text-lg font-600 text-text">Contributions</h2>
            <span className="text-[11px] text-text-dim">Deposits minus withdrawals</span>
          </div>
          <div className="mt-0.5 flex items-center gap-2 pl-3 text-[11px] uppercase tracking-[0.1em] text-text-dim">
            {openMonth && detail?.cell ? (
              <>
                <span style={{ color: "var(--text-muted)" }}>
                  {MONTHS[detail.cell.month - 1]} {detail.cell.year} · {signedEur(detail.cell.net)}
                </span>
                <button
                  type="button"
                  onClick={() => setOpenMonth(null)}
                  className="rounded px-1.5 py-0.5 uppercase tracking-[0.1em] transition-colors hover:text-text"
                  style={{ color: "var(--text-dim)" }}
                >
                  ✕ clear
                </button>
              </>
            ) : (
              <span>Monthly, net</span>
            )}
          </div>
        </div>
        <div className="shrink-0">
          <SegmentedTabs
            variant="boxed"
            label="Period"
            options={options}
            value={scope}
            onChange={changeScope}
          />
        </div>
      </div>

      <div key={scope} className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat
          label="Average / month"
          value={signedEur(stats.avg)}
          sub={`Across ${stats.months} month${stats.months === 1 ? "" : "s"}`}
          tone={stats.avg >= 0 ? "pos" : "neg"}
        />
        <Stat
          label="Net contributed"
          value={signedEur(stats.net)}
          sub={scope === "all" ? "All time" : String(scope)}
          tone={stats.net >= 0 ? "pos" : "neg"}
        />
        <Stat label="Paid in" value={eur(stats.paidIn)} sub="Deposits only" tone="pos" />
        <Stat
          label="Taken out"
          value={eur(Math.abs(stats.takenOut))}
          sub="Withdrawals only"
          tone="neg"
        />
      </div>

      {/* Reserved row for the readout, so revealing it cannot shift the bars. */}
      <div className="flex h-6 items-center gap-2 text-[12px]">
        {readout ? (
          <>
            <span className="tnum font-600" style={{ color: readout.net >= 0 ? "var(--pos)" : "var(--neg)" }}>
              {signedEur(readout.net)}
            </span>
            <span className="text-text-dim">
              {MONTHS[readout.month - 1]} {readout.year}
            </span>
            {readout.out !== 0 && readout.in !== 0 && (
              <span className="text-text-dim tnum">
                · {eur(readout.in)} in, {eur(Math.abs(readout.out))} out
              </span>
            )}
          </>
        ) : (
          <span className="text-text-dim">
            Largest month {signedEur(maxAbs)} · hover a bar for its detail
          </span>
        )}
        {hasPrevious && (
          <span className="ml-auto flex items-center gap-1.5 text-[11px] text-text-dim">
            <span
              className="inline-block h-2.5 w-3.5 rounded-[2px] border border-dashed"
              style={{ borderColor: "var(--border-strong)" }}
            />
            {Number(scope) - 1}
          </span>
        )}
      </div>

      {/* Bars. Zero runs through the middle, so withdrawals hang below it. */}
      <div className="overflow-x-auto pb-1">
        <div className={scope === "all" ? "min-w-[680px]" : "min-w-[420px]"}>
          <div
            className="relative flex items-stretch gap-[3px]"
            style={{ height: 168 }}
            onPointerLeave={() => setHoverMonth(null)}
          >
            {/* Zero line, and a quarter-height guide either side of it. */}
            <span className="pointer-events-none absolute inset-x-0 top-1/2 h-px" style={{ background: "var(--border-strong)" }} />
            <span className="pointer-events-none absolute inset-x-0 top-1/4 h-px" style={{ background: "var(--border)" }} />
            <span className="pointer-events-none absolute inset-x-0 top-3/4 h-px" style={{ background: "var(--border)" }} />

            {cells.map((c, i) => {
              const empty = c.net === 0;
              const prev = previous[i];
              const up = c.net >= 0;
              const h = (Math.abs(c.net) / maxAbs) * 92;
              const ph = prev ? (Math.abs(prev.net) / maxAbs) * 92 : 0;
              const on = openMonth === c.key || hoverMonth === c.key;
              const dim = openMonth !== null && openMonth !== c.key;
              return (
                <button
                  key={c.key}
                  type="button"
                  aria-pressed={openMonth === c.key}
                  aria-label={`${MONTHS[c.month - 1]} ${c.year}: ${signedEur(c.net)}`}
                  disabled={empty}
                  onPointerEnter={() => setHoverMonth(empty ? null : c.key)}
                  onFocus={() => setHoverMonth(empty ? null : c.key)}
                  onBlur={() => setHoverMonth(null)}
                  onClick={() => pickMonth(c.key, empty)}
                  className="group relative flex flex-1 flex-col rounded-[3px] transition-opacity disabled:cursor-default"
                  style={{ opacity: dim ? 0.28 : 1 }}
                >
                  <span
                    className="pointer-events-none absolute inset-0 rounded-[3px] transition-colors"
                    style={{ background: on ? "rgba(255,255,255,0.035)" : "transparent" }}
                  />
                  <span className="flex h-1/2 w-full items-end">
                    {up && (
                      <span className="relative block w-full" style={{ height: `${h}%` }}>
                        {prev && prev.net > 0 && (
                          <span
                            className="absolute inset-x-0 bottom-0 rounded-t-[3px] border border-b-0 border-dashed"
                            style={{ height: `${Math.min((ph / (h || 1)) * 100, 400)}%`, borderColor: "var(--border-strong)" }}
                          />
                        )}
                        <span
                          className="absolute inset-0 rounded-t-[3px] transition-opacity"
                          style={{ background: "var(--pos)", opacity: on ? 1 : 0.8 }}
                        />
                      </span>
                    )}
                  </span>
                  <span className="flex h-1/2 w-full items-start">
                    {!up && (
                      <span className="relative block w-full" style={{ height: `${h}%` }}>
                        {prev && prev.net < 0 && (
                          <span
                            className="absolute inset-x-0 top-0 rounded-b-[3px] border border-t-0 border-dashed"
                            style={{ height: `${Math.min((ph / (h || 1)) * 100, 400)}%`, borderColor: "var(--border-strong)" }}
                          />
                        )}
                        <span
                          className="absolute inset-0 rounded-b-[3px] transition-opacity"
                          style={{ background: "var(--neg)", opacity: on ? 1 : 0.8 }}
                        />
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Month row. In "All" the initial is enough — the year goes below. */}
          <div className="mt-1.5 flex gap-[3px]">
            {cells.map((c) => (
              <span
                key={c.key}
                className="flex-1 text-center text-[10px] tnum transition-colors"
                style={{
                  color:
                    openMonth === c.key || hoverMonth === c.key ? "var(--text)" : "var(--text-dim)",
                }}
              >
                {scope === "all" ? MONTHS[c.month - 1].charAt(0) : MONTHS[c.month - 1]}
              </span>
            ))}
          </div>

          {/* Year row: one label per run, with a rule marking where it starts. */}
          {scope === "all" && (
            <div className="mt-1 flex gap-[3px]">
              {yearRuns.map((r, i) => (
                <span
                  key={r.year}
                  className="border-t border-border pt-1 text-center text-[10px] font-600 tnum tracking-[0.06em] text-text-dim"
                  style={{ flexGrow: r.count, flexBasis: 0, marginLeft: i === 0 ? 0 : 3 }}
                >
                  {r.year}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Day detail for the month you picked. */}
      {detail && detail.cell && (
        <div className="mt-5 border-t border-border pt-4">
          <div className="mb-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[11px] uppercase tracking-[0.1em] text-text-dim">
            <span className="text-text">
              {MONTHS[detail.cell.month - 1]} {detail.cell.year}
            </span>
            <span>
              In <span className="tnum" style={{ color: "var(--pos)" }}>{eur(detail.cell.in)}</span>
            </span>
            <span>
              Out{" "}
              <span className="tnum" style={{ color: "var(--neg)" }}>
                {eur(Math.abs(detail.cell.out))}
              </span>
            </span>
            <span>
              Net <span className="tnum text-text">{signedEur(detail.cell.net)}</span>
            </span>
          </div>

          {detail.rows.length === 0 ? (
            <div className="px-4 py-6 text-center text-[13px] text-text-dim">
              No deposits or withdrawals this month.
            </div>
          ) : (
            <div className="flex flex-col">
              {detail.rows.map((f, i) => (
                <div
                  key={`${f.date}-${i}`}
                  className="row-hoverable enter-up flex items-center gap-3 border-t border-border/60 py-2.5 first:border-t-0"
                  style={
                    {
                      animationDelay: `${Math.min(i, 7) * 40}ms`,
                      "--row-tone": f.amount >= 0 ? "var(--pos)" : "var(--neg)",
                    } as React.CSSProperties
                  }
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ background: f.amount >= 0 ? "var(--pos)" : "var(--neg)" }}
                  />
                  <span className="w-28 shrink-0 text-[13px] tnum text-text-muted">
                    {fmtDate(f.date)}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[13px] text-text-dim">
                    {sinCifras(f.description) || (f.amount >= 0 ? "Deposit" : "Withdrawal")}
                  </span>
                  <span
                    className="shrink-0 text-[14px] font-600 tnum"
                    style={{ color: f.amount >= 0 ? "var(--pos)" : "var(--neg)" }}
                  >
                    {signedEur(f.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
