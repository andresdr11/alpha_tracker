import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/paginar";
import type { SupabaseClient } from "@supabase/supabase-js";
import { type IndiceId, SIMBOLOS_INDICE } from "@/lib/indices";
import { type Ejercicio, leerEjercicio } from "@/lib/impuestos";

/**
 * La cuenta fiscal es la de España (IRPF). `TAX_COUNTRY` con cualquier otro valor que no sea
 * ES la quita de la app entera: a quien paga en otro pais le enseñaria una cifra que no es suya.
 */
const CON_IMPUESTOS = (process.env.TAX_COUNTRY ?? "ES").trim().toUpperCase() === "ES";

export type Point = { date: string; value: number };

export type Position = {
  ticker: string;
  /** 'isin:ES0165265002' o 'broker:...'. Lo escribe el notebook. */
  instrument_id?: string | null;
  description: string | null;
  /** Simbolo de Yahoo, resuelto por el notebook. Ver CLAUDE.md: no se rehace en TS. */
  yf_symbol?: string | null;
  sector: string | null;
  country: string | null;
  /** 'stock' | 'fund' | 'option'. Lo escribe el notebook (`tipo_de`, sectores.py).
   *  Antes del primer sync tras el cambio es 'equity' (= accion) o null. */
  kind?: string | null;
  currency: string | null;
  units: number | null;
  price: number | null;
  /** El precio medio de compra, en la moneda del instrumento. En la vista
   *  agregada es el PONDERADO entre cuentas, no el de la primera. */
  avg_price: number | null;
  cost_eur: number | null;
  mkt_eur: number | null;
  pnl_eur: number | null;
  pnl_pct: number | null;
  weight_pct: number | null;
  spark: number[] | null;
  /**
   * Lo que anade `revalue()` en cada tick. No viene de Supabase: son del
   * momento, y por eso son opcionales — con el sync recien leido y antes de la
   * primera cotizacion todavia no existen.
   */
  day_eur?: number | null;
  day_pct?: number | null;
  prev_close?: number | null;
};

export type Summary = {
  total_portfolio_eur: number | null;
  total_mkt_eur: number | null;
  cash_eur: number | null;
  capital_neto_eur: number | null;
  total_pnl_eur: number | null;
  total_pnl_pct: number | null;
  dividendos_eur: number | null;
  dividendos_ytd_eur: number | null;
  best_ticker: string | null;
  best_pnl_pct: number | null;
  worst_ticker: string | null;
  worst_pnl_pct: number | null;
  realized_total_eur: number | null;
  unrealized_total_eur: number | null;
  commissions_eur: number | null;
  total_gain_eur: number | null;
  portfolio_return_pct: number | null;
  dividends_projected_annual_eur: number | null;
  positions_as_of: string | null;
  stale_reason: string | null;
  last_synced_at: string | null;
};

export type Txn = {
  date: string;
  type: string;
  ticker: string | null;
  description: string | null;
  currency: string | null;
  amount_orig: number | null;
  amount_eur: number | null;
};

export type PnlBreakdown = {
  ticker: string;
  description: string | null;
  is_open: boolean;
  unrealized_eur: number | null;
  realized_eur: number | null;
  dividends_eur: number | null;
  total_pnl_eur: number | null;
  position_return_pct: number | null;
  contribution_pp: number | null;
  weight_pct: number | null;
};

export type DivPosition = {
  ticker: string;
  description: string | null;
  annual_income_eur: number | null;
  yield_on_cost_pct: number | null;
  next_ex_date: string | null;
  paid_total_eur: number | null;
  cost_eur: number | null;
};

export type DivSchedule = {
  ticker: string;
  ex_date: string | null;
  frequency: string | null;
  estimated_eur: number | null;
  currency: string | null;
};

export type DivMonth = { year: number; month: number; total_eur: number | null };

export type Dividends = {
  byPosition: DivPosition[];
  schedule: DivSchedule[];
  monthly: DivMonth[];
};

export type MonthlyContribution = { month: string; amount: number | null };

export type Account = {
  account_id: string;
  broker: string | null;
  display_name: string | null;
  disabled: boolean;
  as_of: string | null;
  stale_reason: string | null;
  is_aggregate: boolean;
  sort_order: number;
  total_value_eur: number | null;
};

