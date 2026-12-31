"use client";

import { useMemo, useState } from "react";
import { type Txn } from "@/lib/data";
import { eur, etiquetaInstrumento, fmtDate, importeEnMoneda, sinCifras } from "@/lib/calc";
import { type OtraMoneda, importeEn } from "@/lib/historico";

const TYPE_META: Record<string, { label: string; color: string }> = {
  buy: { label: "Buy", color: "var(--pos)" },
  sell: { label: "Sell", color: "var(--neg)" },
  div: { label: "Dividend", color: "var(--alpha)" },
  dep: { label: "Deposit", color: "#00c9b1" },
  wdw: { label: "Withdrawal", color: "var(--neg)" },
  tax: { label: "Tax", color: "var(--text-muted)" },
  int: { label: "Interest", color: "#a879e5" },
  commission: { label: "Commission", color: "var(--text-dim)" },
  fee: { label: "Fee", color: "var(--text-dim)" },
  // Two legs of a currency conversion, and DEGIRO's internal sweeps between
  // the trading account and the flatex bank. Neither moves money in or out,
  // but they are in the statement, so they are in the list.
  fx: { label: "FX", color: "#4d9fff" },
  sweep: { label: "Sweep", color: "var(--text-dim)" },
  other: { label: "Other", color: "var(--text-dim)" },
};

const FILTERS = ["all", "buy", "sell", "div", "dep", "wdw", "fee", "fx", "sweep"] as const;

/**
 * Vista movil: cada tipo con su icono y un color de composicion (azules, violetas,
 * turquesa, oro), no verde ni rojo: comprar o vender no es ganar o perder.
 */
const MOVIL: Record<string, { glifo: string; color: string }> = {
  buy: { glifo: "+", color: "#60a5fa" },
  sell: { glifo: "−", color: "#c4b5fd" },
  div: { glifo: "€", color: "#e5b769" },
  dep: { glifo: "↓", color: "#2dd4bf" },
  wdw: { glifo: "↑", color: "#94a3b8" },
  tax: { glifo: "%", color: "#94a3b8" },
  int: { glifo: "%", color: "#a879e5" },
  commission: { glifo: "·", color: "#7f88b8" },
  fee: { glifo: "·", color: "#7f88b8" },
  fx: { glifo: "⇄", color: "#38bdf8" },
  sweep: { glifo: "⇆", color: "#7f88b8" },
  other: { glifo: "•", color: "#7f88b8" },
};

