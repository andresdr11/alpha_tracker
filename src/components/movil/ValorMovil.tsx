"use client";

import BotonOjo from "@/components/BotonOjo";
import { useEffect, useMemo, useRef, useState } from "react";
import { type Point, type RangeKey, INTRADAY_RANGES, eur, signedEur, signedPct } from "@/lib/calc";
import { etiquetaCursor, gruposPorDia, PERIODO } from "@/lib/cursor";
import { vibrar } from "@/lib/haptico";
import { SESION } from "@/lib/intraday";
import { useMontado } from "@/lib/useMontado";
import CifraAnimada from "@/components/CifraAnimada";
import { Centimos } from "@/components/movil/Cifra";
import { BotonFase } from "@/components/movil/MercadosMovil";
import { type FaseCielo, horaDeInstante } from "@/lib/cielo";
import { fijarHora } from "@/lib/paisaje";
import RangeTabs from "@/components/RangeTabs";
import ScrubChart from "@/components/ScrubChart";

/**
 * La tarjeta del valor en Home (vista movil, estilo Aurora). SOLO PINTA: todas
 * las cifras llegan calculadas por `ValuePnlChart`, las mismas que en escritorio.
 *
 * Que dice cada modo (las cifras salen del motor, `notebook/motor.py`; aqui no se
 * recalcula ninguna):
 *
 *   Value  el valor de la cartera (posiciones + efectivo) y su evolucion.
 *   P&L    el beneficio total, igual que el KPI "Total Profit" y en todos los
 *          rangos: `ganancia_total()` = no realizado + realizado + dividendos -
 *          comisiones. Es lo mismo que valor - capital aportado, donde el capital
 *          aportado (`capital_aportado()`) son los ingresos menos las retiradas
 *          de dinero a la cuenta, nunca las compras ni las ventas. Los dividendos
 *          cobrados son beneficio, no aportacion.
 *
 * Debajo de la cifra, en los dos modos, lo ganado en el rango elegido (euros) y la
 * rentabilidad ponderada en el tiempo del rango (el mismo % que Performance). La
 * linea va verde si el rango va en ganancia y roja si va en perdida.
 *
 * Al recorrer la curva la cifra grande y el cambio pasan a ser los del punto y encima de la
 * linea vertical sale su hora o su fecha (`etiquetaCursor`). En 1D, ademas, el cielo se pone
 * a esa hora: amanece en el pre-market y anochece en el after-hours (decision 0013). La
 * linea conserva el color del rango entero aunque el punto tocado vaya al reves.
 */

export type HeroeHome = {
  nombre: string;
  /** Que cartera de cuantas, en el orden de la hoja. */
  indice: number;
  total: number;
  onIr: (indice: number) => void;
  /** Se empieza a deslizar: buen momento para ir trayendo las de al lado. */
  onAsomar: () => void;
  fase: FaseCielo | null;
  onMercados: () => void;
};

