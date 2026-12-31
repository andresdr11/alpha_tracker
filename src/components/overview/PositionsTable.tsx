"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { hrefPosicion } from "@/lib/rutas";
import { type Position } from "@/lib/data";
import { eur, signedEur, signedPct, precioEn as precio, fmtUnidades as titulos, nombreCorto } from "@/lib/calc";
import Sparkline from "@/components/Sparkline";
import Avatar from "@/components/Avatar";
import Ticking from "@/components/Ticking";

/** First 8 rows cascade at 55ms each; the rest arrive instantly. Without the
 *  cut-off a 60-row table takes three seconds to draw itself. */
function enterDelay(i: number): string {
  return i < 8 ? `${i * 55}ms` : "0ms";
}

type SortKey = "ticker" | "weight_pct" | "mkt_eur" | "trend" | "gain";

/**
 * Dos modos, no dos interruptores.
 *
 * Es como lo hace la app de DEGIRO y tiene su logica: cada modo responde a una
 * pregunta distinta y necesita SU pareja de columnas.
 *
 *   ahora   precio x titulos   <->   cuanto se ha movido hoy
 *   coste   precio y BEP       <->   cuanto llevo ganado
 *
 * Separarlos en dos toggles independientes permitiria acabar en "precio x
 * titulos" con "ganancia total", que no responde a ninguna de las dos.
 */
type Modo = "ahora" | "coste";

/**
 * Cinco columnas, no siete.
 *
 * Habia `Cost`, `Value`, `P&L` y `Return`, y entre las cuatro solo hay DOS
 * numeros independientes: P&L = Value - Cost, y Return = P&L / Cost. Cualquier
 * pareja determina las otras dos.
 *
 * Ahora el coste se ve como BEP por titulo —que es mas util que el total, y es
 * lo que ensena el broker— y la ganancia va en una sola celda con su euro y su
 * porcentaje, que es como se lee de todas formas.
 */
const columnas = (modo: Modo): { key: SortKey; label: string; align: "left" | "right" | "center" }[] => [
  { key: "ticker", label: modo === "ahora" ? "Price × N" : "Price, BEP", align: "left" },
  { key: "weight_pct", label: "Weight", align: "right" },
  { key: "mkt_eur", label: "Value", align: "right" },
  { key: "trend", label: "30-day", align: "center" },
  { key: "gain", label: modo === "ahora" ? "Day +/−" : "P&L", align: "right" },
];


function trendPct(spark: number[] | null): number | null {
  if (!spark || spark.length < 2) return null;
  return ((spark[spark.length - 1] - spark[0]) / spark[0]) * 100;
}

