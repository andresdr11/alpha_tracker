"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { type Position } from "@/lib/data";
import { eur, nombreCorto } from "@/lib/calc";
import Avatar from "@/components/Avatar";
import AgruparPor, { type Agrupacion } from "@/components/overview/AgruparPor";

type Mode = Agrupacion;

/** Filas que se ven de primeras; el resto, con scroll. */
const FILAS_VISIBLES = 7;

/** Fondo/ETF o accion. Sale de `kind`, que escribe el notebook; antes del primer
 *  sync con el cambio todo es 'equity' y cuenta como accion. */
const tipoDe = (p: Position) => (p.kind === "fund" ? "Funds" : "Stocks");

/** El grupo al que pertenece una posicion en la vista actual: su sector o su tipo. */
const sectorOf = (p: Position, mode: Mode) =>
  mode === "type" ? tipoDe(p) : p.sector || "Other";

/**
 * One ramp rather than a set of unrelated hues: violet through blue to teal,
 * spread across however many slices there are. Neighbouring slices stay
 * distinguishable while the whole reads as a single object, and it deliberately
 * misses the greens and reds of --pos and --neg, which mean performance and
 * must not turn up as decoration.
 */
function rampColor(i: number, n: number): string {
  const t = n <= 1 ? 0 : i / (n - 1);
  const hue = 272 - t * 112; // violet -> blue -> teal
  const sat = 58 + t * 10;
  const light = 66 - t * 4;
  return `hsl(${hue.toFixed(0)} ${sat.toFixed(0)}% ${light.toFixed(0)}%)`;
}

