"use client";

import { usePrivado } from "@/lib/privado";
import Link from "next/link";
import { type ComponentProps, useMemo, useState } from "react";
import { type PosicionData } from "@/lib/data";
import {
  type Historico,
  type OtraMoneda,
  aEuros,
  aligerar,
  comoRendimiento,
  conPrecioDeAhora,
  importeEn,
  marcasEnCurva,
  operaciones,
  puntosDeHoy,
  rangoDesde,
  rendimientoTramo,
  tenencia,
} from "@/lib/historico";
import {
  type QuotesPayload,
  bolsasCerradasHoy,
  marketStatus,
  posicionesAMostrar,
  revalue,
} from "@/lib/market";
import { filasVivas } from "@/lib/cifras";
import {
  type RangeKey,
  RANGES,
  eur,
  esIsin,
  nombreCorto,
  fmtDate,
  fmtUnidades,
  maxDrawdownPct,
  precioEn,
  rangeStartISO,
  signedEur,
  signedPct,
  signedPp,
  signedPrecio,
  sliceRange,
  volatilityPct, importeEnMoneda, estaOculto, fijarPrivado, TAPADO } from "@/lib/calc";
import { hrefCartera } from "@/lib/rutas";
import { useLiveBars } from "@/lib/useLiveBars";
import { useLiveQuotes } from "@/lib/useLiveQuotes";
import TiraMercado, { reservaTira } from "@/components/TiraMercado";
import { useTira } from "@/lib/useTira";
import { type TiraPayload } from "@/lib/tira";
import { useListo } from "@/lib/useListo";
import { useMontado } from "@/lib/useMontado";
import ScrubChart from "@/components/ScrubChart";
import RangeTabs from "@/components/RangeTabs";
import Avatar, { logoDe } from "@/components/Avatar";
import BotonPaleta from "@/components/BotonPaleta";
import CifraAnimada from "@/components/CifraAnimada";
import Activity from "@/components/overview/Activity";
import AvisoFestivo from "@/components/overview/AvisoFestivo";
import { Cell } from "@/components/overview/KpiStrip";
import FichaMovil, { type Fila } from "@/components/position/FichaMovil";

/** Los rangos de la ficha: los de siempre menos 1D, que necesitaria velas de 5 minutos. */
const RANGOS: RangeKey[] = RANGES.filter((r) => r !== "1D");
const etiqueta = (r: RangeKey) => (r === "ALL" ? "Max" : r);

const diaDe = (sec: number) => new Date(sec * 1000).toISOString().slice(0, 10);

/** "1 yr 4 mo", "4 mo 3 d", "12 days". */
function textoTenencia(t: { anios: number; meses: number; dias: number }): string {
  if (t.anios > 0) return t.meses > 0 ? `${t.anios} yr ${t.meses} mo` : `${t.anios} yr`;
  if (t.meses > 0) return t.dias > 0 ? `${t.meses} mo ${t.dias} d` : `${t.meses} mo`;
  return t.dias === 1 ? "1 day" : `${t.dias} days`;
}

const TIPOS: Record<string, string> = {
  EQUITY: "Stock",
  ETF: "ETF",
  MUTUALFUND: "Fund",
  INDEX: "Index",
  CRYPTOCURRENCY: "Crypto",
};

/** Una fila de dato en las tarjetas laterales: etiqueta a la izquierda, cifra a la derecha. */
function Dato({
  label,
  value,
  sub,
  color,
}: {
  label: string;
  value: string;
  sub?: string | null;
  color?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-t border-border/60 py-2.5 first:border-t-0 first:pt-0">
      <span className="text-[13px] text-text-muted">{label}</span>
      <span className="min-w-0 text-right">
        <span className="block font-600 text-text tnum" style={color ? { color } : undefined}>
          {value}
        </span>
        {sub && <span className="block text-[11px] text-text-dim tnum">{sub}</span>}
      </span>
    </div>
  );
}

function Tarjeta({
  titulo,
  detalle,
  acento,
  index,
  children,
}: {
  titulo: string;
  detalle?: string | null;
  acento: string;
  index: number;
  children: React.ReactNode;
}) {
  return (
    <section
      className="tile-enter card px-5 pb-4 pt-[18px]"
      // La cascada de los tiles de KPI: 280ms de arranque y 145ms entre uno y otro.
      style={{ animationDelay: `${280 + index * 145}ms` }}
    >
      <div className="mb-3 flex items-center gap-2">
        <span className="h-3 w-0.5 rounded-full" style={{ background: acento }} />
        <h2 className="font-display text-[16px] font-600 text-text">{titulo}</h2>
        {detalle && <span className="truncate text-[11px] text-text-dim">{detalle}</span>}
      </div>
      <div>{children}</div>
    </section>
  );
}

/**
 * El rango de 52 semanas como una barra: donde esta el precio de hoy entre el
 * minimo y el maximo del año, y donde queda tu precio medio de compra.
 */
