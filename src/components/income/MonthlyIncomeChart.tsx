"use client";

import { useMemo, useState } from "react";
import { type DivMonth, type DivSchedule } from "@/lib/data";
import { eur } from "@/lib/calc";

const MONTHS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const MONTHS_FULL = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

type Bar = {
  key: string;
  year: number;
  month: number;
  received: number;
  projected: number;
};

export default function MonthlyIncomeChart({
  monthly,
  schedule,
}: {
  monthly: DivMonth[];
  schedule: DivSchedule[];
}) {
  const [hover, setHover] = useState<number | null>(null);

  const bars = useMemo<Bar[]>(() => {
    // Received: from monthly history.
    const map = new Map<string, Bar>();
    for (const m of monthly) {
      const key = `${m.year}-${String(m.month).padStart(2, "0")}`;
      map.set(key, { key, year: m.year, month: m.month, received: m.total_eur ?? 0, projected: 0 });
    }
    // Projected: sum scheduled estimates by ex_date month (future).
    for (const s of schedule) {
      if (!s.ex_date) continue;
      const d = new Date(s.ex_date + "T00:00:00");
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const b = map.get(key) ?? {
        key,
        year: d.getFullYear(),
        month: d.getMonth() + 1,
        received: 0,
        projected: 0,
      };
      b.projected += s.estimated_eur ?? 0;
      map.set(key, b);
    }
    // Build a continuous month range covering the data, keep last ~18.
    const keys = [...map.keys()].sort();
    if (keys.length === 0) return [];
    const all = keys.map((k) => map.get(k)!);
    return all.slice(-18);
  }, [monthly, schedule]);

  const max = Math.max(...bars.map((b) => b.received + b.projected), 1);
  const active = hover !== null ? bars[hover] : null;

  return (
    <div className="card p-5">
      <div className="mb-1 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="h-3 w-0.5 rounded-full" style={{ background: "var(--alpha)" }} />
          <h2 className="font-display text-lg font-600 text-text">Monthly Income</h2>
        </div>
        <div className="flex items-center gap-4 text-[11px]">
          <span className="flex items-center gap-1.5 text-text-dim">
            <span className="h-2 w-2 rounded-sm" style={{ background: "var(--alpha)" }} />
            Received
          </span>
          <span className="flex items-center gap-1.5 text-text-dim">
            <span
              className="h-2 w-2 rounded-sm"
              style={{ background: "var(--alpha)", opacity: 0.35 }}
            />
            Projected
          </span>
        </div>
      </div>

      <div className="mb-4 h-5 text-[13px] tnum text-text-muted">
        {active ? (
          <span>
            <span className="font-600 text-text">
              {MONTHS_FULL[active.month - 1]} {active.year}
            </span>{" "}
            · {eur(active.received > 0 ? active.received : active.projected)}
            {active.projected > 0 && active.received === 0 ? " projected" : ""}
          </span>
        ) : (
          <span className="text-text-dim">Hover a bar for detail</span>
        )}
      </div>

      <div className="flex h-40 items-end gap-1.5">
        {bars.map((b, i) => {
          const total = b.received + b.projected;
          const hProj = (b.projected / max) * 100;
          const hRecv = (b.received / max) * 100;
          return (
            <div
              key={b.key}
              className="flex h-full flex-1 cursor-default flex-col justify-end"
              onPointerEnter={() => setHover(i)}
              onPointerLeave={() => setHover(null)}
            >
              <div className="flex flex-col justify-end" style={{ height: "100%" }}>
                {b.projected > 0 && (
                  <div
                    className="w-full rounded-t-[3px]"
                    style={{ height: `${hProj}%`, background: "var(--alpha)", opacity: 0.35 }}
                  />
                )}
                <div
                  className={b.projected > 0 ? "" : "rounded-t-[3px]"}
                  style={{
                    height: `${hRecv}%`,
                    background: "var(--alpha)",
                    opacity: hover === i ? 1 : 0.85,
                  }}
                />
              </div>
              <div className="mt-1.5 text-center text-[9px] text-text-dim tnum">
                {b.month === 1 ? b.year % 100 : MONTHS[b.month - 1]}
              </div>
              {/* keep total referenced */}
              <span className="hidden">{total}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
