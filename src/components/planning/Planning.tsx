"use client";

import { useMemo, useState } from "react";
import { eur, TAPADO, estaOculto } from "@/lib/calc";
import { valorFuturo as fv } from "@/lib/plan";

const HORIZONS = [5, 10, 20, 30, 40];
const MILESTONES = [100_000, 250_000, 500_000, 1_000_000, 2_000_000];

/** Goal slider (0–100) maps log-scale to €50k–€3M. */
function sliderToGoal(s: number): number {
  const g = 50_000 * (3_000_000 / 50_000) ** (s / 100);
  return Math.round(g / 5_000) * 5_000;
}

function fmtK(n: number): string {
  if (estaOculto()) return `€${TAPADO}`;
  if (n >= 1_000_000) return `€${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M`;
  return `€${Math.round(n / 1000)}k`;
}

const VB_W = 1000;
const VB_H = 300;
const PAD = 8;

export default function Planning({
  startValue,
  avgMonthly,
}: {
  startValue: number;
  avgMonthly: number | null;
}) {
  const defaultPmt = avgMonthly && avgMonthly > 0 ? Math.min(2000, Math.round(avgMonthly / 50) * 50) : 500;
  const [pmt, setPmt] = useState(defaultPmt);
  const [rate, setRate] = useState(7);
  const [goalSlider, setGoalSlider] = useState(39);
  const [horizon, setHorizon] = useState(20);

  const goal = sliderToGoal(goalSlider);

  const proj = useMemo(() => {
    const years = Array.from({ length: horizon + 1 }, (_, y) => y);
    const base = years.map((y) => fv(startValue, pmt, rate, y * 12));
    const bull = years.map((y) => fv(startValue, pmt, rate + 3, y * 12));
    const bear = years.map((y) => fv(startValue, pmt, Math.max(0, rate - 3), y * 12));
    return { years, base, bull, bear };
  }, [startValue, pmt, rate, horizon]);

  const baseEnd = proj.base[proj.base.length - 1];
  const bullEnd = proj.bull[proj.bull.length - 1];
  const bearEnd = proj.bear[proj.bear.length - 1];

  /* Sin `useMemo`. El compilador de React decide no memoizar este valor —son
     480 iteraciones de una funcion aritmetica— y un `useMemo` manual que el
     compilador no puede preservar le hace saltarse la optimizacion del
     COMPONENTE ENTERO, que sale mucho mas caro que recalcular esto. */
  const timeToGoal = (() => {
    if (startValue >= goal) return { years: 0, reached: true };
    for (let m = 1; m <= 40 * 12; m++) {
      if (fv(startValue, pmt, rate, m) >= goal) return { years: m / 12, reached: true };
    }
    return { years: 40, reached: false };
  })();

  const milestones = useMemo(() => {
    return MILESTONES.filter((m) => m > startValue).map((m) => {
      let year: number | null = null;
      for (let mo = 1; mo <= horizon * 12; mo++) {
        if (fv(startValue, pmt, rate, mo) >= m) {
          year = Math.round((mo / 12) * 10) / 10;
          break;
        }
      }
      return { value: m, year };
    });
  }, [startValue, pmt, rate, horizon]);

  // Chart geometry
  const yMax = Math.max(bullEnd, goal) * 1.05;
  const x = (i: number) => PAD + (i / horizon) * (VB_W - 2 * PAD);
  const y = (v: number) => PAD + (1 - v / yMax) * (VB_H - 2 * PAD);
  const path = (arr: number[]) => arr.map((v, i) => `${x(i)},${y(v)}`).join(" ");
  const goalY = y(goal);

  return (
    <div className="flex flex-col gap-5">
      {/* KPI strip */}
      <div className="grid grid-cols-2 divide-x divide-y divide-border overflow-hidden card sm:grid-cols-4 sm:divide-y-0">
        <div className="flex flex-col items-center justify-center px-5 py-4 text-center">
          <div className="text-[11px] font-600 uppercase tracking-[0.13em] text-text">
            Projected value
          </div>
          <div className="mt-1.5 whitespace-nowrap font-display text-2xl font-600 tnum text-pos">
            {eur(baseEnd, { decimals: 0 })}
          </div>
          <div className="mt-0.5 text-[12px] text-text-muted tnum">in {horizon} years · base case</div>
        </div>
        <div className="flex flex-col items-center justify-center px-5 py-4 text-center">
          <div className="text-[11px] font-600 uppercase tracking-[0.13em] text-text">Bear</div>
          <div className="mt-1.5 whitespace-nowrap font-display text-xl font-600 tnum text-neg">
            {eur(bearEnd, { decimals: 0 })}
          </div>
          <div className="mt-0.5 text-[12px] text-text-dim tnum">base −3%</div>
        </div>
        <div className="flex flex-col items-center justify-center px-5 py-4 text-center">
          <div className="text-[11px] font-600 uppercase tracking-[0.13em] text-text">Bull</div>
          <div className="mt-1.5 whitespace-nowrap font-display text-xl font-600 tnum" style={{ color: "#00c9b1" }}>
            {eur(bullEnd, { decimals: 0 })}
          </div>
          <div className="mt-0.5 text-[12px] text-text-dim tnum">base +3%</div>
        </div>
        <div className="flex flex-col items-center justify-center px-5 py-4 text-center">
          <div className="text-[11px] font-600 uppercase tracking-[0.13em] text-text">
            Time to goal
          </div>
          <div className="mt-1.5 whitespace-nowrap font-display text-xl font-600 tnum text-alpha">
            {timeToGoal.reached
              ? timeToGoal.years === 0
                ? "Reached"
                : `${timeToGoal.years.toFixed(1)}y`
              : ">40y"}
          </div>
          <div className="mt-0.5 text-[12px] text-text-dim tnum">{fmtK(goal)} target</div>
        </div>
      </div>

      {/* Trajectory + assumptions */}
      <div className="card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div className="flex items-center gap-2">
            <span className="h-3 w-0.5 rounded-full" style={{ background: "var(--pos)" }} />
            <h2 className="font-display text-lg font-600 text-text">Trajectory</h2>
            <span className="text-[11px] uppercase tracking-[0.08em] text-text-dim">
              · {horizon} years
            </span>
          </div>
          <div className="flex gap-1">
            {HORIZONS.map((h) => (
              <button
                key={h}
                onClick={() => setHorizon(h)}
                className="tap-44 rounded-md px-2.5 py-1.5 text-[13px] font-600 tnum transition-colors"
                style={
                  h === horizon
                    ? { background: "var(--surface-2)", color: "var(--text)" }
                    : { color: "var(--text-dim)" }
                }
              >
                {h}Y
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-5 p-5 lg:grid-cols-[1.6fr_1fr]">
          {/* Chart */}
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-4 text-[10px] font-600 uppercase tracking-[0.06em] text-text-dim">
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-0.5 w-4 rounded" style={{ background: "var(--pos)" }} />
                Base
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-0 w-4" style={{ borderTop: "1.5px dashed #00c9b1" }} />
                Bull
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-0 w-4" style={{ borderTop: "1.5px dashed var(--neg)" }} />
                Bear
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-0 w-4" style={{ borderTop: "1.5px dashed var(--alpha)" }} />
                Goal
              </span>
            </div>
            <svg viewBox={`0 0 ${VB_W} ${VB_H}`} preserveAspectRatio="none" className="h-[clamp(200px,32vh,300px)] w-full">
              <defs>
                <linearGradient id="planFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--pos)" stopOpacity="0.18" />
                  <stop offset="100%" stopColor="var(--pos)" stopOpacity="0" />
                </linearGradient>
              </defs>
              {goal < yMax && (
                <line x1={PAD} y1={goalY} x2={VB_W - PAD} y2={goalY} stroke="var(--alpha)" strokeWidth="1" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />
              )}
              <polygon points={`${x(0)},${VB_H - PAD} ${path(proj.base)} ${x(horizon)},${VB_H - PAD}`} fill="url(#planFill)" />
              <polyline points={path(proj.bull)} fill="none" stroke="#00c9b1" strokeWidth="1.5" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />
              <polyline points={path(proj.bear)} fill="none" stroke="var(--neg)" strokeWidth="1.5" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />
              <polyline points={path(proj.base)} fill="none" stroke="var(--pos)" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            </svg>

            {/* Milestones */}
            {milestones.length > 0 && (
              <div className="mt-4">
                <div className="mb-2 text-[10px] font-700 uppercase tracking-[0.1em] text-text-dim">
                  Milestones
                </div>
                <div className="flex flex-wrap gap-2">
                  {milestones.map((m) => (
                    <div
                      key={m.value}
                      className="rounded-lg border border-border bg-bg/30 px-3 py-1.5 text-[12px]"
                    >
                      <span className="font-600 text-text">{fmtK(m.value)}</span>{" "}
                      <span className="text-text-dim tnum">
                        {m.year !== null ? `${m.year}y` : `>${horizon}y`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Assumptions */}
          <div className="flex flex-col gap-4">
            <Assumption
              label="Monthly contribution"
              value={eur(pmt, { decimals: 0 })}
              hint={avgMonthly ? `your avg ${eur(Math.max(0, avgMonthly), { decimals: 0 })}` : undefined}
              min={0}
              max={2000}
              step={50}
              cur={pmt}
              onChange={setPmt}
              accent="var(--pos)"
            />
            <Assumption
              label="Expected return"
              value={`${rate.toFixed(1)}%`}
              hint="S&P historic ~10%"
              min={3}
              max={15}
              step={0.5}
              cur={rate}
              onChange={setRate}
              accent="var(--pos)"
            />
            <Assumption
              label="Goal target"
              value={fmtK(goal)}
              hint="FI target"
              min={0}
              max={100}
              step={1}
              cur={goalSlider}
              onChange={setGoalSlider}
              accent="var(--alpha)"
            />
            <div className="rounded-[var(--radius-sm)] border border-border bg-bg/30 p-4">
              <div className="text-[11px] font-600 uppercase tracking-[0.1em] text-text-dim">
                Your plan
              </div>
              <p className="mt-2 text-[13px] leading-relaxed text-text-muted">
                Investing <span className="font-600 text-text">{eur(pmt, { decimals: 0 })}/mo</span> at{" "}
                <span className="font-600 text-text">{rate.toFixed(1)}%</span> grows your{" "}
                <span className="font-600 text-text">{eur(startValue, { decimals: 0 })}</span> to{" "}
                <span className="font-600 text-pos">{eur(baseEnd, { decimals: 0 })}</span> in {horizon}{" "}
                years.{" "}
                {timeToGoal.reached && timeToGoal.years > 0 ? (
                  <>
                    You&rsquo;d hit your <span className="font-600 text-alpha">{fmtK(goal)}</span> goal
                    in ~<span className="font-600 text-text">{timeToGoal.years.toFixed(1)} years</span>.
                  </>
                ) : timeToGoal.years === 0 ? (
                  <>You&rsquo;ve already passed your {fmtK(goal)} goal. 🎉</>
                ) : (
                  <>
                    At this pace the <span className="font-600 text-alpha">{fmtK(goal)}</span> goal takes
                    over 40 years — raise the contribution or return.
                  </>
                )}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Assumption({
  label,
  value,
  hint,
  min,
  max,
  step,
  cur,
  onChange,
  accent,
}: {
  label: string;
  value: string;
  hint?: string;
  min: number;
  max: number;
  step: number;
  cur: number;
  onChange: (n: number) => void;
  accent: string;
}) {
  return (
    <div className="rounded-[var(--radius-sm)] border border-border bg-bg/30 p-4">
      <div className="flex items-baseline justify-between">
        <span className="text-[12px] font-600 text-text-muted">{label}</span>
        <span className="font-display text-lg font-600 tnum" style={{ color: accent }}>
          {value}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={cur}
        onChange={(e) => onChange(Number(e.target.value))}
        className="range-touch mt-2 w-full cursor-pointer"
        style={{ accentColor: accent }}
      />
      {hint && <div className="mt-1 text-center text-[10px] text-text-dim">{hint}</div>}
    </div>
  );
}
