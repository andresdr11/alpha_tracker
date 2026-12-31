"use client";

import { guardarPrivado, usePrivado } from "@/lib/privado";
import { eur, etiquetaInstrumento, fijarPrivado, fmtDate, nombreCorto, signedEur } from "@/lib/calc";
import { useEffect, useMemo, useState, useTransition } from "react";
import { type DashboardData, type Txn } from "@/lib/data";
import AccountTabs from "@/components/AccountTabs";
import AddTransaction from "@/components/AddTransaction";
import SinDatoPorCuenta from "@/components/SinDatoPorCuenta";
import KpiStrip from "@/components/overview/KpiStrip";
import ValuePnlChart from "@/components/overview/ValuePnlChart";
import Distribution from "@/components/overview/Distribution";
import News from "@/components/overview/News";
import PanelTitulo, { type Panel } from "@/components/overview/PanelTitulo";
import PositionsTable from "@/components/overview/PositionsTable";
import Activity from "@/components/overview/Activity";
import PerformanceHero from "@/components/performance/PerformanceHero";
import ReturnsHeatmap from "@/components/performance/ReturnsHeatmap";
import ReturnAttribution from "@/components/performance/ReturnAttribution";
import Income from "@/components/income/Income";
import Planning from "@/components/planning/Planning";
import Contributions from "@/components/planning/Contributions";
import HoyMovil from "@/components/movil/HoyMovil";
import AccountMenu from "@/components/AccountMenu";
import GetStarted from "@/components/GetStarted";
import SyncButton, { type EstadoSync } from "@/components/SyncButton";
import ListaMovil from "@/components/movil/ListaMovil";
import BurbujasMovil from "@/components/movil/BurbujasMovil";
import RetornosMovil from "@/components/movil/RetornosMovil";
import PagadoresMovil from "@/components/movil/PagadoresMovil";
import AportacionesMovil from "@/components/movil/AportacionesMovil";
import PlanMovil from "@/components/movil/PlanMovil";
import { COOKIE_MODO, type Modo } from "@/lib/modo";
import { HojaCarteras, PildoraCartera, nombre as nombreDeCartera } from "@/components/movil/Carteras";
import AccionesRapidas from "@/components/movil/AccionesRapidas";
import HojaInferior from "@/components/movil/HojaInferior";
import TirarParaRefrescar from "@/components/movil/TirarParaRefrescar";
import { BENCHMARKS, type BenchmarkId } from "@/components/performance/BenchmarkPicker";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { hrefCartera } from "@/lib/rutas";
import ReconnectButton from "@/components/ReconnectButton";
import { useLiveQuotes } from "@/lib/useLiveQuotes";
import { useLiveBars } from "@/lib/useLiveBars";
import { useSondeo } from "@/lib/useSondeo";
import {
  type IndiceId,
  type IndicesPayload,
  SIMBOLOS_INDICE,
  indiceAlDia,
} from "@/lib/indices";
import { type Point } from "@/lib/calc";
import { useIndicesGuardados } from "@/lib/useIndicesGuardados";
import { pedirSalida, useArranquePuesto } from "@/lib/arranque";
import { useListo } from "@/lib/useListo";
import { useMontado } from "@/lib/useMontado";
import { type QuotesPayload } from "@/lib/market";
import { buildCurve, periodoReferencia, seriesVivas, sesionesCurva, type BarsPayload } from "@/lib/intraday";
import { cifrasVivas } from "@/lib/cifras";
import { aportacionMedia } from "@/lib/plan";
import { diasEntre, hoyISO } from "@/lib/pagadores";
import { avisoDelDia } from "@/lib/impuestos";
import { type FaseCielo, cielo, horaDe, luzFija } from "@/lib/cielo";
import { usePaisaje } from "@/lib/paisaje";
import CabeceraMovil from "@/components/movil/CabeceraMovil";
import ImpuestosMovil from "@/components/movil/ImpuestosMovil";
import MercadosMovil, { useFase } from "@/components/movil/MercadosMovil";
import TarjetaDelDia, { Flecha } from "@/components/movil/TarjetaDelDia";
import { renovar } from "@/lib/avisos-dispositivo";
import {
  avisoMovimientosPendientes,
  detalleAviso,
  textoAviso,
} from "@/lib/sync-aviso";
import {
  revalue,
  cambioDelDia,
  aCentimos,
  partesDelDia,
  soloRegular,
  marketStatus,
  lastTickAt,
  bolsasCerradasHoy,
  movimientoExtendido,
  posicionesAMostrar,
} from "@/lib/market";
import AvisoFestivo from "@/components/overview/AvisoFestivo";
import TiraMercado, { reservaTira } from "@/components/TiraMercado";
import { useTira } from "@/lib/useTira";
import { type TiraPayload } from "@/lib/tira";
import Sidebar, { NOMBRES_SECCION, type Seccion } from "@/components/Sidebar";
import BotonPaleta from "@/components/BotonPaleta";
import EstadoMercado from "@/components/EstadoMercado";
import { usePaletaContexto, type RegistroPaleta } from "@/components/PaletaProvider";

type Tab = Seccion;

/** El icono de "Sync now" en la paleta (Lucide refresh-cw, ISC). */
const ICONO_SYNC = (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
    <path d="M21 3v5h-5" />
    <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
    <path d="M8 16H3v5" />
  </svg>
);

function lastSyncLabel(iso: string | null): string {
  if (!iso) return "Not synced yet";
  const d = new Date(iso);
  return `Synced ${d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, ${d.toLocaleTimeString(
    "en-GB",
    { hour: "2-digit", minute: "2-digit" },
  )}`;
}