export type DashboardData = {
  /** Cuenta que se esta mirando. `ALL` es la vista agregada. */
  accountId: string;
  accounts: Account[];
  /**
   * Secciones que el motor todavia NO calcula por cuenta.
   *
   * Existe para que la interfaz pueda distinguir "esto es cero" de "esto no
   * lo tenemos para esta cartera". Son cosas distintas y solo una es un dato:
   * los dividendos de IBKR estan a cero porque de verdad no ha cobrado
   * ninguno, no porque falte el calculo. Confundirlas es como 3.250 EUR se
   * quedaron fuera del capital durante siete meses.
   */
  sinDatoPorCuenta: string[];
  summary: Summary | null;
  portfolio: Point[];
  pnl: Point[];
  twr: Point[];
  /**
   * Logo por ticker, para toda posicion abierta o cerrada. Vive aparte de
   * `positions` porque un logo es propiedad del instrumento: cerrar una
   * posicion no debe borrarlo.
   */
  logos: Record<string, string>;
  /**
   * Velas de 5 minutos de las ultimas 5 sesiones. Las alimenta 1D y 1W; el
   * resto de rangos siguen leyendo las series diarias. Vacias si el sync no
   * pudo componerlas — la UI esconde esas dos pestanas en ese caso.
   */
  intraday: { portfolio: Point[]; pnl: Point[] };
  positions: Position[];
  transactions: Txn[];
  pnlBreakdown: PnlBreakdown[];
  dividends: Dividends;
  monthlyContributions: MonthlyContribution[];
  /**
   * La cuenta fiscal, del año mas reciente al mas antiguo (decision 0012). De todos los
   * brokers juntos se mire la cartera que se mire: Hacienda no los separa. Vacia si el sync
   * aun no la ha calculado.
   */
  /** null = sin impuestos (`TAX_COUNTRY`): las reglas son las de España. */
  taxYears: Ejercicio[] | null;
  lastSync: string | null;
  /** Latest run whatever its status — null when it succeeded. Lets the header
   *  say the sync is broken instead of showing an old date as if all were well. */
  syncFailure: { at: string; message: string | null } | null;
  /**
   * Que le pasa a quien todavia no tiene cartera. `null` significa que si la
   * tiene y se pinta el dashboard normal.
   *
   * Sin esto, alguien recien registrado veia el tablero entero a base de ceros
   * y guiones —`summary` llega `null` y todo lo lee con `?.`— y parecia roto.
   * Son tres estados porque "no has conectado nada", "lo estamos trayendo" y
   * "ha fallado" piden tres cosas distintas de quien mira.
   */
  primerPaso: "sin-broker" | "sincronizando" | "fallo" | null;
};

async function fetchSeries(
  sb: SupabaseClient,
  userId: string,
  cuenta: string,
  series: string,
): Promise<Point[]> {
  const rows = await fetchAll<{ date: string; value: number }>((from, to) =>
    sb
      .from("daily_series")
      .select("date, value")
      .eq("user_id", userId)
      .eq("account_id", cuenta)
      .eq("series", series)
      .order("date", { ascending: true })
      .range(from, to),
  );
  return rows.map((r) => ({ date: r.date, value: Number(r.value) }));
}

/**
 * La vista agregada es una cuenta mas, con este id reservado.
 *
 * Se descarto la alternativa —tablas agregadas aparte— porque duplica el
 * esquema y crea dos caminos de codigo que acaban divergiendo. Asi toda
 * consulta es identica y solo cambia este parametro, que es lo que hara el
 * selector de cartera cuando exista.
 *
 * Filtrar NO es opcional: sin esto, `positions` devuelve las filas de todas
 * las cuentas mas las fusionadas, y la tabla mostraria SOFI tres veces.
 */
const CUENTA_AGREGADA = "ALL";

/**
 * The indices the Performance chart can be compared against, as the sync left them.
 *
 * Aparte de `getDashboardData` y pedidos despues de pintar (`/api/indices/historico`):
 * eran casi el 40% de cada carga y Home no los usa. Siempre los de la agregada: el
 * sync los guarda una sola vez porque son los mismos para todas las carteras.
 */
export async function getIndices(
  sb: SupabaseClient,
  userId: string,
): Promise<Record<IndiceId, Point[]>> {
  const ids = Object.keys(SIMBOLOS_INDICE) as IndiceId[];
  const series = await Promise.all(ids.map((id) => fetchSeries(sb, userId, CUENTA_AGREGADA, id)));
  return Object.fromEntries(ids.map((id, i) => [id, series[i]])) as Record<IndiceId, Point[]>;
}

