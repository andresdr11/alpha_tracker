"use client";

import BotonOjo from "@/components/BotonOjo";
import { useMemo, useState } from "react";
import {
  type Point,
  type RangeKey,
  INTRADAY_RANGES,
  sliceRange,
  rangeStartISO,
  pnlDeApertura,
  valueAtOrBefore,
  eur,
  signedEur,
  signedPct,
} from "@/lib/calc";
import { joinCurve, withLiveInstant } from "@/lib/intraday";
import { ejeHoras } from "@/lib/eje";
import { useMontado } from "@/lib/useMontado";
import CifraAnimada from "@/components/CifraAnimada";
import SegmentedTabs from "@/components/SegmentedTabs";
import ScrubChart from "@/components/ScrubChart";
import RangeTabs from "@/components/RangeTabs";
import ValorMovil, { type HeroeHome } from "@/components/movil/ValorMovil";
import { IconoLuna, IconoSol, NARANJA } from "@/components/IconosSesion";

type Mode = "value" | "pnl";

/** Como se nombra el periodo junto a cada cifra: "Profit · YTD", "Return · Today". */
function etiquetaRango(r: RangeKey): string {
  return r === "1D" ? "Today" : r === "ALL" ? "All time" : r;
}

const AYUDA_PROFIT =
  "Money made or lost in this period: the change in value minus what you deposited or withdrew.";

function ayudaReturn(r: RangeKey, intradia: boolean): string {
  if (r === "1D") return "Today's change against yesterday's close.";
  if (intradia) return "Profit over the value at the start of the period.";
  return (
    "Time-weighted return: how your investments did, regardless of when or how much " +
    "you added. The same figure as the Performance tab, the one to compare with the S&P 500."
  );
}

const MODE_OPTIONS = [
  { value: "value" as Mode, label: "Value" },
  { value: "pnl" as Mode, label: "P&L" },
];