function Rango52({
  min,
  max,
  precio,
  bep,
  moneda,
}: {
  min: number;
  max: number;
  precio: number;
  bep: number | null;
  moneda: string | null;
}) {
  const span = max - min || 1;
  const pos = (v: number) => Math.min(100, Math.max(0, ((v - min) / span) * 100));
  const bepDentro = bep != null && bep >= min && bep <= max;
  return (
    <div className="pb-1">
      <div className="mb-2 flex items-baseline justify-between text-[13px] text-text-muted">
        <span>52-week range</span>
        <span className="text-[11px] text-text-dim tnum">
          {Math.round(pos(precio))}% of the way up
        </span>
      </div>
      <div className="relative h-1.5 rounded-full bg-surface-2">
        <div
          className="bar-fill absolute inset-y-0 left-0 rounded-full"
          style={
            {
              "--to": `${pos(precio)}%`,
              background: "color-mix(in srgb, var(--text-muted) 45%, transparent)",
            } as React.CSSProperties
          }
        />
        {bepDentro && (
          <span
            title={`Your BEP ${precioEn(bep, moneda)}`}
            className="absolute top-1/2 h-3 w-[2px] -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{ left: `${pos(bep)}%`, background: "var(--alpha)" }}
          />
        )}
        <span
          className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-text"
          style={{ left: `${pos(precio)}%`, boxShadow: "0 0 0 2px var(--bg)" }}
        />
      </div>
      <div className="mt-2 flex justify-between text-[12px] text-text-dim tnum">
        <span>{precioEn(min, moneda)}</span>
        <span>{precioEn(max, moneda)}</span>
      </div>
    </div>
  );
}

