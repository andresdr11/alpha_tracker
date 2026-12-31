"use client";

import { useEffect, useRef, useState } from "react";

export type BenchmarkId = "sp500" | "nasdaq" | "msciw" | "dow" | "stoxx50" | "ibex" | "em";

export const BENCHMARKS: { id: BenchmarkId; name: string }[] = [
  { id: "sp500", name: "S&P 500" },
  { id: "nasdaq", name: "NASDAQ-100" },
  { id: "msciw", name: "MSCI World" },
  { id: "dow", name: "Dow Jones" },
  { id: "stoxx50", name: "Euro Stoxx 50" },
  { id: "ibex", name: "IBEX 35" },
  { id: "em", name: "MSCI EM" },
];

export function benchmarkName(id: BenchmarkId | null): string {
  return BENCHMARKS.find((b) => b.id === id)?.name ?? "benchmark";
}

/**
 * Picks one index to draw against the portfolio.
 *
 * Choosing the one already selected clears it, so there is no separate remove
 * control — the same release-by-repeating the rest of the app uses.
 */
export default function BenchmarkPicker({
  value,
  onChange,
}: {
  value: BenchmarkId | null;
  onChange: (id: BenchmarkId | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const wrap = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    // Delayed so the menu's entrance is not cut short by the focus jump.
    const t = window.setTimeout(() => input.current?.focus(), 50);
    const onDown = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const matches = BENCHMARKS.filter((b) => b.name.toLowerCase().includes(query.trim().toLowerCase()));

  function pick(id: BenchmarkId) {
    onChange(id === value ? null : id);
    setOpen(false);
  }

  return (
    <div className="relative" ref={wrap}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          setQuery(""); // a fresh list each time it opens
          setOpen((v) => !v);
        }}
        className={`tap-44 btn-compare inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-[12px] font-600 ${
          value ? "is-on" : ""
        }`}
      >
        <span aria-hidden>◇</span>
        {value ? benchmarkName(value) : "Compare"}
      </button>

      {open && (
        <div
          role="listbox"
          className="menu-in absolute right-0 z-20 mt-1.5 w-56 overflow-hidden rounded-lg border border-border-strong bg-surface shadow-xl"
        >
          <div className="border-b border-border p-1.5">
            <input
              ref={input}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search…"
              className="w-full rounded-md border border-border bg-bg/40 px-2.5 py-1.5 text-[13px] text-text placeholder:text-text-dim"
            />
          </div>

          <div className="max-h-64 overflow-y-auto p-1">
            {matches.length === 0 ? (
              <div className="px-2.5 py-4 text-center text-[13px] text-text-dim">
                No index matches “{query}”.
              </div>
            ) : (
              matches.map((b) => {
                const on = b.id === value;
                return (
                  <button
                    key={b.id}
                    type="button"
                    role="option"
                    aria-selected={on}
                    onClick={() => pick(b.id)}
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors hover:bg-surface-2"
                    style={{ color: on ? "var(--alpha)" : "var(--text-muted)" }}
                  >
                    <span
                      className="h-0 w-3.5 shrink-0 border-t border-dashed"
                      style={{ borderColor: on ? "var(--alpha)" : "var(--border-strong)" }}
                    />
                    <span className="flex-1">{b.name}</span>
                    {on && <span className="text-[11px]">✓</span>}
                  </button>
                );
              })
            )}
          </div>

          {value && (
            /* Only here while there is a selection to drop. */
            <button
              type="button"
              onClick={() => {
                onChange(null);
                setOpen(false);
              }}
              className="w-full border-t border-border py-2 text-[12px] font-600 text-text-dim transition-colors hover:text-text"
            >
              Clear comparison
            </button>
          )}
        </div>
      )}
    </div>
  );
}