export default function Activity({
  transactions,
  moneda = null,
  nombres = null,
  enHoja = false,
}: {
  /** Dentro de una hoja de la vista movil: sin tarjeta ni titulo, que ya los pone ella. */
  enHoja?: boolean;
  transactions: Txn[];
  /** Nombre de cada instrumento por ticker: un fondo sale por su nombre, no por su ISIN. */
  nombres?: Record<string, string> | null;
  /**
   * Para verlo en otra moneda (la ficha de una accion en dolares): cada movimiento
   * con su importe ORIGINAL si se hizo en ella, o el de euros al cambio de hoy si
   * no (`importeEn`). Sin ella, en euros como siempre.
   */
  moneda?: OtraMoneda | null;
}) {
  const importe = (t: Txn) => importeEn(t, moneda) ?? 0;
  const formato = (v: number) => (moneda ? importeEnMoneda(v, moneda.codigo) : eur(v));
  const [filter, setFilter] = useState<string>("all");
  // Los controles aparecen cuando sirven: un filtro sin filas no se ofrece. En la
  // ficha de una posicion solo hay compras, ventas y dividendos.
  const filtros = useMemo(() => {
    const tipos = new Set(transactions.map((t) => t.type));
    return FILTERS.filter((f) => f === "all" || tipos.has(f));
  }, [transactions]);
  const [q, setQ] = useState("");
  // Paged, not all-or-nothing: the log is past a thousand rows, and both the
  // mobile and desktop markup exist in the DOM at once.
  const PAGE = 200;
  const [limit, setLimit] = useState(12);
  const [scope, setScope] = useState(`${filter}|${q}`);

  const filtered = useMemo(() => {
    return transactions.filter((t) => {
      if (filter !== "all" && t.type !== filter) return false;
      if (q) {
        // El nombre tambien se busca: "Fidelity" encuentra el fondo aunque su
        // ticker sea un ISIN.
        const hay = `${t.ticker ?? ""} ${t.ticker ? (nombres?.[t.ticker] ?? "") : ""} ${t.description ?? ""}`.toLowerCase();
        if (!hay.includes(q.toLowerCase())) return false;
      }
      return true;
    });
  }, [transactions, filter, q, nombres]);

  // Narrowing the list starts it over from the top.
  if (`${filter}|${q}` !== scope) {
    setScope(`${filter}|${q}`);
    setLimit(12);
  }

  const shown = filtered.slice(0, limit);

  return (
    <div className={enHoja ? "m-actividad" : "card"}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div className={enHoja ? "hidden" : "flex items-center gap-2"}>
          <h2 className="font-display text-lg font-600 text-text">Activity</h2>
          <span className="text-[12px] text-text-dim tnum">{filtered.length}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 max-md:w-full">
          <div className="m-filtros flex flex-wrap gap-1">
            {filtros.map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className="tap-44 rounded-md px-2.5 py-1 text-[12px] font-600 capitalize transition-colors"
                style={
                  f === filter
                    ? { background: "var(--surface-2)", color: "var(--text)" }
                    : { color: "var(--text-dim)" }
                }
              >
                {f === "all" ? "All" : TYPE_META[f]?.label ?? f}
              </button>
            ))}
          </div>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search…"
            aria-label="Search movements"
            spellCheck={false}
            className="tap-44 w-32 max-md:w-full rounded-lg border border-border bg-bg/40 px-3 py-1.5 text-[13px] text-text placeholder:text-text-dim focus:border-border-strong"
          />
        </div>
      </div>

      {/* Mobile: icono del tipo, que y cuando, y el importe */}
      <ul className="m-movs md:hidden">
        {shown.map((t, i) => {
          const meta = TYPE_META[t.type] ?? { label: t.type, color: "var(--text-dim)" };
          const m = MOVIL[t.type] ?? MOVIL.other;
          const amt = importe(t);
          return (
            <li key={`${t.date}-${i}`} className="m-mov">
              <span className="m-mov-icono" style={{ "--c": m.color } as React.CSSProperties} aria-hidden>
                {m.glifo}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-600 text-text" title={t.ticker ?? undefined}>
                  {t.ticker ? etiquetaInstrumento(t.ticker, nombres) : meta.label}
                </div>
                <div className="mt-[3px] truncate text-[12px] text-text-muted">
                  {t.ticker ? `${meta.label}, ` : ""}
                  {fmtDate(t.date)}
                  {!t.ticker && t.description ? `, ${sinCifras(t.description)}` : ""}
                </div>
              </div>
              <span
                className="shrink-0 tnum text-[15px] font-600"
                style={{ color: amt >= 0 ? "var(--pos)" : "var(--text)" }}
              >
                {amt >= 0 ? "+" : "−"}
                {formato(Math.abs(amt))}
              </span>
            </li>
          );
        })}
      </ul>

      {/* Desktop: table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[560px] border-collapse text-[14px]">
          <thead>
            <tr className="text-left text-[11px] font-600 uppercase tracking-[0.12em] text-text-dim">
              <th className="px-5 py-2 font-600">Date</th>
              <th className="px-3 py-2 font-600">Type</th>
              <th className="px-3 py-2 font-600">Position</th>
              <th className="px-5 py-2 text-right font-600">Value</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((t, i) => {
              const meta = TYPE_META[t.type] ?? { label: t.type, color: "var(--text-dim)" };
              const amt = importe(t);
              return (
                <tr key={`${t.date}-${i}`} className="border-t border-border/70">
                  <td className="px-5 py-2.5 tnum text-text-muted">{fmtDate(t.date)}</td>
                  <td className="px-3 py-2.5">
                    <span
                      className="inline-flex items-center gap-1.5 text-[13px] font-500"
                      style={{ color: meta.color }}
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ background: meta.color }}
                      />
                      {meta.label}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    {t.ticker ? (
                      <span className="block max-w-[260px] truncate font-600 text-text" title={t.ticker}>
                        {etiquetaInstrumento(t.ticker, nombres)}
                      </span>
                    ) : (
                      <span className="max-w-[240px] truncate text-[13px] text-text-dim">
                        {sinCifras(t.description)}
                      </span>
                    )}
                  </td>
                  <td
                    className="px-5 py-2.5 text-right tnum"
                    style={{ color: amt >= 0 ? "var(--pos)" : "var(--text)" }}
                  >
                    {amt >= 0 ? "+" : "−"}
                    {formato(Math.abs(amt))}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {filtered.length > shown.length ? (
        <button
          onClick={() => setLimit((l) => l + PAGE)}
          className="w-full border-t border-border py-3 text-[13px] font-600 text-text-muted transition-colors hover:text-text"
        >
          Show more{" "}
          <span className="tnum text-text-dim">
            · {shown.length} of {filtered.length}
          </span>
        </button>
      ) : (
        limit > 12 && (
          <button
            onClick={() => setLimit(12)}
            className="w-full border-t border-border py-3 text-[13px] font-600 text-text-muted transition-colors hover:text-text"
          >
            Show less <span className="tnum text-text-dim">· all {filtered.length} shown</span>
          </button>
        )
      )}
    </div>
  );
}