export default function Distribution({
  positions,
  logos,
  cashEur,
  onPickPosition,
  titulo,
}: {
  /** El titulo de la tarjeta (el selector Distribution/News); por defecto, "Distribution". */
  titulo?: React.ReactNode;
  positions: Position[];
  /** Logo por ticker, de `instrument_logos`, igual que en la tabla de posiciones. */
  logos: Record<string, string>;
  cashEur: number | null;
  /** Called with a ticker when a slice that maps to a real holding is picked. */
  onPickPosition?: (ticker: string) => void;
}) {
  const [mode, setMode] = useState<Mode>("position");
  // Pointer hover drives it on desktop; a tap locks it on touch, where there is
  // no hover. Tapping the same slice again releases — same as every other
  // filter in the app.
  const [hover, setHover] = useState<number | null>(null);
  const [locked, setLocked] = useState<number | null>(null);
  // Non-null = we are inside a sector, showing what it holds.
  const [drill, setDrill] = useState<string | null>(null);
  const active = locked ?? hover;
  // Si quedan filas por debajo de la ultima visible, la lista se difumina abajo: asi
  // se ve que hay mas sin necesitar una barra de scroll.
  const lista = useRef<HTMLDivElement>(null);
  const [hayMas, setHayMas] = useState(false);
  const medirScroll = () => {
    const el = lista.current;
    if (el) setHayMas(el.scrollHeight - el.scrollTop - el.clientHeight > 2);
  };


  const slices = useMemo(() => {
    // label identifies the slice (ticker); name is what the legend shows.
    // Orion listed company names, not symbols — "Amazon.com", not AMZN.
    const items: { label: string; name: string; value: number }[] = [];
    if (drill !== null) {
      for (const p of positions) {
        if (sectorOf(p, mode) === drill)
          items.push({ label: p.ticker, name: p.description || p.ticker, value: p.mkt_eur ?? 0 });
      }
      if (drill === "Cash" && cashEur && cashEur > 0)
        items.push({ label: "Cash", name: "Cash", value: cashEur });
    } else if (mode === "position") {
      for (const p of positions)
        items.push({ label: p.ticker, name: p.description || p.ticker, value: p.mkt_eur ?? 0 });
      if (cashEur && cashEur > 0) items.push({ label: "Cash", name: "Cash", value: cashEur });
    } else {
      const bySector = new Map<string, number>();
      for (const p of positions) {
        const s = sectorOf(p, mode);
        bySector.set(s, (bySector.get(s) ?? 0) + (p.mkt_eur ?? 0));
      }
      if (cashEur && cashEur > 0) bySector.set("Cash", cashEur);
      for (const [label, value] of bySector) items.push({ label, name: label, value });
    }
    items.sort((a, b) => b.value - a.value);
    const total = items.reduce((a, b) => a + b.value, 0) || 1;
    let acc = 0;
    return items.map((it, i) => {
      const frac = it.value / total;
      const start = acc;
      acc += frac;
      return { ...it, frac, start, end: acc, color: rampColor(i, items.length) };
    });
  }, [positions, cashEur, mode, drill]);

  const total = slices.reduce((a, b) => a + b.value, 0);

  const vista = slices;

  useEffect(() => {
    const el = lista.current;
    if (!el) return;
    medirScroll();
    const ro = new ResizeObserver(medirScroll);
    ro.observe(el);
    return () => ro.disconnect();
  }, [slices.length, mode, drill]);


  // Portfolio-wide total, so a slice inside a sector can also report what it
  // weighs overall. 40% of a sector that is 5% of the book is not 40%.
  const bookTotal = useMemo(() => {
    const pos = positions.reduce((a, p) => a + (p.mkt_eur ?? 0), 0);
    return pos + (cashEur && cashEur > 0 ? cashEur : 0);
  }, [positions, cashEur]);

  function clearSelection() {
    setLocked(null);
    setHover(null);
  }

  function enterSector(name: string) {
    setDrill(name);
    clearSelection();
  }

  function exitDrill() {
    setDrill(null);
    clearSelection();
  }

  function pick(i: number) {
    // At the top level of sector mode a click means "show me what is in here".
    if (mode !== "position" && drill === null) {
      enterSector(vista[i].label);
      return;
    }
    const label = vista[i].label;
    // Anywhere a slice is an actual holding, take them to its row. Cash has no
    // row to go to.
    if (label !== "Cash" && positions.some((p) => p.ticker === label)) {
      // Llevar a la fila Y soltar: antes ademas la dejaba fijada (el resto al
      // 30%) hasta volver a pulsarla, y se quedaba asi aunque ya estuvieras en la
      // tabla. El foco lo recoge la fila de destino (PositionsTable), asi que
      // aqui tampoco queda el anillo de foco.
      clearSelection();
      onPickPosition?.(label);
      return;
    }
    // Lo que no lleva a ningun sitio (el efectivo) si se fija: en movil no hay
    // hover y es la unica forma de resaltarlo.
    setLocked((cur) => (cur === i ? null : i));
  }

  function changeMode(m: Mode) {
    // indexes refer to the old slice list — drop the selection with it
    setDrill(null);
    clearSelection();
    setMode(m);
  }

  // Escape leaves the sector. One line, and it is the difference between
  // feeling trapped and not.
  useEffect(() => {
    if (drill === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setDrill(null);
      setLocked(null);
      setHover(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drill]);

  const mayor = vista[0]?.value || 1;

  return (
    <div className="flex h-full min-h-0 flex-col card">
      {/* 74px fijos en las DOS tarjetas (Distribution y News): asi el interruptor de
          aqui queda a la misma altura que el Value/P&L del grafico de al lado (centro
          a 37,75px del borde, medido) y las pestañas no saltan al cambiar de panel. */}
      <div className="flex h-[74px] items-center justify-between border-b border-border px-5">
        {drill === null ? (
          (titulo ?? <h2 className="font-display text-lg font-600 text-text">Distribution</h2>)
        ) : (
          <div className="flex min-w-0 items-center gap-1.5">
            <button
              type="button"
              onClick={exitDrill}
              className="rounded-md px-1.5 py-0.5 font-display text-[13px] font-600 text-text-dim transition-colors hover:text-text"
            >
              {mode === "type" ? "← Types" : "← Sectors"}
            </button>
            <span className="text-text-dim">/</span>
            <h2 className="truncate font-display text-lg font-600 text-text">{drill}</h2>
          </div>
        )}
        <AgruparPor value={mode} onChange={changeMode} />
      </div>

      <div className="flex min-h-0 flex-1 flex-col px-5 pb-3 pt-3">
        {/* El total y, debajo, toda la cartera de una pieza: cada tramo es una
            posicion, a su escala. Al señalar una fila se ilumina el suyo y el
            resto se atenua, como en el almacenamiento de iOS. */}
        {drill !== null && (
          <div className="mb-2.5 text-[12px] text-text-dim tnum">
            {((total / (bookTotal || 1)) * 100).toFixed(1)}% of portfolio · {eur(total, { decimals: 0 })}
          </div>
        )}
        <div className="flex h-3 shrink-0 gap-0.5" aria-hidden>
          {vista.map((sl, i) => (
            <span
              key={`${mode}-${drill ?? ""}-${sl.label}`}
              className="stack-seg block h-full min-w-[3px] first:rounded-l-full last:rounded-r-full [&:not(:first-child):not(:last-child)]:rounded-[3px] first:rounded-r-[3px] last:rounded-l-[3px]"
              style={{
                flex: sl.value,
                background: sl.color,
                opacity: active === null || active === i ? 1 : 0.28,
                animationDelay: `${Math.min(i, 12) * 35}ms`,
              }}
            />
          ))}
        </div>

        {/* Una fila por posicion, de mayor a menor. SIEMPRE con scroll por dentro y
            con siete filas a la vista de primeras, tenga la cartera tres posiciones
            o veinte: el alto de cada fila es la septima parte de la lista menos 16px
            (entre 38 y 84px): esos 16px dejan asomar, difuminada, la octava fila, que
            avisa de que hay mas sin tapar ninguna de las siete y el contenedor mide lo que le deje la fila del grafico de al
            lado. El envoltorio es el contenedor de tamaño: las unidades `cqh` miden
            contra el, no contra el elemento que desplaza. */}
        <div className="mt-3 min-h-0 flex-1 [container-type:size]">
        <div
          ref={lista}
          onScroll={medirScroll}
          className="scroll-sutil -mx-2 h-full overflow-y-auto overflow-x-hidden pr-0.5"
          style={
            hayMas
              ? { maskImage: "linear-gradient(to bottom, #000 calc(100% - 16px), transparent)" }
              : undefined
          }
        >
          {vista.map((sl, i) => {
            const esPosicion = sl.label !== "Cash" && positions.some((p) => p.ticker === sl.label);
            return (
              <button
                key={`${mode}-${drill ?? ""}-${sl.label}`}
                type="button"
                aria-pressed={locked === i}
                onPointerEnter={() => setHover(i)}
                onPointerLeave={() => setHover(null)}
                onClick={() => pick(i)}
                style={{ height: `clamp(36px, calc((100cqh - 16px) / ${FILAS_VISIBLES}), 84px)` }}
                className={`donut-row grid w-full shrink-0 grid-cols-[28px_minmax(0,1fr)_58px] items-center gap-x-3 rounded-xl px-2 text-left${
                  active !== null && active !== i ? " donut-row--dim" : ""
                }${active === i ? " donut-row--on" : ""}`}
              >
                {esPosicion ? (
                  <Avatar
                    ticker={sl.label}
                    logo={logos[sl.label] ?? null}
                    nombre={sl.name}
                    size={28}
                  />
                ) : (
                  <span
                    className="grid h-[28px] w-[28px] place-items-center rounded-[var(--radius-sm)] font-display text-[11px] font-700 text-white"
                    style={{ background: `linear-gradient(145deg, ${sl.color}, color-mix(in srgb, ${sl.color} 62%, transparent))` }}
                  >
                    {sl.label === "Cash" ? "€" : sl.label.slice(0, 2).toUpperCase()}
                  </span>
                )}
                <span className="min-w-0">
                  <span className="mb-1.5 flex min-w-0 items-center gap-2">
                    <span className="truncate text-[13px] font-500 text-text" title={sl.name}>
                      {nombreCorto(sl.name)}
                    </span>
                  </span>
                  {/* A escala contra la mayor, no contra el 100%: con diez
                      posiciones, contra el 100% todas serian una raya. */}
                  <span className="block h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                    <span
                      className="bar-fill block h-full rounded-full"
                      style={
                        {
                          "--to": `${Math.max(3, (sl.value / mayor) * 100)}%`,
                          animationDelay: `${120 + Math.min(i, 12) * 45}ms`,
                          background: sl.color,
                        } as React.CSSProperties
                      }
                    />
                  </span>
                </span>
                <span className="text-right">
                  <span className="block font-display text-[15px] font-600 leading-none tnum text-text">
                    {(sl.frac * 100).toFixed(1)}%
                  </span>
                  <span className="mt-1 block text-[10.5px] leading-none text-text-dim tnum">
                    {mode !== "position" && drill === null ? (
                      <>
                        {eur(sl.value, { decimals: 0 })} <span aria-hidden>&rsaquo;</span>
                      </>
                    ) : (
                      eur(sl.value, { decimals: 0 })
                    )}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        </div>
      </div>
    </div>
  );
}
