import { type Summary, type Dividends } from "@/lib/data";
import { eur, fmtDate } from "@/lib/calc";
import MonthlyIncomeChart from "./MonthlyIncomeChart";

function daysUntil(iso: string | null): number | null {
  if (!iso) return null;
  const d = new Date(iso + "T00:00:00").getTime();
  const now = Date.now();
  return Math.ceil((d - now) / (24 * 3600 * 1000));
}

function Kpi({
  label,
  value,
  sub,
  tone,
  primary,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "alpha" | "pos" | "teal";
  primary?: boolean;
}) {
  const color =
    tone === "alpha"
      ? "var(--alpha)"
      : tone === "pos"
        ? "var(--pos)"
        : tone === "teal"
          ? "#00c9b1"
          : "var(--text)";
  return (
    <div className="flex flex-col items-center justify-center px-5 py-4 text-center">
      <div className="text-[11px] font-600 uppercase tracking-[0.13em] text-text">{label}</div>
      <div
        className={`mt-1.5 whitespace-nowrap font-display font-600 tnum ${primary ? "text-2xl" : "text-xl"}`}
        style={{ color }}
      >
        {value}
      </div>
      {sub && <div className="mt-0.5 text-[12px] text-text-muted tnum">{sub}</div>}
    </div>
  );
}

