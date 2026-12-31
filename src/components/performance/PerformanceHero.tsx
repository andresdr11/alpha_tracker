"use client";

import { useMemo, useState } from "react";
import {
  type Point,
  type RangeKey,
  sliceRange,
  volatilityPct,
  sharpe,
  maxDrawdownPct,
  cagrPct,
  signedPct,
  signedPp,
  fmtDate,
} from "@/lib/calc";
import { type IndiceId, compararConIndice } from "@/lib/indices";
import ScrubChart from "@/components/ScrubChart";
import RangeTabs from "@/components/RangeTabs";
import BenchmarkPicker, { type BenchmarkId, benchmarkName } from "@/components/performance/BenchmarkPicker";
import RendimientoMovil from "@/components/movil/RendimientoMovil";

/**
 * Orion: `.perf-kpi-tile { flex: 1 1 0; padding: 16px 20px 16px 18px }`,
 * centrada, con 3px de acento a la izquierda, y la cifra a 30px sobre una
 * etiqueta en versales (portfolio.html:1656). Las cuatro se reparten el alto
 * de la columna a partes iguales, que es lo que hace que el bloque cuadre con
 * el gráfico de al lado sin tener que medir nada.
 */
function StatTile({
  label,
  value,
  sub,
  tone,
  index = 0,
}: {
  label: string;
  value: string;
  sub: string;
  tone?: "pos" | "neg";
  /** Escalona la cascada: 280ms de arranque y 145ms entre tiles, los de Orion. */
  index?: number;
}) {
  const color = tone === "pos" ? "var(--pos)" : tone === "neg" ? "var(--neg)" : "var(--text)";
  return (
    <div
      className="tile-enter flex flex-1 flex-col items-center justify-center rounded-[var(--radius-sm)] border border-border bg-surface/60 pb-4 pl-[18px] pr-5 pt-4 text-center"
      style={{
        borderLeft: `3px solid ${tone ? color : "var(--border-strong)"}`,
        animationDelay: `${280 + index * 145}ms`,
      }}
    >
      <div className="text-[11px] font-600 uppercase tracking-[0.1em] text-text">{label}</div>
      <div
        className="mt-[7px] font-display text-[30px] font-600 leading-none tnum"
        style={{ color }}
      >
        {value}
      </div>
      <div className="mt-[5px] text-[11px] leading-[1.4] text-text-dim">{sub}</div>
    </div>
  );
}