export default function FichaPosicion({
  data,
  historico,
  initialQuotes = null,
  initialTira = null,
  initialPrivado = false,
}: {
  data: PosicionData;
  historico: Historico | null;
  /** Los precios con los que el servidor pinto la pagina (null si no llegaron a tiempo). */
  initialQuotes?: QuotesPayload | null;
  /** Los indices de la tira del techo con los que el servidor pinto la pagina. */
  initialTira?: TiraPayload | null;
  /** Modo privado segun la cookie, para que el primer pintado ya salga tapado. */
  initialPrivado?: boolean;
}) {
  // Antes que nada: todo lo que formatee esta pagina lee este valor.
  fijarPrivado(usePrivado(initialPrivado));
  const ticker = data.position.ticker;
  const { tira, abierta: tiraAbierta, ahora: tiraAhora } = useTira(initialTira);

  // ---- la posicion, con las MISMAS reglas que la tabla del Dashboard --------
  // Un solo payload de precios y la misma cadena: revalue -> posicionesAMostrar.
  // La ficha y la fila de la tabla dicen lo mismo de la misma posicion.
  const quotes = useLiveQuotes(initialQuotes, data.positions);
  const listo = useListo(quotes !== null);
  const montado = useMontado();
  const arranque = listo && montado;
  const status = marketStatus(quotes);
  const live = revalue(data.positions, quotes, data.cashEur);
  const mostradas = posicionesAMostrar(data.positions, live, status);
  const pos = mostradas.find((p) => p.ticker === ticker) ?? data.position;
  const enVivo = status === "live" && live.applied;
  // Beneficio total y contribucion: la fila de atribucion del motor llevada al
  // presente, igual que en Performance (`filasVivas`).
  const fila = data.breakdown
    ? filasVivas([data.breakdown], mostradas, data.capitalNetoEur, enVivo)[0]
    : null;

  const q = quotes?.quotes[ticker] ?? null;
  const ahoraSec = quotes?.fetchedAt ?? null;
  const sesionAbierta =
    q?.session != null && ahoraSec != null && ahoraSec >= q.session.start && ahoraSec <= q.session.end;
  const cerradas = useMemo(
    () => (quotes ? bolsasCerradasHoy(quotes, [ticker], quotes.fetchedAt) : []),
    [quotes, ticker],
  );

  // ---- la moneda en la que se mira ------------------------------------------
  /**
   * Un instrumento que no cotiza en euros se mira de dos maneras, y cada una
   * cuadra consigo misma:
   *
   *  - EUR (por defecto): como inversor en euros, CON el efecto del cambio. El
   *    precio de cada dia a SU cambio, tu precio medio es lo que te costaron en
   *    euros entre los titulos, y "vs your BEP" es exactamente el no realizado.
   *  - La suya (USD): la accion en su moneda, SIN el efecto del cambio. Precio,
   *    precio medio, valor, no realizado, coste y hoy, todo en dolares de verdad.
   *
   * La diferencia entre las dos es lo que ha hecho el dolar. El realizado y los
   * dividendos solo existen en euros en el motor: en dolares se convierten al
   * cambio de hoy, y la pagina lo dice.
   */
  const nativa = (pos.currency ?? "EUR").toUpperCase();
  const mismaMoneda = !!historico?.moneda && historico.moneda.toUpperCase() === nativa;
  // Sin el historico del cambio no hay precio en euros que dibujar: se mira en la suya.
  const puedeEuros = nativa === "EUR" || !!historico?.fx;
  // En escritorio, siempre en euros: la vista en dolares se quito (mas confusion que
  // ayuda). En movil volvio con el diseño Orbita (27/12/2026), detras de un interruptor.
  const [vista, setVista] = useState<"EUR" | "NATIVA">("EUR");
  const enNativa = nativa !== "EUR" && (vista === "NATIVA" || !puedeEuros);
  const moneda = enNativa ? (historico?.moneda ?? nativa) : "EUR";
  /**
   * Cuantas unidades de la nativa vale un euro EN LA VALORACION que se enseña:
   * titulos x precio / valor en euros de la propia posicion. Con la bolsa abierta
   * es el cambio de la lectura en vivo (el que usa `revalue()`); cerrada, el del
   * ultimo sync, que es con el que esta hecho el valor del KPI. Usar el cambio de
   * ahora con la bolsa cerrada descuadraba unos centimos: el ultimo punto en euros
   * por los titulos daba 1.559,92 contra los 1.559,14 del KPI.
   */
  const tasaAhora =
    nativa === "EUR"
      ? 1
      : pos.units && pos.price && pos.mkt_eur
        ? (pos.units * pos.price) / pos.mkt_eur
        : (quotes?.fx[nativa] ?? null);
  const otra = useMemo<OtraMoneda | null>(
    () => (enNativa && tasaAhora ? { codigo: nativa, tasa: tasaAhora } : null),
    [enNativa, tasaAhora, nativa],
  );

  // ---- el precio: historico de Yahoo con el precio de ahora al final --------
  const nativos = useMemo(
    () => (historico ? conPrecioDeAhora(historico.puntos, q?.price ?? null, q?.at ?? null) : []),
    [historico, q?.price, q?.at],
  );
  const tasaVivo = quotes?.fx[nativa] ?? null;
  const puntos = useMemo(() => {
    if (!historico || nativa === "EUR" || enNativa) return nativos;
    // El ultimo punto (el precio en vivo) al cambio de la MISMA lectura que el KPI.
    // El ultimo punto (el precio de ahora) al cambio de la valoracion del KPI.
    return aEuros(nativos, historico.fx ?? [], q ? diaDe(q.at) : null, tasaAhora);
  }, [historico, nativa, enNativa, nativos, q, tasaAhora]);
  /**
   * Tu precio de equilibrio en la moneda que se mira. En la suya, el precio medio
   * de compra. En euros, lo que te costaron las acciones en euros entre los
   * titulos: el precio en euros al que no ganas ni pierdes, con el cambio dentro.
   */
  const bepPos =
    nativa === "EUR" || enNativa
      ? (pos.avg_price ?? null)
      : pos.cost_eur && pos.units
        ? pos.cost_eur / pos.units
        : null;
  // En el grafico, solo si la curva va en la misma moneda (Yahoo podria cotizarla
  // en centimos, GBp, mientras la posicion va en GBP).
  const bep = nativa === "EUR" || enNativa ? (mismaMoneda ? bepPos : null) : bepPos;

  const [range, setRange] = useState<RangeKey>("1Y");
  const [hover, setHover] = useState<number | null>(null);
  const tramo = useMemo(() => sliceRange(puntos, range), [puntos, range]);
  // Lo que se dibuja: el mismo tramo con menos puntos si hace falta. Mismo
  // primero y mismo ultimo, asi que el rendimiento del rango no cambia.
  const dibujo = useMemo(() => aligerar(tramo), [tramo]);
  const ops = useMemo(() => operaciones(data.transactions, otra), [data.transactions, otra]);
  const marcas = useMemo(() => marcasEnCurva(dibujo, ops), [dibujo, ops]);
  const marcaEn = useMemo(() => new Map(marcas.map((m) => [m.i, m])), [marcas]);

  const ret = rendimientoTramo(tramo);
  const up = (ret ?? 0) >= 0;
  const color = up ? "var(--pos)" : "var(--neg)";
  const activo = hover !== null ? dibujo[hover] : dibujo[dibujo.length - 1];
  const inicio = dibujo[0]?.value ?? null;
  const retActivo =
    hover !== null && activo && inicio ? (activo.value / inicio - 1) * 100 : ret;
  const cambioActivo = activo && inicio != null ? activo.value - inicio : null;
  const retUp = (retActivo ?? 0) >= 0;

  /**
   * El precio medio como linea discontinua, si cae cerca de lo que se ve. Muy
   * lejos (GDX a 76 EUR con el precio medio en 48, mirando un mes) aplastaria la
   * curva contra un borde para enseñar una raya: entonces se dice en la leyenda
   * hacia donde queda.
   */
  const bepEnGrafico = ((): { linea: number | null; fuera: "above" | "below" | null } => {
    if (bep == null || dibujo.length < 2) return { linea: null, fuera: null };
    let min = Infinity;
    let max = -Infinity;
    for (const p of dibujo) {
      if (p.value < min) min = p.value;
      if (p.value > max) max = p.value;
    }
    const margen = (max - min || max * 0.05) * 0.25;
    if (bep < min - margen) return { linea: null, fuera: "below" };
    if (bep > max + margen) return { linea: null, fuera: "above" };
    return { linea: bep, fuera: null };
  })();

  const marcasDibujo = useMemo(
    () =>
      marcas.map((m) => ({
        i: m.i,
        color:
          m.nCompras && m.nVentas ? "var(--alpha)" : m.nVentas ? "var(--neg)" : "var(--pos)",
      })),
    [marcas],
  );
  const hayCompras = marcas.some((m) => m.nCompras > 0);
  const hayVentas = marcas.some((m) => m.nVentas > 0);

  // Rendimiento de cada rango, para la franja de debajo del grafico. Sin "5Y" si el
  // historico no llega a cinco años: seria "desde que existe" con otra etiqueta.
  const porRango = useMemo(
    () =>
      RANGOS.map((r) => {
        const cubre = r === "ALL" || (puntos.length > 0 && puntos[0].date <= rangeStartISO(puntos, r));
        return { r, ret: cubre ? rendimientoTramo(sliceRange(puntos, r)) : null };
      }),
    [puntos],
  );

  // ---- estadisticas de precio: dias completos -------------------------------
  // Con la sesion abierta el ultimo punto es medio dia: fuera de la volatilidad y
  // del drawdown, como en Performance.
  const completos = useMemo(
    () => (sesionAbierta && puntos.length > 1 ? puntos.slice(0, -1) : puntos),
    [sesionAbierta, puntos],
  );
  const vol1y = useMemo(() => volatilityPct(comoRendimiento(completos), "1Y"), [completos]);
  const dd1y = useMemo(() => maxDrawdownPct(completos, "1Y"), [completos]);
  const rango52 = useMemo(
    () => (puntos.length ? rangoDesde(puntos, rangeStartISO(puntos, "1Y")) : null),
    [puntos],
  );
  const ultimo = puntos.length ? puntos[puntos.length - 1] : null;
  // El maximo de la serie que se mira: en euros, cada cierre a su cambio.
  const maximoVista = nativa === "EUR" || enNativa ? historico?.maximo : historico?.maximoEur;
  const ath =
    maximoVista && ultimo ? (ultimo.value > maximoVista.value ? ultimo : maximoVista) : null;
  const desdeAth = ath && ultimo ? (ultimo.value / ath.value - 1) * 100 : null;

  // ---- tu historia con ella -------------------------------------------------
  const primeraCompra = ops.find((o) => o.tipo === "buy")?.date ?? null;
  const hoy = ahoraSec != null ? diaDe(ahoraSec) : (ultimo?.date ?? null);
  const tiempo = primeraCompra && hoy ? tenencia(primeraCompra, hoy) : null;
  const nCompras = ops.filter((o) => o.tipo === "buy").length;
  const nVentas = ops.length - nCompras;
  // Precio contra tu precio de equilibrio, en la moneda que se mira. En euros, para
  // una accion en dolares, es valor entre coste: el no realizado del KPI, exacto.
  const precioVsBep =
    nativa === "EUR" || enNativa
      ? pos.price != null && pos.avg_price
        ? (pos.price / pos.avg_price - 1) * 100
        : null
      : pos.mkt_eur != null && pos.cost_eur
        ? (pos.mkt_eur / pos.cost_eur - 1) * 100
        : null;

  // ---- las cifras de tu posicion en la moneda que se mira --------------------
  // En la suya, las que se pueden calcular en ella se calculan (titulos x precio,
  // titulos x precio medio); el resto, del motor en euros al cambio de hoy.
  const aVista = (v: number | null | undefined) =>
    v == null ? null : enNativa && tasaAhora ? v * tasaAhora : v;
  const fmt = (v: number | null | undefined) => (enNativa ? importeEnMoneda(v, nativa) : eur(v));
  const fmtSigno = (v: number | null | undefined) => (enNativa ? (estaOculto() && v != null ? TAPADO : signedPrecio(v, nativa, 2)) : signedEur(v));
  const valorVista = enNativa
    ? pos.units != null && pos.price != null
      ? pos.units * pos.price
      : null
    : pos.mkt_eur;
  const costeVista = enNativa
    ? pos.units != null && pos.avg_price != null
      ? pos.units * pos.avg_price
      : null
    : pos.cost_eur;
  const noRealVista = enNativa
    ? valorVista != null && costeVista != null
      ? valorVista - costeVista
      : null
    : pos.pnl_eur;
  const noRealPct = enNativa
    ? noRealVista != null && costeVista
      ? (noRealVista / costeVista) * 100
      : null
    : pos.pnl_pct;
  // "Hoy" lo calcula revalue() en euros con el cambio de la lectura en vivo: por
  // ese mismo cambio vuelve a ser titulos x (precio - cierre anterior), exacto.
  const hoyVista = enNativa ? (pos.day_eur != null && tasaVivo ? pos.day_eur * tasaVivo : null) : pos.day_eur;
  const realizadoVista = aVista(fila?.realized_eur);
  const dividendosVista = aVista(fila?.dividends_eur);
  const totalVista = enNativa
    ? noRealVista != null
      ? noRealVista + (realizadoVista ?? 0) + (dividendosVista ?? 0)
      : null
    : (fila?.total_pnl_eur ?? null);

  // ---- 1D, solo en la vista movil: las velas de hoy, a la moneda que se mira ----
  const velas = useLiveBars(range === "1D", null);
  const escalaHoy = nativa === "EUR" || enNativa || !tasaAhora ? 1 : 1 / tasaAhora;
  const deHoy = useMemo(
    () =>
      puntosDeHoy({
        velas: velas?.bars[ticker] ?? [],
        fuera: velas?.ext?.[ticker] ?? [],
        tz: q?.tz,
        precio: q?.price ?? null,
        atSec: q?.at ?? null,
        escala: escalaHoy,
      }),
    [velas, ticker, q?.tz, q?.price, q?.at, escalaHoy],
  );
  const es1D = range === "1D";
  const puntosMovil = es1D ? deHoy : dibujo;
  const ultimoMovil = puntosMovil[puntosMovil.length - 1] ?? null;
  // El cierre anterior sale del cambio del dia que ya dice la posicion, no de otra cuenta.
  const hoyPorTitulo = hoyVista != null && pos.units ? hoyVista / pos.units : null;
  const cierre1D = ultimoMovil && hoyPorTitulo != null ? ultimoMovil.value - hoyPorTitulo : null;
  const tocado = hover !== null ? (puntosMovil[hover] ?? null) : null;
  const origen = es1D ? cierre1D : (puntosMovil[0]?.value ?? null);
  const enPunto = tocado ?? ultimoMovil;
  const cambioMovil = enPunto && origen ? enPunto.value - origen : null;
  const pctMovil =
    es1D && !tocado ? (pos.day_pct ?? null) : cambioMovil != null && origen ? (cambioMovil / origen) * 100 : null;

  const nombre = pos.description || historico?.nombre || ticker;
  const isin = pos.instrument_id?.startsWith("isin:") ? pos.instrument_id.slice(5) : null;
  const tipo = historico?.tipo ? (TIPOS[historico.tipo] ?? null) : null;
  const esFondo = historico?.tipo === "MUTUALFUND";
  // La moneda en la que COTIZA, se mire como se mire: es un dato del instrumento.
  // Un fondo no tiene ticker: su identificador ES el ISIN, que va una sola vez.
  const meta = [esIsin(ticker) ? null : ticker, historico?.bolsa, historico?.moneda ?? nativa, tipo, isin]
    .filter(Boolean)
    .join(" · ");

  // La hora, solo con la pagina montada: el servidor pinta en UTC y el navegador
  // en la hora de quien mira.
  const frescura = !q
    ? null
    : sesionAbierta
      ? montado
        ? `Live · ${new Date(q.at * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`
        : "Live"
      : `${esFondo ? "NAV" : "Close"} · ${fmtDate(diaDe(q.at)).replace(/ \d{4}$/, "")}`;

  // ---- la vista movil: las mismas cifras, ya con formato ----
  const mon = enNativa ? nativa : "EUR";
  const m = hover !== null && !es1D ? marcaEn.get(hover) : undefined;
  const d = data.dividendos;
  const pone = (v: number) => (rango52 ? Math.min(98, Math.max(2, ((v - rango52.min) / (rango52.max - rango52.min || 1)) * 100)) : 0);
  const posicion: Fila[] = [
    {
      etiqueta: "Market value",
      valor: fmt(valorVista),
      sub: pos.weight_pct != null ? `${pos.weight_pct.toFixed(1)}% of ${data.accountId === "ALL" ? "your portfolio" : data.accountName}` : null,
    },
    { etiqueta: "Today", valor: fmtSigno(hoyVista), sub: pos.day_pct != null ? signedPct(pos.day_pct) : null, signo: hoyVista },
    {
      etiqueta: "Total profit",
      valor: fmtSigno(totalVista),
      sub: fila?.contribution_pp != null ? `${signedPp(fila.contribution_pp)} to your portfolio` : null,
      signo: totalVista,
    },
    ...(realizadoVista ? [{ etiqueta: "Realized", valor: fmtSigno(realizadoVista), sub: "Shares already sold", signo: realizadoVista }] : []),
    ...(dividendosVista ? [{ etiqueta: "Dividends", valor: fmtSigno(dividendosVista), sub: "Received so far", signo: dividendosVista }] : []),
    { etiqueta: "Cost basis", valor: fmt(costeVista), sub: "Shares you hold" },
    ...(primeraCompra
      ? [
          {
            etiqueta: "First bought",
            valor: fmtDate(primeraCompra),
            sub: [
              `${nCompras} ${nCompras === 1 ? "buy" : "buys"}`,
              nVentas ? `${nVentas} ${nVentas === 1 ? "sell" : "sells"}` : null,
              tiempo ? `held ${textoTenencia(tiempo)}` : null,
            ]
              .filter(Boolean)
              .join(", "),
          },
        ]
      : []),
    ...(d && (d.annual_income_eur ?? 0) > 0
      ? [
          {
            etiqueta: "Dividend income",
            valor: fmt(aVista(d.annual_income_eur)),
            sub: `A year${d.yield_on_cost_pct != null ? `, ${d.yield_on_cost_pct.toFixed(2)}% on cost` : ""}`,
          },
          ...(d.next_ex_date ? [{ etiqueta: "Next ex-date", valor: fmtDate(d.next_ex_date) }] : []),
        ]
      : []),
  ];
  const mercado: Fila[] = [
    ...(ath
      ? [
          {
            etiqueta: "All-time high",
            valor: precioEn(ath.value, moneda),
            sub: `${fmtDate(ath.date)}, ${desdeAth != null && desdeAth < -0.005 ? `now ${signedPct(desdeAth)}` : "at the high"}`,
          },
        ]
      : []),
    ...(vol1y != null ? [{ etiqueta: "Volatility", valor: `${vol1y.toFixed(1)}%`, sub: "1 year, annualized" }] : []),
    ...(dd1y != null ? [{ etiqueta: "Max drawdown", valor: signedPct(dd1y), sub: "1 year, peak to trough", signo: dd1y }] : []),
  ];
  const movil: ComponentProps<typeof FichaMovil> = {
    volver: { href: hrefCartera(data.accountId), texto: data.accountName },
    nombre: nombreCorto(nombre) || ticker,
    ticker: esIsin(ticker) ? null : ticker,
    logo: logoDe(data.logo, nombre),
    inicial: (nombreCorto(nombre) || ticker).slice(0, 1).toUpperCase(),
    moneda:
      nativa !== "EUR" && puedeEuros
        ? {
            opciones: [
              { id: "EUR", texto: "EUR" },
              { id: "NATIVA", texto: nativa },
            ],
            valor: vista,
            cambiar: (v) => {
              setHover(null);
              setVista(v as "EUR" | "NATIVA");
            },
          }
        : null,
    precio: precioEn(enPunto?.value ?? (enNativa ? pos.price : (pos.mkt_eur ?? 0) / (pos.units || 1)), mon),
    cambio: { texto: signedPrecio(cambioMovil, mon), pct: pctMovil },
    range,
    setRange: (r) => {
      setHover(null);
      setRange(r);
    },
    // Un fondo no tiene jornada que dibujar: publica un liquidativo al dia.
    exclude: q && !esFondo ? [] : ["1D"],
    puntos: puntosMovil,
    esperando: es1D && velas === null,
    linea: es1D ? cierre1D : bepEnGrafico.linea,
    hover: hover !== null && hover < puntosMovil.length ? hover : null,
    setHover,
    marcas: es1D ? [] : marcasDibujo,
    operacion: m
      ? [m.nCompras ? `Bought ${fmt(m.compras)}` : null, m.nVentas ? `Sold ${fmt(m.ventas)}` : null].filter(Boolean).join(", ")
      : null,
    ready: arranque,
    frente:
      precioVsBep != null && noRealVista != null
        ? {
            pct: precioVsBep,
            importe: fmtSigno(noRealVista),
            de: `On the ${fmtUnidades(pos.units)} ${esFondo ? "units" : "shares"} you hold`,
            pagado:
              bepPos == null
                ? null
                : !es1D && bepEnGrafico.linea != null
                  ? `The dotted line is what you paid, ${precioEn(bepPos, mon)} each`
                  : `You paid ${precioEn(bepPos, mon)} each`,
          }
        : null,
    posicion,
    mercado,
    rango52:
      rango52 && ultimo
        ? {
            min: precioEn(rango52.min, moneda),
            max: precioEn(rango52.max, moneda),
            precio: pone(ultimo.value),
            medio: bep != null && bep >= rango52.min && bep <= rango52.max ? pone(bep) : null,
          }
        : null,
    movimientos: data.transactions.map((t) => {
      const v = importeEn(t, otra) ?? 0;
      return {
        etiqueta: t.type === "buy" ? "Bought" : t.type === "sell" ? "Sold" : "Dividend",
        valor: fmtSigno(v),
        sub: fmtDate(t.date),
        signo: t.type === "div" ? v : null,
      };
    }),
    nota: (
      <>
        {data.lastSync && montado && <p>Units and cost from the sync of {fmtDate(data.lastSync)}. Prices are daily closes.</p>}
        {nativa !== "EUR" && (
          <p>
            {enNativa
              ? `In ${nativa}, without the euro effect. Realized gains and dividends at €1 = ${precioEn(tasaAhora, nativa, 2)}.`
              : `In euros, every price at its day's EUR/${nativa} rate.`}
          </p>
        )}
      </>
    ),
  };

  return (
    <div {...reservaTira(tiraAbierta)}>
    <TiraMercado tira={tira} abierta={tiraAbierta} ahora={tiraAhora} />
    <FichaMovil {...movil} />
    <main className="mx-auto w-full max-w-6xl px-4 pb-24 pt-6 max-md:hidden md:px-8">
      <nav className="m-sobre-cielo mb-5">
        <Link
          href={hrefCartera(data.accountId)}
          className="tap-44 inline-flex items-center gap-1.5 text-[13px] font-600 text-text-dim transition-colors duration-[120ms] ease-[var(--ease-work)] hover:text-text"
        >
          <span aria-hidden>←</span>
          {data.accountName}
        </Link>
      </nav>

      <header className="m-sobre-cielo enter-up mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3.5">
          <Avatar ticker={ticker} logo={data.logo} nombre={nombre} size={44} />
          <div className="min-w-0">
            <h1 className="truncate font-display text-[22px] font-600 leading-tight text-text">{nombre}</h1>
            <div className="truncate text-[12px] text-text-dim tnum">{meta}</div>
          </div>
        </div>
        {/* La misma paleta de comandos (Ctrl+K) que en la portada. */}
        <BotonPaleta />
      </header>

      <div className={`flex flex-col gap-5${arranque ? "" : " pre-arranque"}`}>
        <AvisoFestivo bolsas={cerradas} />

        {/* Tu posicion. Las mismas celdas que la franja de Overview. */}
        <div>
          <div
            // Por moneda: al cambiarla las cifras vuelven a contar, como al cambiar
            // de cartera.
            key={`kpi-${moneda}`}
            className="grid grid-cols-2 divide-x divide-y divide-border overflow-hidden card sm:grid-cols-3 lg:grid-cols-[1.2fr_repeat(5,1fr)] lg:divide-x-0 lg:divide-y-0"
          >
            <Cell
              ready={arranque}
              index={0}
              label="Market value"
              value={fmt(valorVista)}
              // El peso es sobre la cartera que se mira: en MyInvestor, sobre MyInvestor.
              sub={
                pos.weight_pct != null
                  ? `${pos.weight_pct.toFixed(1)}% of ${data.accountId === "ALL" ? "portfolio" : "account"}`
                  : undefined
              }
              primary
              live={enVivo}
            />
            <Cell
              ready={arranque}
              index={1}
              label="Today"
              value={fmtSigno(hoyVista)}
              sub={pos.day_pct != null ? signedPct(pos.day_pct) : undefined}
              tone={(hoyVista ?? 0) >= 0 ? "pos" : "neg"}
            />
            <Cell
              ready={arranque}
              index={2}
              label="Unrealized"
              value={fmtSigno(noRealVista)}
              sub={noRealPct != null ? signedPct(noRealPct) : undefined}
              tone={(noRealVista ?? 0) >= 0 ? "pos" : "neg"}
            />
            <Cell
              ready={arranque}
              index={3}
              label="Total profit"
              value={fmtSigno(totalVista)}
              // Lo que esta posicion aporta al rendimiento de la cartera: la
              // misma cifra que su fila en Performance.
              sub={fila?.contribution_pp != null ? `${signedPp(fila.contribution_pp)} to portfolio` : undefined}
              tone={(totalVista ?? 0) >= 0 ? "pos" : "neg"}
            />
            <Cell
              ready={arranque}
              index={4}
              label="Dividends"
              value={fmt(dividendosVista)}
              sub="Received"
              tone="alpha"
            />
            <Cell
              ready={arranque}
              index={5}
              label="Shares"
              value={fmtUnidades(pos.units)}
              sub={bepPos != null ? `BEP ${precioEn(bepPos, enNativa ? nativa : "EUR")}` : undefined}
              tone="muted"
            />
          </div>
          {data.lastSync && montado && (
            <p className="mt-2 px-1 text-[11px] text-text-dim">
              Units and cost from the last sync ·{" "}
              {new Date(data.lastSync).toLocaleString("en-GB", {
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              })}
              {enVivo ? " · priced live" : ""}
            </p>
          )}
          {nativa !== "EUR" && (
            <p className="mt-1 px-1 text-[11px] text-text-dim">
              {enNativa
                ? `In ${nativa}: price, value and gains in the stock's own currency, without the euro effect. ` +
                  `Realized gains and dividends converted at €1 = ${precioEn(tasaAhora, nativa, 2)}, the rate of this valuation.`
                : `In EUR: every price at its day's EUR/${nativa} rate, so gains include the currency effect.`}
            </p>
          )}
        </div>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
          {/* ---- el grafico de precio ---- */}
          <section className="flex min-w-0 flex-col card px-6 pb-5 pt-[22px]">
            <div className="mb-3 flex items-center gap-2">
              <span className="h-3 w-0.5 rounded-full" style={{ background: color }} />
              <h2 className="font-display text-lg font-600 text-text">Price</h2>
              {frescura && (
                <span className="flex items-center gap-1.5 text-[11px] text-text-dim">
                  <span
                    className={`h-1.5 w-1.5 rounded-full${sesionAbierta ? " dot-live" : ""}`}
                    style={{ background: sesionAbierta ? "var(--pos)" : "var(--text-dim)" }}
                  />
                  {frescura}
                </span>
              )}
            </div>

            {historico && dibujo.length >= 2 ? (
              <>
                <div className="flex flex-col gap-3 sm:flex-row sm:flex-nowrap sm:items-end sm:justify-between">
                  <div className="min-w-0">
                    <div
                      className="font-display text-[clamp(1.9rem,4vw,2.6rem)] font-600 leading-none text-text tnum"
                    >
                      <CifraAnimada
                        text={precioEn(activo?.value ?? null, moneda)}
                        delayMs={0}
                        ready={arranque}
                      />
                    </div>
                    <div className="mt-2 flex items-center gap-2 whitespace-nowrap text-[15px] font-500 tnum [&>*]:shrink-0">
                      {retActivo != null && (
                        <span
                          className="inline-flex min-w-[6rem] items-center justify-center rounded-md px-2 py-0.5 text-[13px] font-600"
                          style={{
                            background: retUp ? "var(--pos-dim)" : "var(--neg-dim)",
                            color: retUp ? "var(--pos)" : "var(--neg)",
                          }}
                          title="Price change over the period, in the instrument's currency"
                        >
                          {retUp ? "▲" : "▼"}{" "}
                          <CifraAnimada text={signedPct(retActivo)} delayMs={80} ready={arranque} />
                        </span>
                      )}
                      <span
                        className="inline-block min-w-[5.5rem]"
                        style={{ color: retUp ? "var(--pos)" : "var(--neg)" }}
                      >
                        <CifraAnimada text={signedPrecio(cambioActivo, moneda)} delayMs={160} ready={arranque} />
                      </span>
                      <span className="inline-block min-w-[6.5rem] text-text-dim">
                        {hover !== null && activo ? fmtDate(activo.date) : etiqueta(range)}
                      </span>
                    </div>
                  </div>
                  <div className="shrink-0">
                    <RangeTabs range={range} onChange={setRange} exclude={["1D"]} />
                  </div>
                </div>

                {/* Crece hasta llenar la tarjeta (la columna de al lado marca la
                    altura); en movil, 300px. */}
                <div className="mt-4 flex min-h-[300px] flex-1 flex-col">
                  <ScrubChart
                    heightClass="min-h-[300px] flex-1"
                    points={dibujo}
                    color={color}
                    baseline={dibujo[0].value}
                    startLine={bepEnGrafico.linea}
                    startLabel={
                      bepEnGrafico.linea != null ? `BEP ${precioEn(bepEnGrafico.linea, moneda)}` : null
                    }
                    hover={hover}
                    onHover={setHover}
                    revealKey={`${moneda}-${range}`}
                    marcas={marcasDibujo}
                    tooltip={(i) => {
                      const p = dibujo[i];
                      if (!p) return null;
                      const rows: { label: string; value: string; color?: string }[] = [
                        { label: "Price", value: precioEn(p.value, moneda), color },
                      ];
                      if (bep != null) {
                        rows.push({ label: "vs your BEP", value: signedPct((p.value / bep - 1) * 100) });
                      }
                      const m = marcaEn.get(i);
                      if (m?.nCompras) {
                        rows.push({
                          label: m.nCompras > 1 ? `Bought (${m.nCompras})` : "Bought",
                          value: fmt(m.compras),
                          color: "var(--pos)",
                        });
                      }
                      if (m?.nVentas) {
                        rows.push({
                          label: m.nVentas > 1 ? `Sold (${m.nVentas})` : "Sold",
                          value: fmt(m.ventas),
                          color: "var(--neg)",
                        });
                      }
                      return rows;
                    }}
                  />
                </div>

                {(hayCompras || hayVentas || bep != null) && (
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-text-dim">
                    {hayCompras && (
                      <span className="flex items-center gap-1.5">
                        <span
                          className="inline-block h-[9px] w-[9px] rounded-full"
                          style={{ boxShadow: "inset 0 0 0 2px var(--pos)" }}
                        />
                        Buy
                      </span>
                    )}
                    {hayVentas && (
                      <span className="flex items-center gap-1.5">
                        <span
                          className="inline-block h-[9px] w-[9px] rounded-full"
                          style={{ boxShadow: "inset 0 0 0 2px var(--neg)" }}
                        />
                        Sell
                      </span>
                    )}
                    {bep != null && (
                      <span className="flex items-center gap-1.5">
                        <span className="inline-block w-4 border-t border-dashed border-border-strong" />
                        Your BEP {precioEn(bep, moneda)}
                        {bepEnGrafico.fuera === "below" && " · below this range"}
                        {bepEnGrafico.fuera === "above" && " · above this range"}
                      </span>
                    )}
                  </div>
                )}

                {/* El rendimiento de cada rango; pulsar uno lo abre en el grafico. */}
                <div className="mt-4 grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                  {porRango.map(({ r, ret: rr }) => {
                    const activoR = r === range;
                    return (
                      <button
                        key={r}
                        type="button"
                        aria-pressed={activoR}
                        onClick={() => setRange(r)}
                        className="rounded-[var(--radius-sm)] border px-2 py-2 text-center transition-colors duration-[120ms] ease-[var(--ease-work)]"
                        style={{
                          borderColor: activoR ? "var(--border-strong)" : "transparent",
                          background: activoR ? "var(--surface-2)" : "transparent",
                        }}
                      >
                        <div className="text-[11px] font-600 uppercase tracking-[0.1em] text-text-dim">
                          {etiqueta(r)}
                        </div>
                        <div
                          className="mt-0.5 text-[14px] font-600 tnum"
                          style={{
                            color: rr == null ? "var(--text-dim)" : rr >= 0 ? "var(--pos)" : "var(--neg)",
                          }}
                        >
                          {rr == null ? "—" : signedPct(rr)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <p className="py-16 text-center text-[13px] text-text-dim">
                Yahoo Finance has no price history for{" "}
                <span className="font-600 text-text-muted">{pos.yf_symbol ?? ticker}</span> right now.
              </p>
            )}
          </section>

          {/* ---- columna lateral ---- */}
          <div className="flex min-w-0 flex-col gap-5">
            {historico && ultimo && (
              /* Todo con cierres diarios, que es de lo que esta hecho el grafico:
                 el rango de 52 semanas de Yahoo usa maximos y minimos intradia y
                 sale algo mas ancho. Se dice en la cabecera. */
              <Tarjeta
                titulo="Price insights"
                detalle={`${moneda ?? ""} · daily closes`}
                acento="var(--text-muted)"
                index={0}
              >
                {rango52 && (
                  <Rango52
                    min={rango52.min}
                    max={rango52.max}
                    precio={ultimo.value}
                    bep={bep}
                    moneda={moneda}
                  />
                )}
                <div className="mt-3">
                  {ath && (
                    <Dato
                      label="All-time high"
                      value={precioEn(ath.value, moneda)}
                      sub={`${fmtDate(ath.date)}${desdeAth != null && desdeAth < -0.005 ? ` · now ${signedPct(desdeAth)}` : " · at the high"}`}
                    />
                  )}
                  <Dato
                    label="Volatility · 1Y"
                    value={vol1y != null ? `${vol1y.toFixed(1)}%` : "—"}
                    sub="Annualized"
                  />
                  <Dato
                    label="Max drawdown · 1Y"
                    value={dd1y != null ? signedPct(dd1y) : "—"}
                    sub="Peak to trough"
                    color={dd1y != null && dd1y < 0 ? "var(--neg)" : undefined}
                  />
                </div>
              </Tarjeta>
            )}

            <Tarjeta titulo="Your position" detalle={data.accountName} acento="var(--alpha)" index={1}>
              <Dato label="Cost basis" value={fmt(costeVista)} sub="Shares you hold" />
              <Dato
                label="vs your BEP"
                value={signedPct(precioVsBep)}
                // El precio contra tu precio medio, en la moneda del instrumento.
                // El no realizado de arriba va en euros y ademas lleva el cambio
                // de divisa: por eso en USD las dos cifras no coinciden.
                sub={
                  nativa === "EUR"
                    ? "Price change"
                    : enNativa
                      ? `In ${nativa}, without the exchange rate`
                      : "In EUR, with the exchange rate"
                }
                color={precioVsBep == null ? undefined : precioVsBep >= 0 ? "var(--pos)" : "var(--neg)"}
              />
              <Dato
                label="Realized"
                value={fmtSigno(realizadoVista)}
                sub="Shares already sold"
                color={realizadoVista ? (realizadoVista >= 0 ? "var(--pos)" : "var(--neg)") : undefined}
              />
              {primeraCompra && (
                <Dato
                  label="First bought"
                  value={fmtDate(primeraCompra)}
                  sub={tiempo ? `Held ${textoTenencia(tiempo)}` : null}
                />
              )}
              {ops.length > 0 && (
                <Dato
                  label="Orders"
                  value={`${nCompras} ${nCompras === 1 ? "buy" : "buys"}${nVentas ? ` · ${nVentas} ${nVentas === 1 ? "sell" : "sells"}` : ""}`}
                />
              )}
              {/* Solo si reparte o ha repartido: "0,00 al año" en Amazon es ruido. */}
              {data.dividendos &&
                ((data.dividendos.annual_income_eur ?? 0) > 0 || (data.dividendos.paid_total_eur ?? 0) > 0) && (
                <>
                  <Dato
                    label="Dividend income"
                    value={fmt(aVista(data.dividendos.annual_income_eur))}
                    sub="Expected per year"
                    color="var(--alpha)"
                  />
                  <Dato
                    label="Yield on cost"
                    value={
                      data.dividendos.yield_on_cost_pct != null
                        ? `${data.dividendos.yield_on_cost_pct.toFixed(2)}%`
                        : "—"
                    }
                  />
                  {data.dividendos.next_ex_date && (
                    <Dato label="Next ex-date" value={fmtDate(data.dividendos.next_ex_date)} />
                  )}
                </>
              )}
            </Tarjeta>
          </div>
        </div>

        {data.transactions.length > 0 && (
          <Activity transactions={data.transactions} moneda={otra} nombres={{ [ticker]: nombre }} />
        )}
      </div>
    </main>
    </div>
  );
}