export default function Income({
  summary,
  dividends,
  mktValueEur,
}: {
  summary: Summary | null;
  dividends: Dividends;
  /** Valor de las posiciones al precio de ahora (`cifrasVivas`): el yield se mide sobre el valor que ensena el KPI. */
  mktValueEur: number | null;
}) {
  const { byPosition, schedule, monthly } = dividends;

  const projectedAnnual = summary?.dividends_projected_annual_eur ?? 0;
  const totalHistorical = summary?.dividendos_eur ?? 0;
  const ytd = summary?.dividendos_ytd_eur ?? 0;
  const mktValue = mktValueEur ?? summary?.total_mkt_eur ?? 0;

  // Next payment: earliest upcoming ex-date.
  const nextPay = schedule.find((s) => {
    const d = daysUntil(s.ex_date);
    return d !== null && d >= 0;
  });
  const nextDays = nextPay ? daysUntil(nextPay.ex_date) : null;

  // Trailing 12-month average (received).
  const last12 = monthly.slice(-12);
  const monthlyAvg =
    last12.length > 0
      ? last12.reduce((a, m) => a + (m.total_eur ?? 0), 0) / last12.length
      : 0;

  const fwdYield = mktValue > 0 ? (projectedAnnual / mktValue) * 100 : null;

  const paying = byPosition.filter((p) => (p.annual_income_eur ?? 0) > 0);
  const avgYoc =
    paying.length > 0
      ? paying.reduce((a, p) => a + (p.yield_on_cost_pct ?? 0), 0) / paying.length
      : null;

  const yocSorted = [...paying].sort(
    (a, b) => (b.yield_on_cost_pct ?? 0) - (a.yield_on_cost_pct ?? 0),
  );
  const upcoming = schedule
    .filter((s) => {
      const d = daysUntil(s.ex_date);
      return d !== null && d >= 0;
    })
    .slice(0, 8);

  const thisYear = new Date().getFullYear();

  return (
    <div className="flex flex-col gap-5">
      {/* Hero */}
      <div className="m-sobre-cielo">
        <div className="text-[12px] font-600 uppercase tracking-[0.16em] text-alpha">Dividends</div>
        <h1 className="mt-1 font-display text-2xl font-600 tracking-tight text-text sm:text-3xl">
          Cash flowing into your account.
        </h1>
        <p className="mt-1 text-[14px] text-text-muted tnum">
          {eur(totalHistorical)} collected all-time · {eur(ytd)} this year
        </p>
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 divide-x divide-y divide-border overflow-hidden card sm:grid-cols-3 lg:grid-cols-5 lg:divide-y-0">
        <Kpi
          label={`Projected · ${thisYear}`}
          value={eur(projectedAnnual)}
          sub="Forward 12 months"
          tone="alpha"
          primary
        />
        <Kpi
          label="Next payment"
          value={nextDays !== null ? (nextDays === 0 ? "Today" : `${nextDays}d`) : "—"}
          sub={nextPay ? `${nextPay.ticker} · ${eur(nextPay.estimated_eur)}` : "None scheduled"}
          tone="teal"
        />
        <Kpi label="Monthly avg" value={eur(monthlyAvg)} sub="Trailing 12 months" />
        <Kpi
          label="Forward yield"
          value={fwdYield !== null ? `${fwdYield.toFixed(2)}%` : "—"}
          sub="On market value"
          tone="pos"
        />
        <Kpi
          label="Yield on cost"
          value={avgYoc !== null ? `${avgYoc.toFixed(2)}%` : "—"}
          sub={`Avg · ${paying.length} paying`}
          tone="pos"
        />
      </div>

      <MonthlyIncomeChart monthly={monthly} schedule={schedule} />

      {/* Income by position */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Yield on cost */}
        <div className="card p-5">
          <div className="mb-4 flex items-center gap-2">
            <span className="h-3 w-0.5 rounded-full" style={{ background: "var(--alpha)" }} />
            <h2 className="font-display text-lg font-600 text-text">Yield on Cost</h2>
          </div>
          {paying.length === 0 ? (
            <p className="text-[13px] text-text-dim">No dividend-paying positions yet.</p>
          ) : (
            <div className="flex flex-col gap-2.5">
              {yocSorted.map((p, i) => (
                <div
                  key={p.ticker}
                  /* Not row-hoverable: that draws its edge on the row's first
                     child, which in a table is the row's own left edge but here
                     is the ticker — a 2px bar hard against the text, reading
                     exactly like a caret. A background is enough for a list. */
                  className="-mx-1.5 flex items-center gap-3 rounded-md px-1.5 py-0.5 transition-colors hover:bg-surface-2/40"
                >
                  <div className="w-16 shrink-0 font-600 text-text">{p.ticker}</div>
                  <div className="relative h-6 flex-1 overflow-hidden rounded-md bg-bg/30">
                    {/* Grows to its value on load, staggered down the list, so
                        the ranking arrives rather than being there already. */}
                    <div
                      className="bar-fill absolute inset-y-0 left-0 rounded-md"
                      style={
                        {
                          "--to": `${Math.min(100, ((p.yield_on_cost_pct ?? 0) / (yocSorted[0].yield_on_cost_pct ?? 1)) * 100)}%`,
                          animationDelay: `${Math.min(i, 7) * 60}ms`,
                          background: "var(--alpha-dim)",
                          // The full-strength edge is what keeps a short bar
                          // readable when the fill alone is barely visible.
                          borderRight: "2px solid var(--alpha)",
                        } as React.CSSProperties
                      }
                    />
                  </div>
                  <div className="w-28 shrink-0 text-right">
                    <div className="text-[13px] font-600 tnum text-pos">
                      {(p.yield_on_cost_pct ?? 0).toFixed(2)}%
                    </div>
                    <div className="text-[11px] text-text-dim tnum">
                      {eur(p.annual_income_eur)}/yr
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Upcoming payments */}
        <div className="card p-5">
          <div className="mb-4 flex items-center gap-2">
            <span className="h-3 w-0.5 rounded-full" style={{ background: "#00c9b1" }} />
            <h2 className="font-display text-lg font-600 text-text">Upcoming Payments</h2>
          </div>
          {upcoming.length === 0 ? (
            <p className="text-[13px] text-text-dim">Nothing scheduled.</p>
          ) : (
            <div className="flex flex-col">
              {upcoming.map((s, i) => (
                <div
                  key={`${s.ticker}-${s.ex_date}-${i}`}
                  className="enter-up flex items-center justify-between border-t border-border/60 py-2.5 first:border-t-0"
                  style={{ animationDelay: `${Math.min(i, 7) * 45}ms` }}
                >
                  <div className="flex items-center gap-2">
                    {/* Only the next one. A pulse on every row would be noise;
                        on one it is a pointer. */}
                    {i === 0 && (
                      <span
                        className="dot-next h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ background: "var(--alpha)" }}
                        aria-hidden
                      />
                    )}
                    <div>
                      <div className="font-600 text-text">{s.ticker}</div>
                      <div className="text-[12px] text-text-dim capitalize">{s.frequency}</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[13px] font-600 tnum text-text">
                      {eur(s.estimated_eur)}
                    </div>
                    <div className="text-[11px] text-text-dim tnum">
                      {s.ex_date ? fmtDate(s.ex_date) : "—"}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
          <p className="mt-3 text-[11px] text-text-dim">Ex-dividend dates · estimated amounts</p>
        </div>
      </div>
    </div>
  );
}