export async function getDashboardData(
  accountId: string = CUENTA_AGREGADA,
): Promise<DashboardData> {
  const sb = await createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) throw new Error("Not authenticated");
  const userId = user.id;

  // Las cuentas y su resumen, para las pestañas. Va antes que el resto porque
  // decide que cuenta se consulta: un id que no exista cae a la agregada en
  // vez de devolver una pantalla vacia.
  const [accRes, accSumRes] = await Promise.all([
    sb.from("accounts").select("*").eq("user_id", userId).order("sort_order"),
    sb.from("portfolio_summary").select("account_id, total_portfolio_eur").eq("user_id", userId),
  ]);
  const valorPorCuenta = Object.fromEntries(
    ((accSumRes.data as { account_id: string; total_portfolio_eur: number | null }[]) ?? [])
      .map((r) => [r.account_id, r.total_portfolio_eur]),
  );
  const accounts: Account[] = (
    (accRes.data as Omit<Account, "total_value_eur">[]) ?? []
  ).map((a) => ({ ...a, total_value_eur: valorPorCuenta[a.account_id] ?? null }));

  const cuenta = accounts.some((a) => a.account_id === accountId)
    ? accountId
    : CUENTA_AGREGADA;
  const esAgregada = cuenta === CUENTA_AGREGADA;

  // Lo que el motor SI calcula por cuenta: posiciones, series, resumen,
  // transacciones, aportaciones y atribucion. Los dividendos son lo unico que
  // falta y por eso son la unica entrada de esta lista.
  // Servirlos tal cual con IBKR seleccionado mostraria los de DEGIRO bajo el
  // nombre de IBKR, que es peor que no mostrar nada.
  const sinDatoPorCuenta = esAgregada ? [] : ["dividends"];

  const [
    summaryRes,
    portfolio,
    pnl,
    twr,
    positionsRes,
    logosRes,
    intraRes,
    transactions,
    pnlbRes,
    divPosRes,
    divSchedRes,
    divMonthRes,
    contribRes,
    syncRes,
    lastRunRes,
    taxRes,
  ] = await Promise.all([
      sb.from("portfolio_summary").select("*").eq("user_id", userId)
        .eq("account_id", cuenta).maybeSingle(),
      fetchSeries(sb, userId, cuenta, "portfolio"),
      fetchSeries(sb, userId, cuenta, "pnl"),
      fetchSeries(sb, userId, cuenta, "twr"),
      sb.from("positions").select("*").eq("user_id", userId)
        .eq("account_id", cuenta).order("weight_pct", { ascending: false }),
      // Todo instrumento que se haya tenido alguna vez, no solo los abiertos:
      // la atribucion lista posiciones cerradas y tambien quieren su logo.
      sb.from("instrument_logos").select("ticker, logo").eq("user_id", userId),
      // Velas de 5 minutos de las ultimas 5 sesiones, para 1D y 1W. Son ~1.500
      // filas entre las dos series, muy por debajo del tope de 1.000 por
      // pagina de PostgREST, asi que va paginada como el resto.
      // Tolerante a proposito, al reves que el resto: si esta consulta falla
      // — la tabla aun no existe, el sync no pudo componer las velas — se
      // pierden dos pestanas, no el dashboard. Las demas series SI deben
      // reventar: sin ellas no hay nada que enseñar y prefiero un error a una
      // pagina que finge estar bien.
      fetchAll<{ series: string; ts: string; value: number }>((from, to) =>
        sb
          .from("intraday_series")
          .select("series, ts, value")
          .eq("user_id", userId)
          .eq("account_id", cuenta)
          .order("ts", { ascending: true })
          .range(from, to),
      ).catch(() => []),
      fetchAll<Txn>((from, to) => {
        /* La vista agregada de movimientos es la UNION de las cuentas, no un
           cálculo aparte: no hay nada que agregar, son las mismas filas. Por eso
           el push no escribe un juego duplicado con `account_id='ALL'` —serían
           1.062 filas repetidas que además podrían divergir— y aquí simplemente
           no se filtra cuando la agregada está seleccionada.

           Filtrar por 'ALL' devolvía CERO movimientos: así se rompió Activity. */
        let q = sb
          .from("transactions")
          .select("date, type, ticker, description, currency, amount_orig, amount_eur")
          .eq("user_id", userId);
        if (!esAgregada) q = q.eq("account_id", cuenta);
        return q.order("date", { ascending: false }).range(from, to);
      }),
      sb
        .from("pnl_breakdown")
        .select(
          "ticker, description, is_open, unrealized_eur, realized_eur, dividends_eur, total_pnl_eur, position_return_pct, contribution_pp, weight_pct",
        )
        .eq("user_id", userId)
          .eq("account_id", cuenta),
      sb
        .from("dividends_by_position")
        .select(
          "ticker, description, annual_income_eur, yield_on_cost_pct, next_ex_date, paid_total_eur, cost_eur",
        )
        .eq("user_id", userId),
      sb
        .from("dividends_schedule")
        .select("ticker, ex_date, frequency, estimated_eur, currency")
        .eq("user_id", userId)
        .order("ex_date", { ascending: true }),
      sb
        .from("dividends_monthly")
        .select("year, month, total_eur")
        .eq("user_id", userId)
        .order("year", { ascending: true })
        .order("month", { ascending: true }),
      sb
        .from("monthly_contributions")
        .select("month, amount")
        .eq("user_id", userId)
          .eq("account_id", cuenta)
        .order("month", { ascending: true }),
      sb
        .from("sync_runs")
        .select("finished_at")
        .eq("user_id", userId)
        .eq("status", "success")
        .order("finished_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      sb
        .from("sync_runs")
        .select("status, error_message, finished_at, started_at")
        .eq("user_id", userId)
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      // Tolerante: es una estimacion aparte, y si falla se queda sin tarjeta, no sin app.
      sb
        .from("tax_years")
        .select("data")
        .eq("user_id", userId)
        .order("year", { ascending: false })
        .limit(4),
    ]);

  if (summaryRes.error) throw summaryRes.error;
  if (positionsRes.error) throw positionsRes.error;
  if (pnlbRes.error) throw pnlbRes.error;

  // Trim leading zero-value days (before the account was funded) so that
  // "ALL" starts at the first funded day and returns aren't divided by 0.
  const firstFunded = portfolio.findIndex((p) => p.value > 0);
  const portfolioTrimmed = firstFunded > 0 ? portfolio.slice(firstFunded) : portfolio;

  const summary = (summaryRes.data as Summary) ?? null;

  /**
   * Two things describe "what the portfolio is worth now" and they are built
   * differently on purpose. The summary is a photograph: units from the broker,
   * priced live, plus the cash balance it reports. The daily series is a
   * reconstruction, replaying three years of movements — the only way to have a
   * history at all, since a photograph only knows today.
   *
   * They normally agree to the cent, and the notebook asserts it on every run.
   * When they drift it is because the broker's two feeds disagree with each
   * other: the balance picks up a movement before the activity list publishes
   * it, and the reconstruction can only see the list. That put 50 EUR between
   * the header and the chart.
   *
   * The photograph wins for today, so the series is pinned to it at its last
   * point. One number for one question, wherever it is asked.
   */
  function pinLast(series: Point[], authoritative: number | null | undefined): Point[] {
    if (series.length === 0 || authoritative === null || authoritative === undefined) return series;
    const last = series[series.length - 1];
    if (last.value === authoritative) return series;
    return [...series.slice(0, -1), { date: last.date, value: authoritative }];
  }

  return {
    accountId: cuenta,
    accounts,
    sinDatoPorCuenta,
    summary,
    portfolio: pinLast(portfolioTrimmed, summary?.total_portfolio_eur),
    pnl: pinLast(pnl, summary?.total_gain_eur),
    twr,
    positions: (positionsRes.data as Position[]) ?? [],
    intraday: {
      portfolio: (intraRes ?? [])
        .filter((r) => r.series === "portfolio")
        .map((r) => ({ date: r.ts, value: r.value })),
      pnl: (intraRes ?? [])
        .filter((r) => r.series === "pnl")
        .map((r) => ({ date: r.ts, value: r.value })),
    },
    logos: Object.fromEntries(
      ((logosRes.data as { ticker: string; logo: string | null }[]) ?? [])
        .filter((r) => r.logo)
        .map((r) => [r.ticker, r.logo as string]),
    ),
    transactions,
    pnlBreakdown: (pnlbRes.data as PnlBreakdown[]) ?? [],
    dividends: esAgregada
      ? {
          byPosition: (divPosRes.data as DivPosition[]) ?? [],
          schedule: (divSchedRes.data as DivSchedule[]) ?? [],
          monthly: (divMonthRes.data as DivMonth[]) ?? [],
        }
      : { byPosition: [], schedule: [], monthly: [] },
    monthlyContributions: (contribRes.data as MonthlyContribution[]) ?? [],
    taxYears: !CON_IMPUESTOS ? null : ((taxRes.data as { data: unknown }[] | null) ?? []).map((r) => leerEjercicio(r.data)).filter((e) => e !== null),
    // Las cuentas las crea el propio sync al descubrirlas, asi que "no hay
    // ninguna" es exactamente "todavia no ha entrado nada de este usuario".
    primerPaso:
      accounts.length > 0
        ? null
        : lastRunRes.data?.status === "running"
          ? "sincronizando"
          : lastRunRes.data?.status === "error"
            ? "fallo"
            : "sin-broker",
    lastSync: (syncRes.data?.finished_at as string) ?? null,
    syncFailure:
      lastRunRes.data && lastRunRes.data.status === "error"
        ? {
            at: (lastRunRes.data.finished_at ?? lastRunRes.data.started_at) as string,
            message: (lastRunRes.data.error_message as string) ?? null,
          }
        : null,
  };
}