export default function ValuePnlChart({
  // Entran con `Sync` en el nombre: son las series tal cual las dejo el
  // ultimo sync. Las que se usan mas abajo son las revaloradas.
  portfolio: portfolioSync,
  pnl: pnlSync,
  twr,
  allTimeGainEur,
  intraday: intradaySync,
  live,
  dayChange,
  liveCurve,
  premarket = null,
  extendidoEnCurva = false,
  esperaCurva = false,
  sesiones = null,
  liveAt,
  ready,
  accountId,
  variante = "escritorio",
  onHoy,
  heroe,
  privado = false,
  onPrivado,
  modo,
}: {
  /**
   * El modo, si lo lleva otro: en movil el interruptor es el titulo de la
   * cabecera (Dashboard), que ademas lo recuerda. Sin el, lo lleva este grafico.
   */
  modo?: Mode;
  /**
   * "movil" pinta la cabecera y el grafico de la vista movil con las MISMAS
   * cifras: se calculan aqui, en un solo sitio.
   */
  /** Abre la explicacion del cambio del dia (solo vista movil, en 1D). */
  onHoy?: () => void;
  /** Lo que rodea a la cifra en la vista movil. */
  heroe?: HeroeHome;
  variante?: "escritorio" | "movil";
  privado?: boolean;
  onPrivado?: () => void;
  portfolio: Point[];
  pnl: Point[];
  /** Percentages come from here, so "YTD" means the same thing app-wide. */
  twr: Point[];
  allTimeGainEur: number | null;
  /** Velas de 5 minutos para 1D y 1W. Vacias = esas dos pestanas no salen. */
  intraday: { portfolio: Point[]; pnl: Point[] };
  /**
   * El total revalorado, de la MISMA llamada a revalue() que alimentan el KPI
   * y el donut. Sin esto el grafico se quedaba en la cifra del ultimo sync
   * mientras el KPI ya iba en vivo, y la misma pantalla mostraba 14.145,03
   * arriba y 14.141,76 aqui. Un dato, un numero.
   */
  live?: { totalEur: number } | null;
  /**
   * El cambio del dia, calculado una vez en Dashboard.
   *
   * En 1D el grafico ensena ESTA cifra. Antes la derivaba de la primera vela
   * de la ventana —la apertura de hoy— mientras el KPI usaba el cierre de
   * ayer. Lo que se pierde entre las dos es el hueco nocturno, que en acciones
   * americanas suele ser la mayor parte del dia: salia 3,49% arriba y 3,27%
   * aqui, dos cifras que dicen ser la misma.
   *
   * `base` es el cierre anterior, y sirve para medir cualquier punto de la
   * curva contra el mismo origen cuando se recorre con el raton.
   */
  dayChange?: { eur: number | null; base: number | null; pct: number | null };
  /**
   * La curva de HOY compuesta con las velas de Yahoo (`buildCurve`), o null.
   *
   * Sustituye a las velas del sync en 1D: estas llegan cada ~6 horas y por la
   * manana de un lunes solo traian la sesion del viernes. Cada punto lleva su
   * propio instante, y el ultimo es el valor del KPI al centimo.
   */
  liveCurve?: Point[] | null;
  /**
   * El movimiento por pre-market o after-hours, aparte de la curva (que solo dibuja
   * la sesion regular). Se suma al numero grande en 1D y sale como etiqueta.
   */
  premarket?: { eur: number; pct: number | null; fase: "pre" | "post" } | null;
  /**
   * La curva de 1D YA lleva el pre-market y el after-hours dentro (vista movil):
   * el numero grande es su ultimo punto y no se le suma `premarket.eur`, que solo
   * sirve para la etiqueta de debajo.
   */
  extendidoEnCurva?: boolean;
  /**
   * Movil: con la bolsa abierta y la curva de hoy aun sin llegar, el 1D no dibuja
   * nada en vez de pintar las velas guardadas del sync (otra forma) y redibujarse
   * al llegar las de Yahoo. Tiene tope en `Dashboard`.
   */
  esperaCurva?: boolean;
  /** La sesion de cada punto de `liveCurve` (`sesionesCurva`), para iluminarla. */
  sesiones?: number[] | null;
  /** Epoch (segundos) del ultimo precio en vivo: la marca del punto de "ahora". */
  liveAt?: number | null;
  /**
   * El dato definitivo ya esta (han llegado los precios en vivo). Hasta entonces
   * las cifras de la cabecera se ven a cero y luego cuentan hasta su valor, igual
   * que la fila de KPIs: con la del sync llegaban a un numero y saltaban a otro.
   */
  ready: boolean;
  /**
   * La cartera que se mira. Al cambiarla se REPITE la animacion de entrada (la
   * linea se dibuja, las cifras cuentan) sin reiniciar el estado del grafico: el
   * rango y el modo elegidos se quedan.
   */
  accountId: string;
}) {
  const [modoPropio, setMode] = useState<Mode>("value");
  const mode = modo ?? modoPropio;
  // null = no ha elegido: abre en el diario (1D). Ver `range` mas abajo.
  const [rangoElegido, setRange] = useState<RangeKey | null>(null);
  const [hover, setHover] = useState<number | null>(null);

  /**
   * El valor en vivo entra en cada serie como el punto de AHORA.
   *
   * Antes se reescribia el ultimo punto guardado: el valor era el de hoy y la
   * etiqueta la del viernes ("20 Nov 2026" con la bolsa abierta un lunes). Ahora
   * el punto de ahora se AÑADE con su propio instante, y solo sustituye al ultimo
   * guardado si este es del mismo instante o posterior.
   *
   * Las series DIARIAS (`portfolio`, `pnl`, `twr`) ya llegan con el punto de
   * ahora puesto: se calculan una vez en Dashboard (`seriesVivas`) y las
   * comparten Performance y el mapa de calor. Aqui solo se llevan al presente las
   * INTRADIA, que son de este grafico, y cada una contra su propio ultimo punto:
   * no acaban en el mismo sitio y un solo delta dejaria una de las dos corrida.
   * Asi terminan exactamente en `live.totalEur`, lo que dicen el KPI y el donut.
   *
   * En 1D, si hay curva de hoy, la curva ocupa el sitio de las velas guardadas
   * (en 1W se pegan: lo guardado anterior a hoy, y luego la curva).
   */
  const { portfolio, pnl, intraday, curve, curvePnl, capital } = useMemo(() => {
    const vStored = intradaySync.portfolio;
    const lastIV0 = vStored[vStored.length - 1];
    const lastDV = portfolioSync[portfolioSync.length - 1];
    const lastDP = pnlSync[pnlSync.length - 1];
    // Intradia el capital no se mueve: valor menos P&L da la misma constante. Las
    // velas guardadas del sync traen la suya, que difiere de la real (con los datos
    // del 27/11 en 91,20 EUR: el P&L del grafico decia 2.725 y el KPI 2.816).
    const capitalVelas: number | null =
      lastIV0 && intradaySync.pnl.length
        ? lastIV0.value - intradaySync.pnl[intradaySync.pnl.length - 1].value
        : lastDV && lastDP
          ? lastDV.value - lastDP.value
          : null;
    // El capital VERDADERO sale de lo que dice el KPI: valor de ahora menos el
    // beneficio total (la identidad valor = capital + beneficio). Asi el ultimo
    // punto del P&L es el Total Profit del KPI, y lo guardado se corre lo mismo.
    const capital: number | null =
      live?.totalEur != null && allTimeGainEur != null ? live.totalEur - allTimeGainEur : capitalVelas;
    const ajuste = capital != null && capitalVelas != null ? capitalVelas - capital : 0;
    const pStored = ajuste
      ? intradaySync.pnl.map((p) => ({ ...p, value: Math.round((p.value + ajuste) * 100) / 100 }))
      : intradaySync.pnl;
    const lastIV = lastIV0;
    const lastIP = pStored[pStored.length - 1];

    const none = {
      portfolio: portfolioSync,
      pnl: pnlSync,
      intraday: intradaySync,
      curve: null as Point[] | null,
      curvePnl: null as Point[] | null,
      capital,
    };
    if (live?.totalEur == null || liveAt == null) return none;
    const total = live.totalEur;

    if (liveCurve && liveCurve.length >= 2 && capital != null) {
      const cPnl = liveCurve.map((p) => ({
        ...p, // conserva `est`: el tramo estimado se dibuja punteado tambien en P&L
        value: Math.round((p.value - capital) * 100) / 100,
      }));
      return {
        ...none,
        intraday: { portfolio: joinCurve(vStored, liveCurve), pnl: joinCurve(pStored, cPnl) },
        curve: liveCurve,
        curvePnl: cPnl,
      };
    }

    const dIntra = lastIV ? total - lastIV.value : 0;
    return {
      ...none,
      intraday: {
        portfolio: lastIV ? withLiveInstant(vStored, total, liveAt) : vStored,
        pnl: lastIP ? withLiveInstant(pStored, lastIP.value + dIntra, liveAt) : pStored,
      },
    };
  }, [live, liveAt, liveCurve, portfolioSync, pnlSync, intradaySync, allTimeGainEur]);

  // 1D y 1W se dibujan con las velas de 5 minutos; el resto, con la diaria.
  // La serie diaria no puede sostener un 1D — seria un unico punto.
  const hasIntraday = intraday.portfolio.length > 1;
  // Por defecto, el diario: es lo primero que se mira al entrar. Si no hay velas
  // (1D y 1W desaparecen), YTD; y un 1D/1W elegido antes no sobrevive a una
  // cartera que no las tiene.
  const range: RangeKey =
    rangoElegido !== null && (hasIntraday || !INTRADAY_RANGES.includes(rangoElegido))
      ? rangoElegido
      : hasIntraday
        ? "1D"
        : "YTD";
  const isIntra = hasIntraday && INTRADAY_RANGES.includes(range);
  const series = isIntra
    ? mode === "value"
      ? intraday.portfolio
      : intraday.pnl
    : mode === "value"
      ? portfolio
      : pnl;
  // 1D con curva de hoy: la ventana ES la curva (la sesion de hoy, desde la
  // primera vela). Sin ella, `sliceRange` abre en el cierre anterior.
  const curva1D = range === "1D" && curve !== null && curvePnl !== null;
  // Si la curva de hoy llega cuando la linea ya se dibujo con las velas del sync
  // (el tope de espera del arranque vencio), se vuelve a dibujar de un barrido
  // (`revealKey` lleva "-hoy") en vez de cambiar de forma de golpe.
  const sliced = useMemo(
    () =>
      curva1D ? (mode === "value" ? curve! : curvePnl!) : sliceRange(series, range),
    [curva1D, mode, curve, curvePnl, series, range],
  );
  // Las horas del 1D, en la zona de quien mira: por eso solo con la pagina montada
  // (el servidor pinta en UTC y saldrian otras horas al hidratar).
  const montado = useMontado();
  const eje = useMemo(
    () => (range === "1D" && montado ? ejeHoras(sliced.map((p) => p.date)) : null),
    [range, montado, sliced],
  );
  // Las dos series intradia comparten rejilla, asi que los indices casan.
  const slicedPnlIntra = useMemo(
    () => (isIntra ? (curva1D ? curvePnl! : sliceRange(intraday.pnl, range)) : []),
    [isIntra, curva1D, curvePnl, intraday.pnl, range],
  );
  // El valor, se este mirando el modo que se este mirando: la rentabilidad
  // intradia se mide contra el valor de partida, tambien en modo P&L.
  const slicedValIntra = useMemo(
    () => (isIntra ? (curva1D ? curve! : sliceRange(intraday.portfolio, range)) : []),
    [isIntra, curva1D, curve, intraday.portfolio, range],
  );
  const isAll = range === "ALL";

  const startISO = useMemo(() => rangeStartISO(series, range), [series, range]);
  const activeIdx = hover ?? sliced.length - 1;
  const activePoint = sliced[activeIdx];
  // En 1D y sin tocar la curva, el numero es el de AHORA: la sesion regular que
  // dibuja la curva mas lo que ha movido el pre-market o el after-hours.
  // En 1W igual: la curva solo dibuja la sesion regular y lo extendido se suma al
  // numero, o el 1W decia 190 EUR menos que el Total Profit del KPI.
  const extra = hover === null && isIntra && premarket && !extendidoEnCurva ? premarket.eur : 0;
  const shownValue = (activePoint?.value ?? 0) + extra;

  // Gain € is always P&L-based (excludes deposits); works for both modes.
  // Intradia: la serie de P&L viene ya calculada por el notebook y comparte
  // rejilla con la de valor, asi que se indexa en vez de buscar por fecha —
  // valueAtOrBefore compara cadenas y una marca con hora no casa con un dia.
  //
  // Diaria: el P&L del cierre con el que abre el tramo, la misma regla que el %
  // (`pnlDeApertura`). En "Max" —y en un rango mas largo que el historial— abre
  // antes del primer euro, con P&L 0: la serie empieza en -2,00 EUR (la comision
  // de la primera compra) y medir desde ahi daba 2 EUR mas que el beneficio total.
  const pnlStart = isIntra
    ? (slicedPnlIntra[0]?.value ?? 0)
    : pnlDeApertura(pnl, sliced, startISO, range);
  // ¿El periodo empieza en el primer euro? ("Max", o un rango mas largo que el
  // historial.) Entonces lo invertido es, literalmente, lo que has metido.
  const desdeElInicio =
    !isIntra && (isAll || (sliced.length > 0 && startISO <= sliced[0].date.slice(0, 10)));
  const pnlActive = isIntra
    ? (slicedPnlIntra[activeIdx]?.value ?? 0)
    : activePoint
      ? (valueAtOrBefore(pnl, activePoint.date) ?? 0)
      : 0;
  const gainEur =
    isAll && hover === null
      ? (allTimeGainEur ?? 0)
      : range === "1D" && isIntra && dayChange?.base != null && dayChange.eur != null
        ? // Hover o no, el euro se mide contra el MISMO origen que el %: el
          // cierre anterior (`base`). Antes, con el raton encima, el euro salia
          // de P&L activo menos P&L de la primera vela y el % de `base`:
          // +210 EUR junto a +5,97% cuando el KPI decia +960 EUR.
          hover === null
          ? dayChange.eur   // el mismo euro que el KPI, no uno derivado aparte
          : (slicedValIntra[activeIdx]?.value ?? 0) - dayChange.base
        : pnlActive - pnlStart + (isIntra ? extra : 0);

  /**
   * Time-weighted, the same measure the Performance tab uses.
   *
   * It used to be the period's P&L over the value it opened with, which reads
   * fine until you are contributing: 5,200 EUR went in during 2026, so that
   * formula divided the whole year's gains by a January balance most of them
   * were never earned on and returned 27.40% against a true 19.60%. Two figures
   * both labelled YTD, nine points apart.
   */
  const twrSliced = useMemo(() => sliceRange(twr, range), [twr, range]);
  const retPct = useMemo(() => {
    // No hay TWR intradia: se calcula sobre flujos de caja diarios.
    //
    // Lo que si se puede es descontar los movimientos de dinero, que es la
    // parte que importa. Se mide la variacion del P&L — no la del valor —
    // sobre el valor de partida: si ingresas 500 EUR el miercoles, el valor
    // sube y el P&L no, asi que el porcentaje no se lo apunta como
    // rentabilidad. Es la misma correccion que ya lleva la serie diaria; en
    // 1D no cambia nada porque dentro del dia no hay movimientos, pero 1W son
    // cinco sesiones y ahi si caben.
    if (isIntra) {
      /* En 1D manda el cambio del dia que calcula Dashboard, el mismo que
         ensena el KPI. La primera vela de la ventana es la APERTURA de hoy, y
         medir desde ahi se deja fuera el hueco nocturno — que en acciones
         americanas suele ser la mayor parte del movimiento. Dos cifras que
         dicen "hoy" tienen que ser la misma cifra.

         Al recorrer la curva con el raton se mide ese punto contra el mismo
         origen, `base`, que es el cierre anterior. */
      if (range === "1D" && dayChange?.base) {
        if (hover === null) return dayChange.pct;
        const v = slicedValIntra[activeIdx]?.value;
        if (v === undefined) return null;
        return ((v - dayChange.base) / dayChange.base) * 100;
      }
      /* 1W no tiene un "cierre anterior" que dar el tick, asi que se mide
         desde el primer punto de la ventana. Se usa la variacion del P&L y no
         la del valor para que una aportacion a mitad de semana no se cuente
         como rentabilidad. */
      const base = slicedValIntra[0]?.value;
      if (!base) return null;
      const pnl0 = slicedPnlIntra[0]?.value;
      const pnlAt = slicedPnlIntra[activeIdx]?.value;
      if (pnl0 === undefined || pnlAt === undefined) return null;
      return ((pnlAt - pnl0 + extra) / base) * 100;
    }
    if (twrSliced.length < 2) return null;
    const base = 1 + twrSliced[0].value / 100;
    if (base === 0) return null;
    // Scrubbing: measure to the date under the pointer, not to today.
    const at =
      hover !== null && activePoint
        ? (valueAtOrBefore(twrSliced, activePoint.date) ?? twrSliced[twrSliced.length - 1].value)
        : twrSliced[twrSliced.length - 1].value;
    return ((1 + at / 100) / base - 1) * 100;
  }, [twrSliced, hover, activePoint, isIntra, slicedValIntra, slicedPnlIntra, activeIdx, range, dayChange, extra]);

  const up = gainEur >= 0;
  const color = up ? "var(--pos)" : "var(--neg)";
  // Las tres cifras de la cabecera cuentan con el mismo patron que la fila de
  // KPIs (`CifraAnimada`). Terminada la cuenta inicial, al recorrer la curva con el
  // raton siguen al puntero al instante: lo que cambia entonces no se anima.
  /**
   * La linea plana de Orion: cuanto valia la cartera cuando se abrio el
   * periodo. Es un dato distinto del anterior y responde a otra pregunta, asi
   * que se dibuja aparte y no toca el color del relleno.
   */
  // En 1D la linea punteada es el cierre anterior, no la primera vela: es contra
  // lo que se mide el cambio del dia en todas partes. En P&L, el P&L de entonces.
  const cierreAnterior =
    range === "1D" && isIntra && dayChange?.base != null
      ? mode === "pnl"
        ? capital != null
          ? dayChange.base - capital
          : null
        : dayChange.base
      : null;
  const startValue =
    cierreAnterior ?? (mode === "pnl" ? pnlStart : (sliced[0]?.value ?? 0));
  const startEtiqueta = cierreAnterior != null ? "prev. close" : "start";

  /**
   * Lo invertido en el periodo: el valor con el que abrio, mas lo que entro y
   * salio desde entonces. Es la referencia de un tracker de verdad (la linea
   * "invested" de getquin o Parqet): la distancia entre la cartera y esta linea es
   * EXACTAMENTE el beneficio de la cabecera, en cada punto,
   *
   *   valor - invertido = P&L del punto - P&L de la apertura
   *
   * y el relleno verde/rojo dice si has ganado o perdido, no si has metido
   * dinero. Antes el relleno se medía contra el valor de apertura: en 2026
   * entraron ~4.000 EUR y el grafico pintaba de verde una cartera que en el año
   * iba -68 EUR.
   *
   * En 1D no: la referencia de "hoy" es el cierre anterior (`dayChange.base`), y
   * dentro de un dia no entra ni sale dinero. En P&L tampoco: alli la linea ya es
   * el beneficio y la referencia es el de la apertura.
   */
  const invertido = useMemo(() => {
    if (mode !== "value" || cierreAnterior != null) return null;
    if (isIntra) {
      // Las dos series intradia comparten rejilla: se indexa.
      const p0 = slicedPnlIntra[0]?.value ?? 0;
      return sliced.map((p, i) => p.value - ((slicedPnlIntra[i]?.value ?? p0) - p0));
    }
    return sliced.map((p) => p.value - ((valueAtOrBefore(pnl, p.date) ?? pnlStart) - pnlStart));
  }, [mode, cierreAnterior, isIntra, sliced, slicedPnlIntra, pnl, pnlStart]);

  // Fuera de la sesion regular, justo debajo del monto: icono + "Pre-market"
  // (sol) o "After-hours" (luna). Pequeña y SIEMPRE visible, se pase el raton
  // por la curva o no. Del color del icono: naranja o azul.
  const lineaExtendida = premarket ? (
    <div
      className="mt-2 flex items-center gap-2 text-[12px] font-600"
      style={{
        color: premarket.fase === "pre" ? NARANJA : "#9FB3FF",
      }}
    >
      {premarket.fase === "pre" ? <IconoSol /> : <IconoLuna />}
      {premarket.fase === "pre" ? "Pre-market" : "After-hours"}
    </div>
  ) : null;

  if (variante === "movil" && heroe) {
    return (
      <ValorMovil
        privado={privado}
        onPrivado={onPrivado}
        mode={mode}
        range={range}
        setRange={setRange}
        hasIntraday={hasIntraday}
        points={sliced}
        hover={hover}
        setHover={setHover}
        value={shownValue}
        gainEur={gainEur}
        onHoy={range === "1D" ? onHoy : undefined}
        retPct={retPct}
        invested={invertido}
        startValue={startValue}
        revealKey={`m-${accountId}-${mode}-${range}${curva1D ? "-hoy" : ""}`}
        accountId={accountId}
        ready={ready}
        faseExtendida={premarket?.fase ?? null}
        heroe={heroe}
        sesiones={curva1D ? sesiones : null}
        esperando={esperaCurva && range === "1D" && !curva1D}
      />
    );
  }

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col card p-5 max-md:hidden">
      {/* Mode toggle */}
      {/* self-start o se estira: como hijo de un contenedor flex en columna
          hereda align-self:stretch y el inline-flex deja de ajustarse a su
          contenido. Antes la tarjeta era un bloque y no pasaba. */}
      <SegmentedTabs
        className="mb-4 self-start"
        variant="boxed"
        size="md"
        label="Chart mode"
        options={MODE_OPTIONS}
        value={mode}
        onChange={setMode}
      />

      {/* Big number + period return */}
      {/* Stacked below sm, a single non-wrapping row above it. Every string in
          here changes width while scrubbing — the balance across digit counts,
          the badge between "+28.60%" and "-3.46%", the amount, the date — and
          in a flex-wrap row any of them can tip the range tabs onto a second
          line and grow the card under the pointer. Removing the wrap removes
          the whole class of bug rather than reserving width per element. */}
      <div
        /* `flex-wrap`, no `nowrap`.
         *
         * El `nowrap` estaba para que las pestañas de rango no saltaran de
         * línea al recorrer la curva con el ratón, porque el ancho de la cifra
         * cambiaba y movía el punto de corte. Pero eso ya lo resuelven los
         * anchos reservados de aquí abajo (`min-w-[15rem]`, `min-w-[6rem]`…):
         * el corte no se mueve al interactuar, así que el `nowrap` sólo hacía
         * daño.
         *
         * Y el daño era este: una fila que tiene prohibido partirse y cuyos dos
         * bloques no encogen se PISA cuando no cabe. En un monitor vertical a
         * 1027px el "Invested" caía encima del €15.411,77. Justo en el salto a
         * dos columnas es donde menos ancho tiene esta tarjeta —el donut se
         * lleva 360px fijos— así que es el peor caso, no un caso raro. */
        className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between sm:gap-y-3"
      >
        <div className="min-w-0">
          {/* El monto es el mismo en todos los rangos (el valor de la cartera o su
              Total Profit), asi que NO se anima al cambiar de rango: la clave lleva
              solo cartera y modo. Lo que cambia con el rango es el % y los euros de
              debajo, que si cuentan de nuevo (su clave lleva el rango). Al recargar
              la pagina todo se anima, como siempre. */}
          <div className="flex items-center gap-1">
          <div
            key={`${accountId}-${mode}`}
            /* Reserved width. Scrubbing walks the value across digit counts —
               EUR 8,377.68 renders 23px narrower than EUR 17,559.70 — which
               changed this column's width and, in a flex-wrap header, tipped
               the range tabs onto a second line and grew the card. 15rem clears
               a six-figure balance. */
            className="flash-num inline-block min-w-[15rem] font-display text-[clamp(1.9rem,4vw,2.6rem)] font-600 leading-none tnum text-text"
          >
            <CifraAnimada
              key={`valor-${accountId}`}
              text={mode === "value" ? eur(shownValue) : signedEur(shownValue)}
              ready={ready}
            />
          </div>
          {onPrivado && <BotonOjo privado={privado} onClick={onPrivado} />}
          </div>
          {lineaExtendida}
          {/* La cabecera de siempre: pildora con el % (flecha y color de SU
              signo), los euros ganados y el periodo. El % es el TWR, el mismo
              de Performance; los euros, lo ganado en el periodo. */}
          <div className="mt-2 flex items-center gap-2 whitespace-nowrap text-[15px] font-500 tnum [&>*]:shrink-0">
            {retPct !== null && (
              <span
                className="inline-flex min-w-[6rem] items-center justify-center rounded-md px-2 py-0.5 text-[13px] font-600"
                style={{
                  background: retPct >= 0 ? "var(--pos-dim)" : "var(--neg-dim)",
                  color: retPct >= 0 ? "var(--pos)" : "var(--neg)",
                }}
                title={ayudaReturn(range, isIntra)}
              >
                {retPct >= 0 ? "▲" : "▼"}{" "}
                <CifraAnimada key={`pct-${accountId}-${range}`} text={signedPct(retPct)} delayMs={80} ready={ready} />
              </span>
            )}
            <span
              className="inline-block min-w-[5.5rem]"
              style={{ color: !ready ? "var(--text)" : gainEur >= 0 ? "var(--pos)" : "var(--neg)" }}
              title={AYUDA_PROFIT}
            >
              <CifraAnimada key={`gain-${accountId}-${range}`} text={signedEur(gainEur)} delayMs={160} ready={ready} />
            </span>
            {/* En pre-market o after-hours el "Today" no aplica (lo dice la linea de
                encima): el cambio es el de AHORA. */}
            {!premarket && (
              <span className="inline-block min-w-[6.5rem] text-text-dim">{etiquetaRango(range)}</span>
            )}
          </div>
        </div>
        {/* Orion: .chart-value-right { padding-top: 8px; flex-shrink: 0 }
            contra un .chart-value-row de align-items: flex-start. Es lo que
            deja las pildoras a la altura de la cifra y no del delta. */}
        {/* En movil la tira se desliza en horizontal, el patron de control
            segmentado de iOS. Sin esto son 417px en una pantalla de 393 y lo
            que se desplazaba era la pagina entera. */}
        <div className="-mx-1 flex w-full min-w-0 items-center gap-2 overflow-x-auto px-1 [scrollbar-width:none] sm:mx-0 sm:w-auto sm:shrink-0 sm:overflow-visible sm:px-0 sm:pt-2 [&::-webkit-scrollbar]:hidden [&>*]:shrink-0">
          <RangeTabs
            range={range}
            onChange={(r) => setRange(r)}
            exclude={hasIntraday ? undefined : INTRADAY_RANGES}
          />
        </div>
      </div>

      {/* El grafico ocupa lo que sobre, con suelo de 280px: es lo que hacia
          Orion (.chart-canvas-wrap { flex:1; min-height:280px }). Con altura
          fija se quedaba corto y la tarjeta mostraba un palmo de vacio debajo
          cuando la de al lado era mas alta. */}
      {/* El suelo de 280px solo manda donde la fila crece con el contenido,
          o sea por debajo de lg. A partir de ahi la fila mide 455px fijos y
          el suelo solo serviria para desbordarla. */}
      <div className="mt-4 min-h-[280px] flex-1 @min-[860px]:min-h-0">
        <ScrubChart
          heightClass="h-full"
          points={sliced}
          color={color}
          /* Plana en la apertura, como Orion: es lo que reparte el verde y el
             rojo, y lo que hace que la luz bajo la linea sea la suya. */
          /* En Value el relleno se parte en lo invertido: verde = vas ganando,
             rojo = vas perdiendo, y la distancia es el Profit de la cabecera.
             En 1D y en P&L, plana en la apertura (o el cierre anterior). */
          baseline={invertido ?? startValue}
          startLine={invertido ? null : startValue}
          /* Sin pastilla sobre lo invertido: cuando vas casi empatado (hoy, -68
             EUR) cae justo donde acaba la curva y la tapa. Lo explica la
             leyenda de abajo y la cifra de cada dia va en el tooltip. */
          startLabel={
            invertido
              ? null
              : mode === "pnl"
                ? `${signedEur(startValue)} ${startEtiqueta}`
                : `${eur(startValue)} ${startEtiqueta}`
          }
          capital={invertido}
          eje={eje}
          /* Desde donde el tramo es estimado (pre-market sin datos minuto a
             minuto): punteado y sobre una franja suave. Sin texto. */
          estimadoDesde={(() => {
            const i = sliced.findIndex((p) => p.est);
            return i > 0 ? i : null;
          })()}
          /* Cada dia, la cuenta entera: cartera, lo invertido y la resta, que es
             el Profit de la cabecera en ese punto. */
          tooltip={(i) => {
            const v = sliced[i].value;
            if (mode === "pnl") return [{ label: "P&L", value: signedEur(v), color }];
            const rows = [{ label: "Portfolio", value: eur(v), color }];
            const inv = invertido?.[i];
            if (inv != null) {
              const ganado = v - inv;
              rows.push({ label: "Invested", value: eur(inv), color: "var(--text-dim)" });
              rows.push({
                label: "Profit",
                value: signedEur(ganado),
                color: ganado >= 0 ? "var(--pos)" : "var(--neg)",
              });
            } else if (cierreAnterior != null) {
              const hoy = v - cierreAnterior;
              rows.push({
                label: "Today",
                value: signedEur(hoy),
                color: hoy >= 0 ? "var(--pos)" : "var(--neg)",
              });
            }
            return rows;
          }}
          hover={hover}
          onHover={setHover}
          revealKey={`${accountId}-${mode}-${range}${curva1D ? "-hoy" : ""}`}
        />
      </div>
      {invertido && (
        /* Que es la linea punteada, dicho una vez. "Invested" en "Max" es lo que
           has metido; en un periodo, lo que valia al empezar mas lo que has
           añadido desde entonces: lo que tendrias sin ganar ni perder nada. */
        <div className="mt-2 flex items-center gap-2 text-[11px] text-text-dim">
          <span
            aria-hidden
            className="inline-block w-4 border-t-2 border-dotted"
            style={{ borderColor: "var(--text-dim)" }}
          />
          <span>
            <span className="font-600 text-text-muted">Invested</span>
            {desdeElInicio
              ? " · what you put in"
              : " · value at the start, plus what you added since"}
            {" · the gap is your profit"}
          </span>
        </div>
      )}
    </div>
  );
}