export default function PerformanceHero({
  twr,
  portfolio,
  indices,
  liveDay,
  benchInicial = "sp500",
  variante = "escritorio",
  cartera = null,
}: {
  /** El nombre de la cartera si no son todas (vista movil). */
  cartera?: string | null;
  /**
   * "movil" pinta la tarjeta de la vista movil con la MISMA tabla cartera contra
   * indice (`compararConIndice`), calculada aqui una sola vez.
   */
  variante?: "escritorio" | "movil";
  twr: Point[];
  portfolio: Point[];
  /**
   * Cada indice ya puesto al dia (`indiceAlDia`, en Dashboard) y el dia hasta el
   * que se conoce. Viene hecho: aqui solo se compara.
   */
  indices: Record<IndiceId, { serie: Point[]; hasta: string | null }>;
  /**
   * Dia (AAAA-MM-DD) del punto de AHORA que `seriesVivas` pone al final de `twr`
   * y `portfolio`, o null. Volatilidad, Sharpe y drawdown son estadisticas de
   * dias COMPLETOS: medio dia con mercado abierto las deformaria, asi que se
   * calculan sin el. (La comparacion con el indice SI llega a hoy: el indice
   * tambien se pone al dia, ver `lib/indices.ts`.)
   */
  liveDay: string | null;
  /** El indice con el que abrir (la accion "vs Index" de Home en movil). */
  benchInicial?: BenchmarkId;
}) {
  const [range, setRange] = useState<RangeKey>("YTD");
  const [hover, setHover] = useState<number | null>(null);
  // The index drawn alongside. S&P by default, because the alpha chip has
  // always been measured against it.
  const [bench, setBench] = useState<BenchmarkId | null>(benchInicial);
  const benchCalculo = bench;

  const sliced = useMemo(() => sliceRange(twr, range), [twr, range]);

  /**
   * UNA tabla para la linea de la cartera, la del indice, el tooltip y el chip
   * (`compararConIndice`): las dos series rebasadas el mismo dia, fila a fila.
   * El chip es la ultima fila con indice; el tooltip, la fila bajo el raton. No
   * hay una segunda cuenta que pueda decir otra cosa. Sin indice elegido, la
   * tabla se hace igual (solo con la cartera) para que la linea salga del mismo
   * sitio en los dos casos.
   */
  const indice = benchCalculo ? indices[benchCalculo] : null;
  const comparacion = useMemo(
    () => compararConIndice(sliced, indice?.serie ?? [], indice?.hasta ?? null),
    [sliced, indice],
  );
  const rebased = useMemo(
    () => comparacion.filas.map((f) => ({ date: f.date, value: f.cartera })),
    [comparacion],
  );
  const chip = bench ? comparacion.ultima : null;

  // Los dias de la cartera sin dato del indice (aun no llegado, o antes de su
  // primer cierre) quedan en null: no se dibujan a cero ni se inventan.
  const overlay = useMemo(
    () =>
      bench && comparacion.ultima
        ? { values: comparacion.filas.map((f) => f.indice), label: benchmarkName(bench) }
        : null,
    [bench, comparacion],
  );

  const activeIdx = hover ?? rebased.length - 1;
  const activePoint = rebased[activeIdx];
  const shownPct = activePoint?.value ?? 0;
  const up = shownPct >= 0;
  const color = up ? "var(--pos)" : "var(--neg)";

  const cagr = cagrPct(twr);
  // Estadisticas de dias completos: sin el punto de ahora.
  const twrCerrado = useMemo(
    () => (liveDay ? twr.filter((p) => p.date.slice(0, 10) < liveDay) : twr),
    [twr, liveDay],
  );
  const portfolioCerrado = useMemo(
    () => (liveDay ? portfolio.filter((p) => p.date.slice(0, 10) < liveDay) : portfolio),
    [portfolio, liveDay],
  );
  const shp = sharpe(twrCerrado, range);
  const dd = maxDrawdownPct(portfolioCerrado, range);
  const vol = volatilityPct(twrCerrado, range);

  const fichas = (
    <>
      <StatTile
        label="CAGR"
        index={0}
        value={cagr !== null ? signedPct(cagr) : "—"}
        sub="Annualized · all time"
        tone={cagr !== null && cagr >= 0 ? "pos" : "neg"}
      />
      <StatTile
        label="Sharpe Ratio"
        index={1}
        value={shp !== null ? shp.toFixed(2) : "—"}
        sub="Annualized · rf 3.5%"
      />
      <StatTile
        label="Max Drawdown"
        index={2}
        value={dd !== null ? signedPct(dd) : "—"}
        sub="Peak-to-trough"
        tone="neg"
      />
      <StatTile
        label="Ann. Volatility"
        index={3}
        value={vol !== null ? `${vol.toFixed(1)}%` : "—"}
        sub="Annualized std dev"
      />
    </>
  );

  if (variante === "movil") {
    return (
      <>
      <RendimientoMovil
          range={range}
          setRange={setRange}
          puntos={rebased}
          comparacion={comparacion}
          indice={bench ? { id: bench, nombre: benchmarkName(bench) } : null}
          cartera={cartera}
          elegir={setBench}
          hover={hover}
          setHover={setHover}
        />
      </>
    );
  }

  return (
    /* Orion: .perf-hero-wrap { grid-template-columns: 1fr 216px; gap: 12px }.
       Columna derecha en pixeles por lo mismo que en Overview — con `fr` la
       empuja el contenido — y min-h-0 porque un item de grid se niega a
       encoger por debajo del suyo. */
    <div className="grid items-stretch gap-3 lg:grid-cols-[minmax(0,1fr)_216px]">
      {/* TWR chart */}
      {/* .perf-chart-panel { padding: 22px 24px 16px } */}
      <div className="flex min-h-0 flex-col card px-6 pb-4 pt-[22px]">
        <div className="mb-3 flex items-center gap-2">
          <span className="h-3 w-0.5 rounded-full" style={{ background: "var(--pos)" }} />
          <h2 className="font-display text-lg font-600 text-text">Performance</h2>
          <span className="text-[11px] text-text-dim">Time-weighted return</span>
        </div>

        {/* Same construction, same fix as the overview chart. */}
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-nowrap sm:items-end sm:justify-between">
          <div className="min-w-0">
            {/* keyed on range so it flashes when you switch period, but not
                on every scrub tick — the value changes, the key doesn't */}
            <div
              key={range}
              /* Same reservation as the overview chart. Percentages vary less
                 in width than balances, but "+9.50%" and "+21.40%" are still
                 different sizes and the header wraps the same way. */
              className="flash-num inline-block min-w-[9rem] font-display text-[clamp(1.9rem,4vw,2.6rem)] font-600 leading-none tnum"
              style={{ color }}
            >
              {signedPct(shownPct)}
            </div>
            {/* Same: keep these from shrinking and breaking onto a second line. */}
            <div className="mt-2 flex items-center gap-2 whitespace-nowrap text-[14px] tnum [&>*]:shrink-0">
              {bench && chip && chip.diferencia !== null && (
                <span
                  /* Reserved for the same reason as the overview badge, and it
                     now names whichever index is drawn rather than assuming
                     the S&P. */
                  className="inline-flex min-w-[10.5rem] items-center justify-center gap-1 rounded-md px-2 py-0.5 text-[13px] font-600"
                  style={{ background: "var(--alpha-dim)", color: "var(--alpha)" }}
                >
                  {signedPp(chip.diferencia)}
                  <span className="truncate font-500 opacity-70">
                    vs {benchmarkName(bench)}
                    {/* Solo si el indice no llega al ultimo punto dibujado: el
                        chip es entonces la fila de ese dia, la misma que da el
                        tooltip al pasar por ella. */}
                    {!comparacion.completa
                      ? ` · to ${fmtDate(chip.date).replace(/ \d{4}$/, "")}`
                      : ""}
                  </span>
                </span>
              )}
              {/* Same fixed slot as the overview chart: this text swaps
                  between "YTD" and a date, and without reserved space it can
                  push the range tabs onto a second line mid-scrub. */}
              <span className="inline-block min-w-[6.5rem] text-text-dim">
                {hover !== null && activePoint
                  ? fmtDate(activePoint.date)
                  : range === "ALL"
                    ? "Max"
                    : range}
              </span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <BenchmarkPicker value={bench} onChange={setBench} />
            <RangeTabs
              range={range}
              onChange={(r) => setRange(r)}
              /* 1D y 1W viven solo en Overview, y no por capricho: aqui
                 saldrian de la serie diaria y alli de la intradia, con lo que
                 la misma etiqueta daria dos numeros distintos. Un rango
                 aparece solo donde se puede calcular igual que en el resto.
                 Ver docs/design-system.md. */
              exclude={["1D", "1W"]}
            />
          </div>
        </div>

        {/* .perf-canvas-wrap { height: 280px } — fija, no un clamp. */}
        <div className="mt-4">
          <ScrubChart
            heightClass="h-[280px]"
            points={rebased}
            color={color}
            baseline={0}
            /* La discontinua ya no sale de baseline: hay que pedirla. */
            startLine={0}
            hover={hover}
            onHover={setHover}
            revealKey={range}
            overlay={overlay}
            /* Con un indice cargado, las dos lineas y la diferencia entre
               ellas — que es la pregunta de esta pestana. */
            tooltip={(i) => {
              const f = comparacion.filas[i];
              const rows: { label: string; value: string; color?: string }[] = [
                { label: "Portfolio", value: signedPct(f.cartera), color },
              ];
              if (overlay && f.indice != null && f.diferencia != null) {
                rows.push({
                  label: overlay.label,
                  value: signedPct(f.indice),
                  color: "var(--alpha)",
                });
                rows.push({ label: "Difference", value: signedPp(f.diferencia) });
              }
              return rows;
            }}
          />
        </div>
      </div>

      {/* .perf-kpi-sidebar { display: flex; flex-direction: column; gap: 6px } */}
      <div className="grid min-h-0 grid-cols-2 gap-1.5 lg:flex lg:flex-col">
        {fichas}
      </div>
    </div>
  );
}