export default function PositionsTable({
  positions,
  logos,
  accountId,
  focusTicker,
  onFocusHandled,
  accion,
}: {
  positions: Position[];
  /** La cartera que se mira: la ficha de una posicion se abre en ella. */
  accountId: string;
  /** Logo por ticker, de `instrument_logos`. Es la unica fuente: `positions`
   * ya no lleva logo. Tenerlo en dos sitios los hacia coincidir por disciplina
   * y no por construccion — y dejaron de coincidir. (La tabla
   *  nueva se puebla en el primer sync tras la migracion. */
  logos: Record<string, string>;
  /** Set by the donut: scroll this row into view and flash it. */
  focusTicker?: string | null;
  onFocusHandled?: () => void;
  /** Boton de accion junto al buscador (Add transaction en cuentas manuales). */
  accion?: React.ReactNode;
}) {
  const [q, setQ] = useState("");
  const router = useRouter();
  /**
   * Toda la fila abre la ficha de la posicion, no solo el nombre. El nombre es
   * ademas un enlace de verdad (teclado, Ctrl+clic, pestaña nueva); el clic en el
   * resto de la fila hace lo mismo salvo si cae en otro control.
   */
  const abrir = (e: React.MouseEvent, ticker: string) => {
    if ((e.target as HTMLElement).closest("a, button, input")) return;
    router.push(hrefPosicion(ticker, accountId));
  };
  /**
   * El modo es estado de la TABLA, no de la cuenta: cambiar de cartera en el
   * selector de arriba no lo resetea.
   */
  const [modo, setModo] = useState<Modo>("ahora");
  const COLUMNS = columnas(modo);
  const buscador = useRef<HTMLInputElement>(null);
  // Cuantas posiciones suben y cuantas bajan en lo que enseña la columna de
  // ganancia. Es un recuento de signos, no una cuenta financiera.
  const resumen = useMemo(() => {
    let up = 0;
    let down = 0;
    for (const p of positions) {
      const g = modo === "ahora" ? p.day_eur : p.pnl_eur;
      if (g == null) continue;
      if (g > 0) up++;
      else if (g < 0) down++;
    }
    return { up, down };
  }, [positions, modo]);

  // `/` salta al buscador, con la guarda de siempre: escribir una barra dentro
  // de un campo no puede disparar el atajo.
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
      e.preventDefault();
      buscador.current?.focus();
    };
    document.addEventListener("keydown", alTeclear);
    return () => document.removeEventListener("keydown", alTeclear);
  }, []);
  // Sorting, Orion's rules: a fresh column starts descending, because you look
  // for the biggest first; clicking it again flips.
  // Abre ordenada por lo que mas ha ganado HOY en euros, de mayor a menor: son los
  // euros los que mueven la cartera (un +7,7% en una posicion de 450 EUR son 32
  // EUR). Los empates —los fondos, a cero— conservan el orden por peso con el que
  // llegan las posiciones, porque el orden de `sort` es estable.
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "gain", desc: true });
  // `ticker` sigue en el tipo porque el orden alfabetico se usa como desempate
  // interno, pero ya no se puede activar desde la cabecera: esa la ocupa el
  // cambio de modo.
  const rootRef = useRef<HTMLDivElement>(null);
  const [seenFocus, setSeenFocus] = useState(focusTicker ?? null);
  const filtered = positions.filter(
    (p) =>
      p.ticker.toLowerCase().includes(q.toLowerCase()) ||
      (p.description ?? "").toLowerCase().includes(q.toLowerCase()),
  );

  const sorted = useMemo(() => {
    const dir = sort.desc ? -1 : 1;
    return [...filtered].sort((a, b) => {
      if (sort.key === "ticker") return a.ticker.localeCompare(b.ticker) * dir;
      // La columna de ganancia ordena por lo que ESTA ensenando: en modo
      // "ahora" por el cambio del dia, en "coste" por el P&L total. Ordenar
      // siempre por el mismo campo dejaria una flecha que no hace lo que dice.
      const clave = (r: Position) =>
        sort.key === "trend"
          ? (trendPct(r.spark) ?? 0)
          : sort.key === "gain"
            ? (modo === "ahora" ? (r.day_eur ?? 0) : (r.pnl_eur ?? 0))
            : ((r[sort.key as keyof Position] as number) ?? 0);
      return (clave(a) - clave(b)) * dir;
    });
  }, [filtered, sort, modo]);

  // A new focus request arrived and the current filter would hide it. Adjust
  // during render rather than in an effect — you asked to see that position, so
  // the filter hiding it goes. (React's documented "adjust state when a prop
  // changes" pattern.)
  if (focusTicker !== seenFocus) {
    setSeenFocus(focusTicker ?? null);
    if (focusTicker && !filtered.some((p) => p.ticker === focusTicker)) setQ("");
  }

  // Boolean, not the array: `filtered` is a fresh array every render and would
  // re-run this effect each time.
  const focusVisible = !!focusTicker && sorted.some((p) => p.ticker === focusTicker);

  // Arriving from the donut: scroll to the row and flash it. Without the flash
  // you land in the table with no idea which row you came for.
  useEffect(() => {
    if (!focusTicker || !focusVisible) return;
    const id = requestAnimationFrame(() => {
      // The mobile card and the desktop row both exist in the DOM; one of them
      // is display:none. offsetParent is null for that one.
      const all = rootRef.current?.querySelectorAll<HTMLElement>(
        `[data-ticker="${CSS.escape(focusTicker)}"]`,
      );
      const row = all && Array.from(all).find((el) => el.offsetParent !== null);
      if (row) {
        row.scrollIntoView({ behavior: "smooth", block: "center" });
        // `animation` is one property: adding flash-row replaced the entrance
        // animation, and enter-up leaves opacity at 0 as its base — so the row
        // you had just been sent to vanished. Drop the entrance first; it has
        // long since finished by the time anyone can click a slice.
        row.classList.remove("enter-up", "flash-row");
        void row.offsetWidth; // force reflow or the animation will not restart
        row.classList.add("flash-row");
        // El foco viaja contigo: deja de estar en la fila de Distribution (que
        // se quedaba con el anillo ambar) y con teclado aterrizas en la fila.
        // Sin desplazar: ya lo hace scrollIntoView, con suavidad.
        row.focus({ preventScroll: true });
      }
      onFocusHandled?.();
    });
    return () => cancelAnimationFrame(id);
  }, [focusTicker, focusVisible, onFocusHandled]);

  return (
    <div ref={rootRef} className="card">
      <div className="pos-head flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-5 pb-4 pt-5">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <h2 className="font-display text-xl font-600 text-text">Positions</h2>
            {/* La cuenta es una insignia, no un numero suelto: es lo primero que
                dice que tamaño tiene la cartera. Cambia con destello. */}
            <span key={positions.length} className="pos-badge flash-num tnum" aria-label={`${positions.length} positions`}>
              {positions.length}
            </span>
          </div>
          {/* Resumen vivo: cuantas suben y cuantas bajan en lo que ensena la
              tabla (hoy, o en total en el modo de coste). Verde y rojo, porque
              es rendimiento. Con un filtro puesto dice cuantas casan. */}
          <p className="mt-1.5 flex items-center gap-2 text-[12px] text-text-dim tnum">
            {q.trim() ? (
              <span>
                <span className="font-600 text-text-muted">{filtered.length}</span> of {positions.length} match
              </span>
            ) : resumen.up + resumen.down > 0 ? (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: "var(--pos)" }} />
                  <span className="font-600 text-text-muted">{resumen.up}</span> {modo === "ahora" ? "up" : "in profit"}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: "var(--neg)" }} />
                  <span className="font-600 text-text-muted">{resumen.down}</span> {modo === "ahora" ? "down" : "at a loss"}
                </span>
                <span>{modo === "ahora" ? "today" : "overall"}</span>
              </>
            ) : (
              <span>Click a row to open its page</span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
        {/* La accion de la cuenta (hoy: "Add transaction" en MyInvestor) va
            junto al buscador: es una accion SOBRE estas posiciones, no navegacion,
            y aqui se ve en la primera pantalla sin competir con el selector. */}
        {accion}
        <div className="pos-search" data-lleno={q ? "true" : "false"}>
          <svg
            className="pos-search-icon"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            aria-hidden
          >
            <circle cx="7" cy="7" r="4.5" />
            <path d="M10.5 10.5L14 14" />
          </svg>
          <input
            ref={buscador}
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              // Esc: primero vacia, y con el campo ya vacio suelta el foco.
              if (e.key !== "Escape") return;
              if (q) setQ("");
              else e.currentTarget.blur();
            }}
            placeholder="Filter positions…"
            aria-label="Filter positions"
            aria-keyshortcuts="/"
            spellCheck={false}
            className="tap-44"
          />
          {q ? (
            <button type="button" onClick={() => { setQ(""); buscador.current?.focus(); }} aria-label="Clear filter" className="pos-clear">
              <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                <path d="M4 4l8 8M12 4l-8 8" />
              </svg>
            </button>
          ) : (
            <kbd className="pos-kbd" aria-hidden>/</kbd>
          )}
        </div>
        </div>
      </div>
      {/* Mobile: stacked cards (no horizontal scroll) */}
      <div className="flex flex-col md:hidden">
        {sorted.map((p, i) => {
          const gananciaEur = modo === "ahora" ? (p.day_eur ?? null) : (p.pnl_eur ?? null);
          const gananciaPct = modo === "ahora" ? (p.day_pct ?? null) : (p.pnl_pct ?? null);
          const gananciaUp = (gananciaEur ?? 0) >= 0;
          return (
            <div
              key={p.ticker}
              data-ticker={p.ticker}
              tabIndex={-1}
              onClick={(e) => abrir(e, p.ticker)}
              className="enter-up flex cursor-pointer items-center gap-3 border-t border-border/70 px-5 py-3.5"
              style={{ animationDelay: enterDelay(i) }}
            >
              <Avatar ticker={p.ticker} logo={logos[p.ticker] ?? null} nombre={p.description} />
              {/* Mismo orden que en escritorio: el nombre arriba y la linea de
                  datos debajo. Es exactamente la fila de la app de DEGIRO. */}
              <div className="min-w-0 flex-1">
                {/* El nombre abre la ficha, como el resto de la tarjeta. */}
                <Link
                  href={hrefPosicion(p.ticker, accountId)}
                  className="block truncate font-600 text-text"
                >
                  {nombreCorto(p.description) || p.ticker}
                </Link>
                {/* En movil no hay cabecera que tocar, asi que el interruptor es
                    la propia linea de datos. Mismo gesto que en la app de DEGIRO
                    y sin anadir un control que ocupe ancho. */}
                <button
                  type="button"
                  onClick={() => setModo((m) => (m === "ahora" ? "coste" : "ahora"))}
                  aria-label={`Cambiar a ${modo === "ahora" ? "precio y coste medio" : "precio y número de títulos"}`}
                  className="block w-full truncate text-left text-[12px] text-text-dim tnum"
                >
                  <span className="font-600">{p.ticker}</span>
                  {" · "}
                  {precio(p.price, p.currency)}
                  {modo === "ahora"
                    ? ` × ${titulos(p.units)}`
                    : ` · BEP ${precio(p.avg_price, p.currency)}`}
                  <span className="ml-1 opacity-40" aria-hidden>⇄</span>
                </button>
              </div>
              <Sparkline data={p.spark} width={56} height={22} />
              <div className="w-[92px] shrink-0 text-right">
                <div className="tnum font-600 text-text">
                  <Ticking text={eur(p.mkt_eur)} />
                </div>
                <div
                  className="text-[12px] font-600 tnum"
                  style={{ color: gananciaUp ? "var(--pos)" : "var(--neg)" }}
                >
                  {gananciaEur == null ? (
                    <span className="text-text-dim">—</span>
                  ) : (
                    <>
                      {signedEur(gananciaEur)}
                      {gananciaPct != null && (
                        <span className="opacity-70"> {signedPct(gananciaPct)}</span>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })}
        {filtered.length === 0 && q === "" && (
          <div className="px-5 py-8 text-center text-[13px] text-text-dim">No positions yet.</div>
        )}
        {filtered.length === 0 && q !== "" && (
          <div className="border-t border-border/70 px-5 py-8 text-center text-[13px] text-text-dim">
            No position matches “{q}”.{" "}
            <button
              type="button"
              onClick={() => setQ("")}
              className="font-600 underline underline-offset-2 transition-colors hover:text-text"
            >
              Clear the filter
            </button>
          </div>
        )}
      </div>

      {/* Desktop: full table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[720px] border-collapse text-[14px]">
          <thead>
            {/* Sticky, with the rows passing blurred behind it. */}
            <tr className="text-left text-[11px] font-600 uppercase tracking-[0.12em] text-text-dim">
              {COLUMNS.map((col, i) => {
                const on = sort.key === col.key;
                return (
                  <th
                    key={col.key}
                    scope="col"
                    aria-sort={on ? (sort.desc ? "descending" : "ascending") : "none"}
                    className={`sticky top-0 z-1 whitespace-nowrap bg-surface/80 py-2.5 font-600 shadow-[inset_0_-1px_0_var(--border)] backdrop-blur-[4px] ${
                      i === 0 ? "px-5" : i === COLUMNS.length - 1 ? "px-5" : "px-3"
                    } ${col.align === "right" ? "text-right" : col.align === "center" ? "text-center" : "text-left"}`}
                  >
                    {col.key === "ticker" ? (
                      /* Esta cabecera CAMBIA EL MODO, no ordena. Es como lo
                         hace la app de DEGIRO: tocas "Precio, BEP" y pasa a
                         "Precio x N".
                         Y por eso no lleva la flecha de orden sino un `⇄`: una
                         flecha que no ordena es una promesa que la columna no
                         cumple. Ordenar por ticker era ademas el orden menos
                         util de los seis — para buscar algo esta el filtro. */
                      <button
                        type="button"
                        onClick={() => setModo((m) => (m === "ahora" ? "coste" : "ahora"))}
                        aria-label={`Cambiar a ${modo === "ahora" ? "precio y coste medio" : "precio y número de títulos"}`}
                        title={modo === "ahora" ? "Ver el precio medio de compra" : "Ver el número de títulos"}
                        className="pos-modo uppercase tracking-[0.12em]"
                      >
                        {col.label}
                        <svg
                          className="pos-modo-icono"
                          style={{ transform: modo === "coste" ? "rotate(180deg)" : "none" }}
                          viewBox="0 0 16 16"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden
                        >
                          <path d="M2.5 5.5h10M10 3l2.5 2.5L10 8M13.5 10.5h-10M6 8l-2.5 2.5L6 13" />
                        </svg>
                      </button>
                    ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setSort((cur) =>
                          cur.key === col.key ? { key: col.key, desc: !cur.desc } : { key: col.key, desc: true },
                        )
                      }
                      className="inline-flex items-center gap-1 uppercase tracking-[0.12em] transition-colors hover:text-text"
                      style={{ color: on ? "var(--text)" : undefined }}
                    >
                      {col.label}
                      {/* Always there, faint until it is the one sorting — so
                          the column reads as sortable before you try it. */}
                      <span
                        className="text-[9px] transition-[opacity,color]"
                        style={{ opacity: on ? 1 : 0.35, color: on ? "var(--alpha)" : undefined }}
                        aria-hidden
                      >
                        {on && !sort.desc ? "▲" : "▼"}
                      </span>
                    </button>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {sorted.map((p, i) => {
              const t = trendPct(p.spark);
              const up = (p.pnl_eur ?? 0) >= 0;
              /* La ganancia que toca segun el modo. En "ahora" puede no
                 haberla —hace falta una cotizacion con su cierre anterior— y
                 entonces se pinta una raya en vez de un cero: un cero diria
                 "no se ha movido", que no es lo mismo que "no lo sabemos". */
              const gananciaEur = modo === "ahora" ? (p.day_eur ?? null) : (p.pnl_eur ?? null);
              const gananciaPct = modo === "ahora" ? (p.day_pct ?? null) : (p.pnl_pct ?? null);
              const gananciaUp = (gananciaEur ?? 0) >= 0;
              return (
                <tr
                  key={p.ticker}
                  data-ticker={p.ticker}
                  tabIndex={-1}
                  onClick={(e) => abrir(e, p.ticker)}
                  className="row-hoverable enter-up cursor-pointer border-t border-border/70"
                  style={
                    {
                      animationDelay: enterDelay(i),
                      "--row-tone": up ? "var(--pos)" : "var(--neg)",
                    } as React.CSSProperties
                  }
                >
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2.5">
                      <Avatar ticker={p.ticker} logo={logos[p.ticker] ?? null} nombre={p.description} />
                      <div className="min-w-0">
                        {/* El nombre arriba: es lo que se reconoce de un
                            vistazo. El ticker baja a la linea de datos, donde
                            funciona como etiqueta de lo que viene detras. */}
                        <Link
                          href={hrefPosicion(p.ticker, accountId)}
                          className="block max-w-[220px] truncate font-600 text-text"
                        >
                          {nombreCorto(p.description) || p.ticker}
                        </Link>
                        <div className="truncate text-[12px] text-text-dim tnum">
                          <span className="font-600">{p.ticker}</span>
                          {" · "}
                          {precio(p.price, p.currency)}
                          {modo === "ahora"
                            ? ` × ${titulos(p.units)}`
                            : ` · BEP ${precio(p.avg_price, p.currency)}`}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-right tnum text-text-muted">
                    {p.weight_pct?.toFixed(1)}%
                  </td>
                  <td className="px-3 py-3 text-right tnum text-text">
                    <Ticking text={eur(p.mkt_eur)} />
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center justify-center gap-2">
                      <Sparkline data={p.spark} />
                      {t !== null && (
                        <span
                          className="w-14 text-right text-[12px] font-600 tnum"
                          style={{ color: t >= 0 ? "var(--pos)" : "var(--neg)" }}
                        >
                          {signedPct(t, 1)}
                        </span>
                      )}
                    </div>
                  </td>
                  {/* El euro y el porcentaje en una sola celda. Eran dos
                      columnas para dos formas del mismo numero, y se leen
                      juntos de todas formas. */}
                  <td
                    className="px-5 py-3 text-right"
                    style={{ color: gananciaUp ? "var(--pos)" : "var(--neg)" }}
                  >
                    {gananciaEur == null ? (
                      <span className="text-text-dim">—</span>
                    ) : (
                      <>
                        <div className="tnum font-600">
                          <Ticking text={signedEur(gananciaEur)} />
                        </div>
                        <div className="text-[12px] tnum opacity-80">
                          {gananciaPct == null ? "" : signedPct(gananciaPct)}
                        </div>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {filtered.length === 0 && q === "" && (
          <div className="px-5 py-8 text-center text-[13px] text-text-dim">No positions yet.</div>
        )}
        {filtered.length === 0 && q !== "" && (
          <div className="px-5 py-8 text-center text-[13px] text-text-dim">
            No position matches “{q}”.{" "}
            <button
              type="button"
              onClick={() => setQ("")}
              className="font-600 underline underline-offset-2 transition-colors hover:text-text"
            >
              Clear the filter
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