export type PosicionData = {
  accountId: string;
  /** Nombre de la cartera para el enlace de vuelta ("All accounts" en la agregada). */
  accountName: string;
  /** TODAS las posiciones de la cartera: `revalue()` calcula el peso sobre ellas. */
  positions: Position[];
  position: Position;
  breakdown: PnlBreakdown | null;
  /** Solo en la vista agregada: el motor no calcula dividendos por cuenta. */
  dividendos: DivPosition | null;
  /** Compras, ventas y dividendos de esta posicion, del mas reciente al mas antiguo. */
  transactions: Txn[];
  logo: string | null;
  cashEur: number | null;
  capitalNetoEur: number | null;
  /** Ultimo sync bueno: de cuando son las unidades y el coste. */
  lastSync: string | null;
};

/**
 * Lo que necesita la ficha de UNA posicion. Mismas reglas que `getDashboardData`:
 * una cuenta que no existe cae a la agregada, y la agregada no filtra los
 * movimientos (son la union de las cuentas). null si la posicion no esta abierta
 * en esa cartera.
 */
export async function getPosicionData(
  ticker: string,
  accountId: string = CUENTA_AGREGADA,
): Promise<PosicionData | null> {
  const sb = await createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) throw new Error("Not authenticated");
  const userId = user.id;

  const accRes = await sb.from("accounts").select("account_id, display_name").eq("user_id", userId);
  const cuentas = (accRes.data as { account_id: string; display_name: string | null }[]) ?? [];
  const cuenta = cuentas.some((a) => a.account_id === accountId) ? accountId : CUENTA_AGREGADA;
  const esAgregada = cuenta === CUENTA_AGREGADA;

  const [positionsRes, pnlbRes, divRes, logoRes, summaryRes, transactions, syncRes] = await Promise.all([
    sb.from("positions").select("*").eq("user_id", userId).eq("account_id", cuenta)
      .order("weight_pct", { ascending: false }),
    sb.from("pnl_breakdown")
      .select(
        "ticker, description, is_open, unrealized_eur, realized_eur, dividends_eur, total_pnl_eur, position_return_pct, contribution_pp, weight_pct",
      )
      .eq("user_id", userId).eq("account_id", cuenta).eq("ticker", ticker).maybeSingle(),
    esAgregada
      ? sb.from("dividends_by_position")
          .select("ticker, description, annual_income_eur, yield_on_cost_pct, next_ex_date, paid_total_eur, cost_eur")
          .eq("user_id", userId).eq("ticker", ticker).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    sb.from("instrument_logos").select("logo").eq("user_id", userId).eq("ticker", ticker).maybeSingle(),
    sb.from("portfolio_summary").select("cash_eur, capital_neto_eur").eq("user_id", userId)
      .eq("account_id", cuenta).maybeSingle(),
    fetchAll<Txn>((from, to) => {
      let q = sb
        .from("transactions")
        .select("date, type, ticker, description, currency, amount_orig, amount_eur")
        .eq("user_id", userId)
        .eq("ticker", ticker)
        .in("type", ["buy", "sell", "div"]);
      if (!esAgregada) q = q.eq("account_id", cuenta);
      return q.order("date", { ascending: false }).range(from, to);
    }),
    sb.from("sync_runs").select("finished_at").eq("user_id", userId).eq("status", "success")
      .order("finished_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (positionsRes.error) throw positionsRes.error;

  const positions = (positionsRes.data as Position[]) ?? [];
  const position = positions.find((p) => p.ticker === ticker);
  if (!position) return null;

  return {
    accountId: cuenta,
    accountName:
      cuentas.find((a) => a.account_id === cuenta)?.display_name ??
      (esAgregada ? "All accounts" : "Account"),
    positions,
    position,
    breakdown: (pnlbRes.data as PnlBreakdown | null) ?? null,
    dividendos: (divRes.data as DivPosition | null) ?? null,
    transactions,
    logo: (logoRes.data as { logo: string | null } | null)?.logo ?? null,
    cashEur: (summaryRes.data as { cash_eur: number | null } | null)?.cash_eur ?? null,
    capitalNetoEur:
      (summaryRes.data as { capital_neto_eur: number | null } | null)?.capital_neto_eur ?? null,
    lastSync: (syncRes.data?.finished_at as string | undefined) ?? null,
  };
}