function asOfLabel(iso: string | null): string {
  if (!iso) return "an unknown date";
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

const VERBO: Record<string, string> = { buy: "bought", sell: "sold", div: "dividend", dep: "Deposit", wdw: "Withdrawal" };

/** El ultimo movimiento en una linea: "NVIDIA bought €582.40, 28 Nov". */
function ultimoMovimiento(t: Txn, nombres: Record<string, string>): string {
  const quien = t.ticker ? nombreCorto(nombres[t.ticker]) || etiquetaInstrumento(t.ticker, nombres) : null;
  const que = VERBO[t.type] ?? "movement";
  return `${[quien, que].filter(Boolean).join(" ")} ${eur(Math.abs(t.amount_eur ?? 0))}, ${fmtDate(t.date).replace(/ \d{4}$/, "")}`;
}

export default function Dashboard({
  data,
  initialQuotes = null,
  initialBars = null,
  initialTira = null,
  initialTab,
  initialVerHoy = false,
  initialModo = "value",
  initialPrivado = false,
  recienConectado = false,
}: {
  /** Value o P&L en la vista movil: lo ultimo que se eligio (cookie, ver `lib/modo`). */
  initialModo?: Modo;
  /** Modo privado segun la cookie, para que el primer pintado ya salga tapado. */
  initialPrivado?: boolean;
  /** La seccion con la que abrir (`?section=`, desde la paleta de comandos en otra pagina). */
  initialTab?: Seccion;
  /** Llega del aviso del cierre (`?ver=hoy`): abre la hoja del cambio del dia. */
  initialVerHoy?: boolean;
  /** Los indices de la tira con los que el servidor pinto la pagina (null si no llegaron a tiempo). */
  initialTira?: TiraPayload | null;
  /** Las velas de hoy con las que el servidor pinto la pagina (null si no llegaron a tiempo). */
  initialBars?: BarsPayload | null;
  data: DashboardData;
  /** Los precios con los que el servidor pinto la pagina (null si no llegaron a tiempo). */
  initialQuotes?: QuotesPayload | null;
  /** Acaba de volver del portal del broker: su primer sync se lanza solo. */
  recienConectado?: boolean;
}) {
  // Antes que nada: todo lo que formatee esta pagina lee este valor.
  const privado = usePrivado(initialPrivado);
  fijarPrivado(privado);
  const [tab, setTab] = useState<Tab>(initialTab ?? "overview");
  // En movil no hay pestaña Income (Dividends es una pastilla de Performance): si se
  // llega a ella (un enlace con ?section=income, o la ventana encogida desde
  // escritorio), se cae en Performance.
  useEffect(() => {
    const movil = window.matchMedia("(max-width: 767.98px)");
    const caer = () => {
      if (movil.matches) setTab((t) => (t === "income" ? "performance" : t));
    };
    caer();
    movil.addEventListener("change", caer);
    return () => movil.removeEventListener("change", caer);
  }, []);
  // La seccion con la que se abrio ya esta en el estado: se quita de la URL, o un
  // recargar o compartir el enlace abriria siempre esa aunque ya estes en otra.
  useEffect(() => {
    if (!initialTab) return;
    const u = new URL(window.location.href);
    if (!u.searchParams.has("section")) return;
    u.searchParams.delete("section");
    window.history.replaceState(null, "", `${u.pathname}${u.search}${u.hash}`);
  }, [initialTab]);
  // El cambio de cartera es una transicion de React: la pestaña se marca al
  // instante (AccountTabs) y el contenido se atenua mientras llega el nuevo, en
  // vez de quedarse mudo. Si la pagina ya esta precargada no llega a notarse.
  const [cambiando, cambiarCartera] = useTransition();
  // Sync parado porque SnapTrade va por detras (ver lib/sync-aviso.ts): no hay
  // nada que reconectar, solo esperar.
  const aviso = avisoMovimientosPendientes(data.syncFailure?.message);
  // Picking a position in the donut sends you to its row in the table below.
  // Held here because the two components are siblings.
  const [focusTicker, setFocusTicker] = useState<string | null>(null);
  // La columna de al lado del grafico: el reparto de la cartera o sus noticias.
  const [panel, setPanel] = useState<Panel>("distribution");
  // Vista movil: que hoja inferior esta abierta y como va el sync (lo dice el
  // unico SyncButton montado, que en movil no se ve).
  const [hoja, setHoja] = useState<"carteras" | "indice" | "anadir" | "hoy" | "mercados" | "actividad" | null>(null);
  // Desde el aviso, solo en movil y con la pagina ya montada (la hoja es un portal).
  useEffect(() => {
    if (!initialVerHoy) return;
    const u = new URL(window.location.href);
    u.searchParams.delete("ver");
    window.history.replaceState(null, "", `${u.pathname}${u.search}${u.hash}`);
    if (!window.matchMedia("(max-width: 767.98px)").matches) return;
    const t = setTimeout(() => setHoja("hoy"), 0);
    return () => clearTimeout(t);
  }, [initialVerHoy]);
  // El indice elegido en "vs Index": Performance abre comparando con el.
  const [benchInicial, setBenchInicial] = useState<BenchmarkId>("sp500");
  const [sync, setSync] = useState<EstadoSync>({ estado: "idle", mensaje: null });
  const cerrarHoja = () => setHoja(null);
  // Lo que se abrio desde Home vale para esa visita, no para la siguiente.
  const irASeccion = (s: Seccion) => {
    setAbrir(null);
    setTab(s);
    // En movil cada seccion empieza por arriba: es otra pantalla, no otra pestaña.
    if (window.matchMedia("(max-width: 767.98px)").matches) window.scrollTo(0, 0);
  };
  // Los avisos del movil: que el servidor tenga la direccion de este dispositivo al dia.
  useEffect(() => {
    void renovar();
  }, []);
  // Value o P&L en la vista movil: el titulo de la cabecera lo cambia y se
  // recuerda un año en una cookie, que el servidor lee para pintar ya ese modo.
  const [modo, setModo] = useState<Modo>(initialModo);
  // A que tarjeta lleva la de "lo que toca hoy": la seccion se abre con ella desplegada.
  const [abrir, setAbrir] = useState<"impuestos" | "dividendo" | null>(null);
  const router = useRouter();
  const irACartera = (id: string) => cambiarCartera(() => router.push(hrefCartera(id), { scroll: false }));
  const cambiarModo = () => {
    const nuevo: Modo = modo === "value" ? "pnl" : "value";
    setModo(nuevo);
    document.cookie = `${COOKIE_MODO}=${nuevo}; path=/; max-age=31536000; samesite=lax`;
  };

  // Precios en vivo. Una sola lectura alimenta el total, la tabla y el donut:
  // si cada uno pidiera lo suyo tendriamos tres relojes y tres totales. Con la
  // bolsa abierta lleva encima los ticks al segundo del streamer de Yahoo.
  const quotes = useLiveQuotes(initialQuotes, data.positions);
  // La tira de indices del techo: existe solo con la bolsa abierta. Es dato de mercado,
  // independiente de la cartera, asi que va por su cuenta (no toca `revalue`).
  const { tira, abierta: tiraAbierta, ahora: tiraAhora } = useTira(initialTira);
  // El pistoletazo de salida de TODO lo que se anima al entrar en Overview: la
  // linea del grafico que se dibuja, el donut y las cuentas de las cifras. Hace
  // falta que el dato sea el definitivo (los precios en vivo; con los del sync se
  // contaba hacia un numero que luego cambiaba) Y que la pagina este hidratada
  // (las animaciones de CSS arrancan al pintar el HTML, antes que las cuentas,
  // que son JavaScript). Con los precios puestos por el servidor las dos cosas
  // se cumplen al hidratar; si no llegaron, a los 1,2 s se enseña lo del sync.
  const status = marketStatus(quotes);
  const tickAt = lastTickAt(quotes);
  // Las bolsas de la cartera para el estado del mercado: solo lo que cotiza (un
  // fondo no tiene sesion, tiene liquidativo). El pre-market y el after-hours
  // los dice el propio estado, con la misma `session` que ya usa el resto.
  const tickersBolsa = useMemo(
    () => data.positions.filter((p) => p.kind !== "fund").map((p) => p.ticker),
    [data.positions],
  );
  // Lo que esta pagina ofrece a la paleta de comandos (Ctrl+K) mientras esta
  // montada: cambiar de seccion sin recargar y lanzar un sync. Las carteras y las
  // posiciones las pone la propia paleta (una fuente para toda la app).
  const paleta = useMemo<RegistroPaleta>(
    () => ({
      ocultarSecciones: !!data.primerPaso,
      seccion: { actual: tab, ir: setTab },
      acciones:
        data.primerPaso !== "sin-broker"
          ? [
              {
                id: "sync",
                etiqueta: "Sync now",
                claves: "refresh update",
                icono: ICONO_SYNC,
                // El mismo camino que el boton: SyncButton escucha este evento.
                ejecutar: () => window.dispatchEvent(new Event("alpha:sync-now")),
              },
            ]
          : [],
    }),
    [tab, data.primerPaso],
  );
  usePaletaContexto(paleta);
  /**
   * Se le pasan SIEMPRE las cotizaciones, este el mercado abierto o cerrado.
   *
   * Quien decide que se usa es esto de aqui abajo, y son dos decisiones
   * distintas:
   *
   *   el VALOR      solo se revalora con mercado abierto. Cerrado manda el
   *                 sync: revalorar al ultimo cierre moveria el total unos
   *                 centimos contra la cifra sincronizada sin nada que lo
   *                 explique.
   *   el CAMBIO     sale siempre de las cotizaciones. `price - prevClose` esta
   *                 definido tambien con la sesion cerrada —entonces es el
   *                 movimiento de la ultima sesion completa— y es la unica
   *                 fuente que tienen tanto el KPI como la columna "Day +/-"
   *                 de la tabla. Si el KPI lo sacara de la serie diaria y la
   *                 tabla de las cotizaciones, la columna no sumaria su propia
   *                 cabecera.
   *
   * Un nivel y una variacion no tienen por que venir del mismo sitio; lo que
   * no puede pasar es que el mismo dato venga de dos.
   */
  const live = revalue(data.positions, quotes, data.summary?.cash_eur ?? null);
  const liveNow = status === "live" ? live : { ...live, applied: false };
  /**
   * Las velas de hoy, solo con mercado abierto, y con ellas la curva del 1D.
   *
   * Sale de la MISMA cuenta que el KPI (`unidades x precio`, mismas
   * cotizaciones, mismo `totalEur`), asi que su ultimo punto es el KPI. Ver
   * `buildCurve`. Sin velas, o con una cotizacion de menos, es null y el grafico
   * se queda con lo que dejo el sync.
   */
  /**
   * Las cifras de cabecera, UNA vez. KPI, grafico, Performance, Planning e Income
   * leen este objeto; ninguno suma por su cuenta el desfase del precio. Ver
   * `cifrasVivas` y, para las series diarias, `seriesVivas`.
   */
  const cifras = useMemo(
    () => cifrasVivas(data.summary, liveNow.applied ? liveNow.totalEur : null),
    [data.summary, liveNow.applied, liveNow.totalEur],
  );
  const series = useMemo(
    () =>
      seriesVivas({
        portfolio: data.portfolio,
        pnl: data.pnl,
        twr: data.twr,
        totalEur: cifras.enVivo ? cifras.totalEur : null,
        gainEur: cifras.gainEur,
        tickSec: tickAt,
      }),
    [data.portfolio, data.pnl, data.twr, cifras, tickAt],
  );
  // Planning: desde que dia se proyecta y lo aportado al mes de media, iguales en las dos vistas.
  const hoyPlan = (series.portfolio[series.portfolio.length - 1]?.date ?? hoyISO()).slice(0, 10);
  const mediaAlMes = aportacionMedia(data.monthlyContributions, hoyPlan);
  // Si el servidor no trajo ni precios ni velas, se piden las dos cosas A LA VEZ: no se
  // sabe aun si la bolsa esta abierta, y esperar a los precios para pedir las velas
  // era un viaje mas antes de tener la curva de hoy. Si resulta cerrada, se para.
  const bars = useLiveBars(status === "live" || (quotes === null && initialBars === null), initialBars);
  // El dato definitivo son los precios Y, con la bolsa abierta, las velas de hoy: con
  // los precios solos el 1D pintaba las velas guardadas del sync, luego esas mas el
  // punto de ahora y por ultimo la curva de hoy, tres formas en un par de segundos
  // al abrir la app (cuando el servidor no llega a traerlo todo en su tope). Ahora
  // la linea y las cifras esperan a tenerlo todo, con un tope de 2,5 s.
  const listo = useListo(quotes !== null && (status !== "live" || bars !== null), 2500);
  const montado = useMontado();
  // En movil, ademas, cuando el logo de arranque se aparta: ni antes de que termine de
  // dibujarse ni con las cifras contando tapadas (lib/arranque.ts).
  const logoPuesto = useArranquePuesto();
  useEffect(() => {
    if (listo) pedirSalida();
  }, [listo]);
  const arranque = listo && montado && !logoPuesto;
  /**
   * Los indices de comparacion, puestos al dia con sus cierres de Yahoo.
   *
   * La cartera llega hasta AHORA (`seriesVivas`) y el indice solo hasta el
   * ultimo sync: comparar las dos puntas era restar la cartera de hoy al S&P de
   * hace dias (ver `lib/indices.ts`). Se piden siempre, no solo con mercado
   * abierto: con la sesion cerrada dicen hasta que dia se conoce el indice, que
   * es lo que distingue un festivo en NY (su valor es el ultimo cierre) de un
   * dato que aun no ha llegado. Cada minuto en sesion, cada diez fuera.
   */
  const lecturaIndices = useSondeo<IndicesPayload>(
    "/api/indices",
    true,
    status === "live" ? 60_000 : 600_000,
  );
  // El historico, despues de pintar: solo lo usan Performance y "vs Index".
  const guardados = useIndicesGuardados(arranque, data.lastSync);
  const indices = useMemo(() => {
    const out = {} as Record<IndiceId, { serie: Point[]; hasta: string | null }>;
    for (const id of Object.keys(SIMBOLOS_INDICE) as IndiceId[]) {
      out[id] = indiceAlDia(
        guardados[id] ?? [],
        lecturaIndices?.barras[id],
        lecturaIndices?.fetchedAt ?? null,
      );
    }
    return out;
  }, [guardados, lecturaIndices]);
  /**
   * Lo que ha movido la cartera el pre-market o el after-hours. El grafico de 1D
   * dibuja SOLO la sesion regular (toda real, siempre limpia) y esto sale aparte,
   * como una etiqueta junto al numero. El numero grande y el Today lo incluyen.
   */
  const extMov = useMemo(
    () => (liveNow.applied ? movimientoExtendido(data.positions, quotes) : null),
    [liveNow.applied, data.positions, quotes],
  );
  const curve = useMemo(
    () =>
      liveNow.applied
        ? buildCurve({
            positions: data.positions,
            quotes,
            bars,
            cashEur: data.summary?.cash_eur ?? null,
            totalEur: (liveNow.totalEur ?? 0) - (extMov?.eur ?? 0),
            sinExtendido: true,
          })
        : null,
    [liveNow.applied, liveNow.totalEur, extMov, data.positions, data.summary?.cash_eur, quotes, bars],
  );
  /**
   * La curva de la vista MOVIL: la misma cuenta, pero dibuja tambien el pre-market,
   * el after-hours y el after-hours de la sesion anterior, cada sesion iluminable.
   * Su ultimo punto es el total del KPI TAL CUAL (con lo extendido incluido), asi
   * que no se le resta ni se le suma nada. El escritorio sigue con `curve`.
   */
  const curveMovil = useMemo(
    () =>
      liveNow.applied
        ? buildCurve({
            positions: data.positions,
            quotes,
            bars,
            cashEur: data.summary?.cash_eur ?? null,
            totalEur: liveNow.totalEur ?? 0,
            conExtendido: true,
          })
        : null,
    [liveNow.applied, liveNow.totalEur, data.positions, data.summary?.cash_eur, quotes, bars],
  );
  const sesionesMovil = useMemo(
    () => (curveMovil ? sesionesCurva(curveMovil, periodoReferencia(data.positions, quotes, bars)) : null),
    [curveMovil, data.positions, quotes, bars],
  );
  // Movil: la linea de 1D se dibuja UNA vez, con la curva de hoy. Si con la bolsa abierta
  // aun no ha llegado (Yahoo tarda), se espera antes que pintar las velas guardadas del
  // sync y redibujar con otra forma. Tope de 6 s: pasado, se enseña lo que haya.
  const curvaMovilLista = useListo(curveMovil !== null || status !== "live", 6000);
  /**
   * Las posiciones siguen la MISMA regla que el total del KPI.
   *
   * Antes usaban `live` a secas, o sea que con la bolsa cerrada la tabla y el
   * donut quedaban valorados al ultimo cierre de Yahoo mientras el KPI y el
   * grafico seguian en la cifra del sync: 14.133,48 arriba y 14.272 en el
   * donut, en la misma pantalla. Cerrado es cerrado: manda el sync.
   *
   * Pero la columna "Day +/-" SI sale de las cotizaciones aunque este cerrado
   * (price - prevClose es el movimiento de la ultima sesion), asi que de `live`
   * se toman solo esos tres campos y el valor, el P&L y el peso se quedan como
   * los dejo el sync.
   */
  const positions = posicionesAMostrar(data.positions, live, status);
  // El nombre de cada instrumento, abierto o cerrado (la atribucion los tiene
  // todos), para nombrar por su nombre lo que solo tiene ISIN: los fondos.
  const nombresInstrumentos = useMemo(() => {
    const out: Record<string, string> = {};
    for (const x of [...data.pnlBreakdown, ...data.positions]) {
      if (x.description) out[x.ticker] = x.description;
    }
    return out;
  }, [data.pnlBreakdown, data.positions]);

  /**
   * El cambio del dia, calculado UNA vez.
   *
   * Lo tenian el KPI y el grafico por separado y no median lo mismo. El KPI
   * usaba el `prevClose` de cada cotizacion —el cierre de ayer, que es lo que
   * ensena cualquier broker— y el grafico media desde la PRIMERA VELA de la
   * ventana, que es la apertura de hoy. Entre las dos se pierde el hueco
   * nocturno, que en acciones americanas suele ser la mayor parte del dia:
   * salia 3,49% arriba y 3,27% en el grafico.
   *
   * `base` es el cierre anterior, y viaja con la cifra para que quien dibuje
   * pueda medir cualquier punto contra ella sin recalcular nada.
   *
   * Con mercado cerrado no hay tick, asi que se cae a la serie diaria: el
   * ultimo punto menos el anterior. Es el mismo concepto —cierre contra cierre
   * anterior— con la unica fuente que queda.
   */
  /**
   * Bolsas de esta cartera que hoy no abren (festivo): explican los ceros de
   * "Day +/-". Mismo dato que los produce; ver `bolsasCerradasHoy`. En el orden
   * de la tabla, que es por peso. "Ahora" es el instante en que se leyeron las
   * cotizaciones (`fetchedAt`): el mismo en el servidor y en el navegador, y el
   * momento del que habla el dato.
   */
  const cerradasHoy = useMemo(
    () =>
      quotes
        ? bolsasCerradasHoy(quotes, data.positions.map((p) => p.ticker), quotes.fetchedAt)
        : [],
    [quotes, data.positions],
  );

  const dayChange = useMemo(() => {
    const n = data.portfolio.length;
    // `live`, no `liveNow`: el cambio del dia no depende de que la sesion este
    // abierta. Ver el comentario de arriba.
    if (live.applied && live.dayEur != null && live.totalEur != null) {
      return cambioDelDia(live.totalEur, live.dayEur);
    }
    if (n >= 2) {
      const base = data.portfolio[n - 2].value;
      const eur = data.portfolio[n - 1].value - base;
      return { eur, base, pct: base > 0 ? (eur / base) * 100 : null };
    }
    return { eur: null, base: null, pct: null };
  }, [live, data.portfolio]);

  /* De donde sale ese cambio (hoja de la vista movil). Las mismas filas de `live`: suman
     `dayChange`. En after-hours esa cifra es solo lo de despues del cierre, y la hoja
     ofrece ademas la sesion, que es la que cuenta el aviso de las 22:15. */
  const hoy = useMemo(() => {
    const vista = (v: typeof live, q: typeof quotes) => {
      if (!v.applied || v.dayEur == null || v.totalEur == null || !q) return null;
      const partes = aCentimos(partesDelDia(v.positions, q), v.dayEur);
      const at = Math.max(...v.positions.map((p) => q.quotes[p.ticker]?.at ?? 0));
      return partes.length ? { ...cambioDelDia(v.totalEur, v.dayEur), partes, at } : null;
    };
    const ahora = vista(live, quotes);
    const regular = soloRegular(quotes);
    const sesion = regular && vista(revalue(data.positions, regular, data.summary?.cash_eur ?? null), regular);
    return ahora && { ahora, sesion };
  }, [live, quotes, data.positions, data.summary]);

  /* Three states, not two. A pipeline that cannot run at all is not the same as
     one running on last-known positions with live prices, and neither should look
     like everything being fine. Null when all is well: then the header shows the
     market status (desktop) or nothing (mobile). */
  const avisoEstado = aviso ? (
            /* Esperar no es fallar. Ambar, no rojo: el sync se niega a publicar
               a proposito (el efectivo ya esta en el broker y su movimiento no;
               enseñarlo asi seria una ganancia que no existe) y lo que se ve es
               el ultimo sync bueno. Dice QUE broker y CUANTO, y que se arregla
               solo — sin eso solo se lee "Sync failing" y parece una averia. */
            <div
              className="order-last flex w-full items-center justify-end gap-2 text-[12px] sm:order-none sm:w-auto sm:justify-start"
              style={{ color: "var(--alpha)" }}
              title={detalleAviso(aviso)}
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: "var(--alpha)" }} />
              {textoAviso(aviso)}
              <span className="text-text-dim">
                · Not reported by SnapTrade yet · Showing your portfolio as of{" "}
                {lastSyncLabel(data.lastSync).replace("Synced ", "")}
              </span>
            </div>
          ) : data.syncFailure ? (
            <div
              className="order-last flex w-full items-center justify-end gap-2 text-[12px] sm:order-none sm:w-auto sm:justify-start"
              style={{ color: "var(--neg)" }}
              title={data.syncFailure.message ?? undefined}
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: "var(--neg)" }} />
              Sync failing since{" "}
              {new Date(data.syncFailure.at).toLocaleDateString("en-GB", {
                day: "numeric",
                month: "short",
              })}
              <span className="text-text-dim">· data from {lastSyncLabel(data.lastSync).replace("Synced ", "")}</span>
            </div>
          ) : data.summary?.stale_reason ? (
            /* Prices are live; units, cash and movements are not. Amber, not
               red — nothing is wrong with what is on screen, part of it is
               just older than the rest, and it says which part. */
            <div
              className="order-last flex w-full items-center justify-end gap-2 text-[12px] sm:order-none sm:w-auto sm:justify-start"
              style={{ color: "var(--alpha)" }}
              title={data.summary.stale_reason}
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: "var(--alpha)" }} />
              Positions as of {asOfLabel(data.summary.positions_as_of)}
              <span className="text-text-dim">
                {status === "live" ? "· prices live" : "· market closed"}
              </span>
            </div>
          ) : null;

  // ---- vista movil (decision 0013): el cielo y lo que toca hoy ----
  const actual = data.accounts.find((a) => a.account_id === data.accountId);
  const nombreCartera = actual && !actual.is_aggregate ? nombreDeCartera(actual) : null;
  const { fase, estados } = useFase(quotes, tickersBolsa);
  const [cieloElegido, setCieloElegido] = useState<FaseCielo | null>(null);
  const faseVista = cieloElegido ?? fase;
  usePaisaje(
    tab === "performance" || tab === "income"
      ? luzFija("#8d97ff", "#4a2ff0", { giro: 0.3 })
      : tab === "planning"
        ? luzFija("#ffb84d", "#ff5a1f")
        : cielo(faseVista ? horaDe(faseVista) : 0.55),
    `${tab}-${faseVista}`,
  );
  // El dia de quien mira, y solo con la pagina montada: el servidor vive en UTC.
  const hoyLocal = montado ? hoyISO() : hoyPlan;
  const delDia = useMemo(() => {
    const proximo = data.dividends.schedule
      .filter((d) => d.ex_date && d.ex_date >= hoyLocal)
      .map((d) => ({ ticker: d.ticker, fecha: d.ex_date!, eur: d.estimated_eur, dias: diasEntre(hoyLocal, d.ex_date!) }))
      .sort((a, b) => a.dias - b.dias)[0];
    return avisoDelDia({ hoy: hoyLocal, ejercicio: data.taxYears?.[0] ?? null, proximo: proximo ?? null });
  }, [data.dividends.schedule, data.taxYears, hoyLocal]);

  // Los movimientos solo se apuntan a mano en MyInvestor; en el resto los trae el broker.
  const esManual = data.accounts.find((a) => a.account_id === data.accountId)?.broker === "MYINVESTOR";
  const cuentaManual = data.accounts.find((a) => a.broker === "MYINVESTOR");

  // Las mismas entradas para el grafico de escritorio y el de movil: cada uno se
  // pinta a su manera, las cifras se calculan igual dentro de `ValuePnlChart`.
  const grafico = {
    privado,
    onPrivado: () => guardarPrivado(!privado),
    /* Las series diarias ya llevan el punto de ahora (`seriesVivas`), las mismas
       que usan Performance y el mapa de calor. */
    portfolio: series.portfolio,
    pnl: series.pnl,
    twr: series.twr,
    allTimeGainEur: cifras.gainEur,
    intraday: data.intraday,
    /* El mismo objeto que el KPI y el donut. Tres componentes pidiendo cada uno
       lo suyo mostrarian tres totales. */
    live: liveNow.applied && liveNow.totalEur != null ? { totalEur: liveNow.totalEur } : null,
    /* El mismo objeto que el KPI: en 1D el grafico ensena esta cifra, no una
       derivada de la primera vela de la ventana. */
    dayChange,
    liveCurve: curve,
    premarket: extMov
      ? {
          eur: extMov.eur,
          fase: extMov.fase,
          pct: dayChange.base ? (extMov.eur / dayChange.base) * 100 : null,
        }
      : null,
    liveAt: tickAt,
    ready: arranque,
    accountId: data.accountId,
  };

  return (
    <div {...reservaTira(tiraAbierta, "flex min-h-dvh")}>
      <TiraMercado tira={tira} abierta={tiraAbierta} ahora={tiraAhora} />
      {/* Navegacion a la izquierda (abajo en movil). Sin cartera todavia no hay
          secciones que recorrer. */}
      {!data.primerPaso && <Sidebar seccion={tab} onSeccion={irASeccion} />}
    <main className="min-w-0 flex-1 px-4 pb-24 pt-5 md:px-8 md:pb-8">
      <div className="mx-auto w-full max-w-[1800px]">
      {/* Top bar */}
      {/* Titulo, carteras y controles en UNA linea (en movil las carteras bajan a
          la suya): las carteras en su propia fila gastaban ~70px de la primera
          pantalla, que ahora son del grafico. */}
      {!data.primerPaso && (
        /* Cabecera de la vista movil: la cuenta, el titulo (en Home, el interruptor Value /
           P&L) y las carteras. Se queda arriba al desplazar. */
        <>
          <CabeceraMovil
            izquierda={
              <AccountMenu
                seccion={tab}
                accountId={data.accountId}
                lastSync={data.lastSync}
                movil={{ sync: montado ? lastSyncLabel(data.lastSync) : null, privado, onPrivado: () => guardarPrivado(!privado) }}
              />
            }
            titulo={
              tab === "overview" ? (
                <button
                  type="button"
                  onClick={cambiarModo}
                  className="m-titulo m-vidrio"
                  aria-label={modo === "value" ? "Portfolio value. Switch to profit and loss" : "Profit and loss. Switch to portfolio value"}
                >
                  {modo === "value" ? "Portfolio value" : "Profit & loss"}
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M7 4v14M7 18l-3-3M7 18l3-3M17 20V6M17 6l-3 3M17 6l3 3" />
                  </svg>
                </button>
              ) : (
                <h1 className="m-titulo m-vidrio">{NOMBRES_SECCION[tab]}</h1>
              )
            }
            cifra={tab === "performance" || (tab === "overview" && modo === "pnl") ? signedEur(cifras.gainEur) : eur(cifras.totalEur)}
            derecha={
              data.accounts.length > 2 ? (
                <PildoraCartera
                  accounts={data.accounts}
                  activeId={data.accountId}
                  abierta={hoja === "carteras"}
                  onAbrir={() => setHoja("carteras")}
                />
              ) : (
                <span className="w-11" />
              )
            }
          />
          {avisoEstado && (
            <div className="m-aviso text-[12px] md:hidden">
              {avisoEstado}
              {(data.summary?.stale_reason || data.syncFailure) && !aviso && <ReconnectButton compact />}
            </div>
          )}
        </>
      )}
      <header
        className={`mb-4 flex flex-wrap items-center gap-x-6 gap-y-3${data.primerPaso ? "" : " max-md:hidden"}`}
      >
        {!data.primerPaso && (
          /* En escritorio el logo vive en la barra lateral: aqui va el nombre de
             la seccion, como getquin. En movil se queda el logo. */
          <h1 className="hidden font-display text-[26px] font-600 text-text md:block">
            {NOMBRES_SECCION[tab]}
          </h1>
        )}
        {/* La marca: sin cartera todavia, y en movil cuando solo hay una (con
            varias, ese sitio es la pildora que las cambia). */}
        <div
          className={`flex items-center gap-2.5${
            data.primerPaso ? "" : data.accounts.length > 2 ? " hidden" : " md:hidden"
          }`}
        >
          <span
            className="grid h-8 w-8 place-items-center rounded-lg font-display text-[15px] font-700"
            style={{ background: "var(--alpha-dim)", color: "var(--alpha)" }}
          >
            α
          </span>
          <span className="font-display text-[17px] font-600 tracking-tight text-text">
            Alpha Tracker
          </span>
        </div>
        {!data.primerPaso && (
          <AccountTabs
            accounts={data.accounts}
            activeId={data.accountId}
            startTransition={cambiarCartera}
            className="max-md:hidden md:order-none md:w-auto md:flex-1"
          />
        )}
        {/* Envuelve en movil: el indicador de frescura baja a su propia linea
            en vez de esconderse. Estaba en `hidden sm:flex`, o sea que en el
            aparato donde mas se mira la app no habia forma de saber si el dato
            estaba fresco — lo contrario de para lo que se construyo. */}
        <div className="ml-auto flex flex-wrap items-center justify-end gap-x-3 gap-y-2 max-md:contents">
          {/* La paleta de comandos (Ctrl+K). Sin cartera todavia no hay nada que buscar. */}
          {!data.primerPaso && <BotonPaleta className="max-md:ml-auto" />}
          {/* Three states, not two. A pipeline that cannot run at all is not
              the same as one running on last-known positions with live prices,
              and neither should look like everything being fine. */}
          {avisoEstado ?? (
            /* El estado del mercado: que bolsa esta abierta y cuanto falta para
               que cierre o abra (EstadoMercado). El punto solo late cuando hay
               mercado abierto Y estamos revalorando de verdad: latir con la
               bolsa cerrada seria insinuar un movimiento que no existe — el
               mismo pecado que dar por bueno un precio de hace veinte dias. */
            <EstadoMercado
              quotes={quotes}
              tickers={tickersBolsa}
              activo={status === "live" && liveNow.applied}
              tickAt={tickAt}
              sincronizado={lastSyncLabel(data.lastSync)}
              className="order-last flex w-full items-center justify-end sm:order-none sm:w-auto sm:justify-start"
            />
          )}
          {/* Only when there is something to reconnect. A control that is
              always present for a thing that is rarely needed is clutter. */}
          {(data.summary?.stale_reason || data.syncFailure) && !aviso && <ReconnectButton />}
          {/* Sin broker conectado no hay nada que sincronizar, y el boton
              se AUTO-dispara al abrir: dejarlo puesto hacia que el primer
              gesto de alguien recien registrado fuera lanzar un sync que el
              propio workflow rechaza, y quedarse mirando un "Starting…" que
              acaba en rojo. */}
          {data.primerPaso !== "sin-broker" && (
            /* En movil el boton no se ve (lo hace la fila de acciones), pero
               sigue montado: es el unico que sincroniza. */
            <div className="max-md:hidden md:contents">
              <SyncButton lastSync={data.lastSync} onEstado={setSync} />
            </div>
          )}
          <AccountMenu
            seccion={tab}
            accountId={data.accountId}
            lastSync={data.lastSync}
          />
        </div>
      </header>

      {/* Tabs */}
            {/* La cartera manda sobre las cuatro secciones, asi que va encima de
          ellas. Ver AccountTabs para por que no reutiliza ninguno de los dos
          tratamientos de pestana que ya existian. */}
      {/* Quien no tiene cartera todavia no necesita pestañas de cuentas ni
          KPIs a cero: necesita saber que hacer. El marco se queda —logo y
          menu— para que no pierda la salida. */}
      {data.primerPaso ? (
        <GetStarted
          estado={data.primerPaso}
          mensajeFallo={data.syncFailure?.message ?? null}
          recienConectado={recienConectado}
        />
      ) : (
        <>


      <div
        aria-busy={cambiando}
        style={{
          opacity: cambiando ? 0.45 : 1,
          pointerEvents: cambiando ? "none" : undefined,
          transition: "opacity 160ms var(--ease-work)",
        }}
      >
      {tab === "overview" && (
        <div className={`flex flex-col gap-5${arranque ? "" : " pre-arranque"}`}>
          <div className="empty:hidden max-md:-order-3">
            <AvisoFestivo bolsas={cerradasHoy} />
          </div>
          <div className="flex flex-col gap-[18px] max-md:-order-2 md:hidden">
            <ValuePnlChart
              {...grafico}
              liveCurve={curveMovil}
              extendidoEnCurva
              esperaCurva={!curvaMovilLista}
              sesiones={sesionesMovil}
              variante="movil"
              modo={modo}
              onHoy={hoy ? () => setHoja("hoy") : undefined}
              heroe={{
                nombre: nombreCartera ?? "All portfolios",
                indice: Math.max(0, data.accounts.findIndex((a) => a.account_id === data.accountId)),
                total: data.accounts.length > 2 ? data.accounts.length : 1,
                onIr: (i) => irACartera(data.accounts[i].account_id),
                onAsomar: () => data.accounts.forEach((a) => router.prefetch(hrefCartera(a.account_id))),
                fase,
                onMercados: () => setHoja("mercados"),
              }}
            />
            <AccionesRapidas
              onAnadir={() =>
                esManual ? window.dispatchEvent(new Event("alpha:add-transaction")) : setHoja("anadir")
              }
              onCarteras={data.accounts.length > 2 ? () => setHoja("carteras") : null}
              onIndice={() => setHoja("indice")}
              sync={sync}
              puedeSincronizar={data.primerPaso !== "sin-broker"}
            />
          </div>
          {/* Orion: .overview-top { grid-template-columns: 1fr 360px; height:
              clamp(...) }. Los dos detalles importan y son la razon de que el
              suyo no se moviera nunca:

              - Columna derecha en PIXELES. `1.5fr 1fr` implica
                `minmax(auto, 1.5fr)`, y ese `auto` deja que el contenido
                empuje: al pasar de Value a P&L cambia el ancho de la cifra y
                con el la proporcion. 360px no lo puede mover nada.
              - Altura EXPLICITA en la fila. Sin ella la manda el contenido de
                la tarjeta mas alta, que es justo lo que hemos estado
                persiguiendo. 455px es el techo de su clamp. */}
          {/* La altura es la de la ventana menos la cabecera (unos 130px) y
              ~210px mas para que ASOME la tabla de posiciones (encabezado y primeras
              filas) en la primera pantalla: grafico y donut caben enteros, como en
              getquin, con un minimo para ventanas bajas y un techo para monitores
              altos. Los KPIs de arriba se fueron a Performance por esto. */}
          {/* Las columnas dependen del ancho del CONTENIDO (consulta de contenedor),
              no de la ventana: con el menu desplegado el contenido es 150px mas
              estrecho y a 1024px el grafico y el donut salian iguales (360 y 360).
              El donut es como mucho un 34% (320-400px) y el grafico el resto:
              siempre mas ancho. */}
          {/* En movil, el reparto en burbujas (la fila de grafico y reparto es de escritorio). */}
          <div className="md:hidden">
            <BurbujasMovil
              key={`burbujas-${data.accountId}`}
              positions={positions}
              logos={data.logos}
              cashEur={data.summary?.cash_eur ?? null}
              accountId={data.accountId}
            />
          </div>
          <div className="@container max-md:hidden">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-5 @min-[860px]:h-[clamp(396px,calc(100dvh-440px),620px)] @min-[860px]:grid-cols-[minmax(0,1fr)_clamp(320px,34%,400px)]">
            <ValuePnlChart {...grafico} />
            {panel === "news" ? (
              <News
                positions={data.positions}
                logos={data.logos}
                titulo={<PanelTitulo value={panel} onChange={setPanel} />}
                hoy={Object.fromEntries(positions.map((p) => [p.ticker, p.day_pct ?? null]))}
              />
            ) : (
              <Distribution
                key={`donut-${data.accountId}`}
                positions={positions}
                logos={data.logos}
                cashEur={data.summary?.cash_eur ?? null}
                onPickPosition={setFocusTicker}
                titulo={<PanelTitulo value={panel} onChange={setPanel} />}
              />
            )}
          </div>
          </div>
          {/* En movil, la lista propia justo tras las acciones; la tabla es de escritorio. */}
          <div className="flex flex-col gap-3 max-md:-order-1 md:hidden">
            <ListaMovil
              key={`lista-${data.accountId}`}
              positions={positions}
              logos={data.logos}
              accountId={data.accountId}
              cashEur={data.summary?.cash_eur ?? null}
            />
            {delDia && (
              <TarjetaDelDia
                aviso={delDia}
                nombre={delDia.tipo === "dividendo" ? nombreCorto(nombresInstrumentos[delDia.ticker]) || delDia.ticker : ""}
                onAbrir={() => {
                  setAbrir(delDia.tipo);
                  setTab(delDia.tipo === "impuestos" ? "planning" : "performance");
                }}
              />
            )}
          </div>
          <div className="max-md:hidden">
          <PositionsTable
            key={`tabla-${data.accountId}`}
            positions={positions}
            logos={data.logos}
            accountId={data.accountId}
            focusTicker={focusTicker}
            onFocusHandled={() => setFocusTicker(null)}
            accion={
              // Solo donde los movimientos los apunta una persona: en DEGIRO e
              // IBKR los trae el broker y teclearlos seria falsear lo que dice.
              data.accounts.find((a) => a.account_id === data.accountId)?.broker === "MYINVESTOR" ? (
                <AddTransaction key={data.accountId} accountId={data.accountId} positions={data.positions} />
              ) : null
            }
          />
          </div>
          <div className="max-md:hidden">
            <Activity transactions={data.transactions} nombres={nombresInstrumentos} />
          </div>
          {data.transactions.length > 0 && (
            <button type="button" className="m-tarjeta m-enlace md:hidden" aria-haspopup="dialog" onClick={() => setHoja("actividad")}>
              <span className="min-w-0 flex-1 text-left">
                Activity
                <small className="truncate">{ultimoMovimiento(data.transactions[0], nombresInstrumentos)}</small>
              </span>
              <Flecha />
            </button>
          )}
        </div>
      )}

      {tab === "performance" && (
        <div className="flex flex-col gap-5">
          {/* Las cifras de beneficio, que en Overview se comian la primera pantalla.
              El valor y el cambio del dia ya los dice el grafico de Overview, y el
              efectivo es un trozo del donut. */}
          <div className="max-md:hidden">
            <KpiStrip key={`kpi-${data.accountId}`} summary={data.summary} cifras={cifras} ready={arranque} />
          </div>
          {/* En movil, la tarjeta del rendimiento y pegadas debajo dos plegables: los
              meses y la atribucion. Las cifras del KpiStrip no salen en movil. */}
          <div className="flex flex-col gap-3 md:hidden">
            <PerformanceHero
              variante="movil"
              cartera={nombreCartera}
              benchInicial={benchInicial}
              twr={series.twr}
              portfolio={series.portfolio}
              indices={indices}
              liveDay={series.liveDay}
            />
            <ReturnAttribution
              key={`horizonte-${data.accountId}`}
              variante="horizonte"
              summary={data.summary}
              cifras={cifras}
              positions={positions}
              breakdown={data.pnlBreakdown}
              logos={data.logos}
              accountId={data.accountId}
            />
            <RetornosMovil
              key={`retornos-${data.accountId}`}
              portfolio={series.portfolio}
              pnl={series.pnl}
              twr={series.twr}
            />
            <ReturnAttribution
              key={`atrib-${data.accountId}`}
              variante="movil"
              summary={data.summary}
              cifras={cifras}
              positions={positions}
              breakdown={data.pnlBreakdown}
              logos={data.logos}
              accountId={data.accountId}
            />
            <PagadoresMovil
              key={`dividendos-${data.accountId}`}
              summary={data.summary}
              dividends={data.dividends}
              transactions={data.transactions}
              logos={data.logos}
              sinDesglose={data.sinDatoPorCuenta.includes("dividends")}
              abrirAl={abrir === "dividendo"}
            />
          </div>
          <div className="max-md:hidden">
          <PerformanceHero
            benchInicial={benchInicial}
            twr={series.twr}
            portfolio={series.portfolio}
            indices={indices}
            liveDay={series.liveDay}
          />
          </div>
          <div className="max-md:hidden">
            <ReturnsHeatmap portfolio={series.portfolio} pnl={series.pnl} twr={series.twr} />
          </div>
          <div className="max-md:hidden">
          <ReturnAttribution
            summary={data.summary}
            cifras={cifras}
            positions={positions}
            breakdown={data.pnlBreakdown}
            logos={data.logos}
            accountId={data.accountId}
          />
          </div>
        </div>
      )}

      {/* En movil no hay pestaña Income: Dividends es una pastilla de Performance. */}
      {tab === "income" && (
        <div className="max-md:hidden">
        {(data.sinDatoPorCuenta.includes("dividends") ? (
          /* Con una cartera concreta elegida no se enseñan los dividendos de
             otra: el motor aun no los desglosa por cuenta y un cero mudo no
             distinguiria "no ha cobrado ninguno" de "no lo calculamos". */
          /* Dos mensajes distintos porque son dos situaciones distintas, y
             confundirlas es justo lo que hay que evitar:

             - Si el total de dividendos de esta cartera es CERO, eso es un
               dato: el motor lo calcula por cuenta y sabe que no ha cobrado
               ninguno. Se dice tal cual.
             - Si ha cobrado pero el detalle (calendario, yield-on-cost) sigue
               siendo del conjunto, entonces sí falta el cálculo, y enseñarlo
               sería mostrar el de otra cartera bajo este nombre. */
          (data.summary?.dividendos_eur ?? 0) === 0 ? (
            <SinDatoPorCuenta
              titulo="Sin dividendos todavía"
              detalle="Ninguna posición de esta cartera ha repartido dividendo. No es un dato que falte: es cero."
              cuenta={
                data.accounts.find((a) => a.account_id === data.accountId)?.display_name ??
                "esta cartera"
              }
            />
          ) : (
            <SinDatoPorCuenta
              titulo="El detalle de dividendos aún no se desglosa por cartera"
              detalle="El total sí es de esta cuenta, pero el calendario y el yield-on-cost se calculan sobre el conjunto. Enseñarlos aquí sería mostrarte los de otra cartera bajo este nombre."
              cuenta={
                data.accounts.find((a) => a.account_id === data.accountId)?.display_name ??
                "esta cartera"
              }
            />
          )
        ) : (
          <Income summary={data.summary} dividends={data.dividends} mktValueEur={cifras.mktEur} />
        ))}
        </div>
      )}

      {tab === "planning" && (
        <div className="flex flex-col gap-5">
          <div className="md:hidden">
            <PlanMovil
              key={`plan-${data.accountId}`}
              accountId={data.accountId}
              cartera={nombreCartera}
              valor={cifras.totalEur ?? 0}
              media={mediaAlMes}
              serie={series.portfolio}
              hoy={hoyPlan}
            />
          </div>
          <div className="max-md:hidden">
            <Planning startValue={cifras.totalEur ?? 0} avgMonthly={mediaAlMes} />
          </div>
          {/* Dos vistas del mismo dato, una por ancho; ninguna escribe ni pide nada. */}
          <div className="flex flex-col gap-3 md:hidden">
            {data.taxYears && (
            <ImpuestosMovil
              ejercicio={data.taxYears[0] ?? null}
              anteriores={data.taxYears.slice(1)}
              logos={data.logos}
              hoy={hoyLocal}
              deUnaCuenta={nombreCartera !== null}
              abrirAl={abrir === "impuestos"}
            />
            )}
            <AportacionesMovil key={`aportaciones-${data.accountId}`} transactions={data.transactions} hoy={hoyPlan} />
          </div>
          <div className="max-md:hidden">
            <Contributions transactions={data.transactions} />
          </div>
        </div>
      )}
      </div>
        </>
      )}
      </div>
    </main>
      <TirarParaRefrescar />
      <HoyMovil abierta={hoja === "hoy"} onCerrar={cerrarHoja} hoy={hoy} fase={extMov?.fase ?? null} desdeAviso={initialVerHoy} />
      <MercadosMovil
        abierta={hoja === "mercados"}
        onCerrar={cerrarHoja}
        fase={fase}
        estados={estados}
        tira={tira}
        cielo={cieloElegido ?? fase}
        onCielo={(f) => {
          setCieloElegido(f);
          cerrarHoja();
          window.scrollTo(0, 0);
        }}
      />
      <HojaInferior abierta={hoja === "actividad"} onCerrar={cerrarHoja} titulo="Activity" alta>
        <Activity transactions={data.transactions} nombres={nombresInstrumentos} enHoja />
      </HojaInferior>
      <HojaInferior abierta={hoja === "indice"} onCerrar={cerrarHoja} titulo="Compare with">
        {BENCHMARKS.map((b) => (
          <button
            key={b.id}
            type="button"
            className="m-fila text-[16px] font-600"
            onClick={() => {
              setBenchInicial(b.id);
              cerrarHoja();
              setTab("performance");
              window.scrollTo(0, 0);
            }}
          >
            {b.name}
          </button>
        ))}
      </HojaInferior>
      <HojaInferior abierta={hoja === "anadir"} onCerrar={cerrarHoja} titulo="Add transaction">
        <p className="pb-3 text-[15px] leading-relaxed text-text-muted">
          DEGIRO and IBKR movements arrive with each sync. Only MyInvestor movements are typed by hand.
        </p>
        {cuentaManual && (
          <Link
            href={hrefCartera(cuentaManual.account_id)}
            scroll={false}
            onClick={cerrarHoja}
            className="m-primario"
          >
            Switch to {cuentaManual.display_name ?? "MyInvestor"}
          </Link>
        )}
      </HojaInferior>
      {!data.primerPaso && (
        <HojaCarteras
          accounts={data.accounts}
          activeId={data.accountId}
          abierta={hoja === "carteras"}
          onCerrar={cerrarHoja}
          startTransition={cambiarCartera}
          valorEur={cifras.totalEur}
        />
      )}
    </div>
  );
}