export default function ValorMovil({
  mode,
  range,
  setRange,
  hasIntraday,
  points,
  hover,
  setHover,
  value,
  gainEur,
  retPct,
  invested,
  startValue,
  revealKey,
  accountId,
  ready,
  faseExtendida,
  sesiones,
  esperando = false,
  privado = false,
  onPrivado,
  onHoy,
  heroe,
}: {
  mode: "value" | "pnl";
  range: RangeKey;
  setRange: (r: RangeKey) => void;
  hasIntraday: boolean;
  points: Point[];
  hover: number | null;
  setHover: (i: number | null) => void;
  value: number;
  gainEur: number;
  retPct: number | null;
  /** Lo invertido, punto a punto (solo en Value y fuera de 1D). */
  invested: number[] | null;
  /** La referencia plana: cierre anterior, valor de apertura o P&L de apertura. */
  startValue: number;
  revealKey: string;
  accountId: string;
  ready: boolean;
  /** Pre-market o after-hours en curso: la cifra de ahora es la de esas horas. */
  faseExtendida: "pre" | "post" | null;
  /** La sesion de cada punto de la curva de 1D (pre, regular, after-hours), o null. */
  sesiones: number[] | null;
  /** La curva definitiva de hoy aun no ha llegado: no se dibuja una provisional. */
  esperando?: boolean;
  privado?: boolean;
  onPrivado?: () => void;
  /** Por que ha cambiado hoy. Solo en 1D y con precios de los que sacarlo. */
  onHoy?: () => void;
  /** Lo que lleva Home alrededor de la cifra: carteras, fase de la bolsa y sus gestos. */
  heroe: HeroeHome;
}) {
  const punto = hover !== null ? points[hover] : null;
  const sube = gainEur >= 0;
  // La linea es del rango, no del punto que se toca: mientras se recorre no cambia.
  const [subiaAntes, setSubiaAntes] = useState(sube);
  if (hover === null && subiaAntes !== sube) setSubiaAntes(sube);
  const lineaSube = hover !== null ? subiaAntes : sube;
  // Los dias solo se conocen en la zona de quien mira: tras montar, para que el
  // servidor y el primer pintado del navegador dibujen lo mismo.
  const montado = useMontado();
  const grupos = useMemo(() => {
    if (range === "1D") return sesiones && sesiones.length === points.length ? sesiones : null;
    return montado && range === "1W" ? gruposPorDia(points.map((p) => p.date)) : null;
  }, [montado, range, points, sesiones]);
  const sesionTocada = range === "1D" && hover !== null && grupos ? grupos[hover] : null;
  // Que se lee tras el cambio: la sesion tocada, la de ahora si es extendida, o el periodo.
  const fase =
    sesionTocada === SESION.pre || (hover === null && range === "1D" && faseExtendida === "pre")
      ? "pre"
      : sesionTocada === SESION.post || sesionTocada === SESION.postAnterior || (hover === null && range === "1D" && faseExtendida === "post")
        ? "post"
        : null;
  // Si se va con el dedo puesto (otra seccion, otra cartera), el cielo vuelve a su hora.
  useEffect(() => () => fijarHora(null), []);
  const mover = (i: number | null) => {
    if (i !== null && (hover === null || (grupos && grupos[i] !== grupos[hover]))) vibrar();
    fijarHora(i !== null && range === "1D" ? horaDeInstante(points[i].date) : null);
    setHover(i);
  };
  const tono = (n: number) => (!ready ? "var(--text-muted)" : n >= 0 ? "var(--pos)" : "var(--neg)");
  const cifra = (n: number) => (mode === "value" ? eur(n) : signedEur(n));
  // La cifra grande es neutra en los dos modos: sin "+" y sin color. Solo lleva
  // signo si es negativa. El verde y el rojo se quedan en el cambio de debajo.
  const cifraGrande = (n: number) => (n <= -0.005 ? `−${eur(Math.abs(n))}` : eur(Math.abs(n)));
  const periodo = PERIODO[range];

  const cambio = (
    <>
        <span style={{ color: tono(gainEur) }}>
          {ready && (sube ? "▲ " : "▼ ")}
          <CifraAnimada key={`m-gain-${accountId}-${range}`} text={signedEur(gainEur)} delayMs={80} ready={ready} />
        </span>
        {retPct !== null && (
          <span style={{ color: tono(retPct) }}>
            (<CifraAnimada key={`m-pct-${accountId}-${range}`} text={signedPct(retPct)} delayMs={160} ready={ready} />)
          </span>
        )}
        {fase ? (
          <span className="m-sesion" data-fase={fase}>
            {fase === "pre" ? "Pre-market" : "After-hours"}
          </span>
        ) : (
          !punto && <span className="min-w-0 truncate font-500 text-text">{periodo}</span>
        )}
    </>
  );

  // Deslizar la cifra pasa a la cartera de al lado.
  const cifraRef = useRef<HTMLDivElement>(null);
  const gesto = useRef<{ x: number; y: number; va: boolean } | null>(null);
  const { indice, total } = heroe;
  const mueve = (e: React.PointerEvent) => {
    const g = gesto.current;
    if (!g || total < 2) return;
    const dx = e.clientX - g.x;
    if (!g.va) {
      if (Math.abs(dx) < 10) return;
      if (Math.abs(e.clientY - g.y) > Math.abs(dx)) {
        gesto.current = null;
        return;
      }
      g.va = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      heroe.onAsomar();
    }
    // Sin nadie a ese lado, la goma tira.
    const tope = (dx > 0 && indice === 0) || (dx < 0 && indice === total - 1);
    if (cifraRef.current) {
      cifraRef.current.style.transition = "none";
      cifraRef.current.style.transform = `translateX(${tope ? dx * 0.2 : dx * 0.7}px)`;
      cifraRef.current.style.opacity = String(Math.max(0.25, 1 - Math.abs(dx) / (tope ? 900 : 320)));
    }
  };
  const suelta = (e: React.PointerEvent) => {
    const g = gesto.current;
    gesto.current = null;
    if (!g?.va || !cifraRef.current) return;
    cifraRef.current.style.transition = "";
    cifraRef.current.style.transform = "";
    cifraRef.current.style.opacity = "";
    const dx = e.clientX - g.x;
    const a = indice + (dx < 0 ? 1 : -1);
    if (e.type === "pointerup" && Math.abs(dx) > 56 && a >= 0 && a < total) {
      vibrar();
      heroe.onIr(a);
    }
  };

  return (
    <section aria-label={mode === "value" ? "Portfolio value" : "Profit and loss"} className="m-heroe m-valor">
      <p className="m-heroe-nombre">{heroe.nombre}</p>
      <div className="m-heroe-linea">
        <BotonFase fase={heroe.fase} onClick={heroe.onMercados} />
        <div
          ref={cifraRef}
          className="m-heroe-cifra"
          onPointerDown={(e) => (gesto.current = { x: e.clientX, y: e.clientY, va: false })}
          onPointerMove={mueve}
          onPointerUp={suelta}
          onPointerCancel={suelta}
        >
          <CifraAnimada key={`m-valor-${accountId}-${mode}`} text={cifraGrande(value)} ready={ready} pintar={(t) => <Centimos texto={t} />} />
        </div>
        {onPrivado && <BotonOjo privado={privado} onClick={onPrivado} />}
      </div>

      {onHoy ? (
        // Al recorrer la curva la flecha se apaga pero ocupa: nada se mueve bajo el dedo.
        <button type="button" onClick={onHoy} aria-haspopup="dialog" className="m-cambio m-cambio-boton">
          {cambio}
          <span className="sr-only">See what moved it</span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ opacity: punto ? 0 : 1 }}>
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
      ) : (
        <div className="m-cambio">{cambio}</div>
      )}
      {total > 1 && (
        <div className="m-puntos" aria-hidden>
          {Array.from({ length: total }, (_, k) => (
            <i key={k} data-si={k === indice || undefined} />
          ))}
        </div>
      )}

      <div className="m-grafico">
        {esperando ? (
          <div className="h-full" aria-hidden />
        ) : points.length > 1 ? (
          <ScrubChart
            limpio
            robinhood
            heightClass="h-full"
            points={points}
            color={!ready ? "var(--text)" : lineaSube ? "var(--pos)" : "var(--neg)"}
            baseline={startValue}
            // La punteada es el cierre anterior y solo existe en 1D.
            startLine={range === "1D" ? startValue : null}
            grupos={grupos}
            etiqueta={(i) => etiquetaCursor(points[i].date, range)}
            hover={hover}
            onHover={mover}
            revealKey={revealKey}
            // Lo que anuncia el lector de pantalla; en pantalla lo dice la cabecera.
            tooltip={(i) => {
              const filas = [{ label: mode === "value" ? "Portfolio" : "Profit", value: cifra(points[i].value) }];
              const x = invested?.[i];
              if (x != null) filas.push({ label: "Invested", value: eur(x) });
              return filas;
            }}
          />
        ) : (
          <p className="grid h-full place-items-center text-[14px] text-text-dim">No history yet</p>
        )}
      </div>

      <div className="m-rangos">
        <RangeTabs range={range} onChange={setRange} exclude={hasIntraday ? undefined : INTRADAY_RANGES} />
      </div>
    </section>
  );
}
