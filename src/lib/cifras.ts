// Solo `import type`: lo ejecutan tambien las pruebas con Node a secas.
import type { PnlBreakdown, Position, Summary } from "./data";

/**
 * Las cifras de cabecera de la cartera, calculadas UNA vez.
 *
 * `revalue()` lleva en vivo el valor y el cambio del dia, pero el beneficio
 * total, el no realizado y el % sobre lo invertido se quedaban en la foto del
 * ultimo sync. El resultado: el grafico (P&L) decia +2.807,75 EUR y el KPI de
 * arriba +1.995,40 EUR, con la bolsa abierta y los dos "Total Profit".
 *
 * La regla, la misma de siempre: **entre un sync y ahora lo unico que ha
 * cambiado es el precio**, asi que lo que sube el valor sube el beneficio, euro
 * por euro. Un solo desfase —el del valor— y todo lo demas es el dato del sync
 * mas ese desfase. Nadie mas lo calcula: el KPI, el grafico, Performance,
 * Planning e Income LEEN este objeto.
 *
 * Con la bolsa cerrada (o sin precios completos) no hay desfase y devuelve el
 * resumen tal cual, que es lo que ya se enseñaba.
 */
export type Cifras = {
  /** ¿Hay revaloracion en vivo aplicada? */
  enVivo: boolean;
  /** Valor de la cartera: el del KPI. */
  totalEur: number | null;
  /** Valor en vivo menos valor del sync. 0 si no hay vivo. */
  deltaEur: number;
  /** Beneficio total. */
  gainEur: number | null;
  /** Beneficio no realizado (posiciones abiertas). */
  unrealizedEur: number | null;
  /** Valor de las posiciones sin efectivo. */
  mktEur: number | null;
  /** Beneficio sobre el capital neto aportado (money-weighted). */
  returnPct: number | null;
};

const r2 = (x: number) => Math.round(x * 100) / 100;

export function cifrasVivas(summary: Summary | null, liveTotalEur: number | null): Cifras {
  if (!summary) {
    return {
      enVivo: false,
      totalEur: null,
      deltaEur: 0,
      gainEur: null,
      unrealizedEur: null,
      mktEur: null,
      returnPct: null,
    };
  }
  const sync: Cifras = {
    enVivo: false,
    totalEur: summary.total_portfolio_eur,
    deltaEur: 0,
    gainEur: summary.total_gain_eur,
    unrealizedEur: summary.unrealized_total_eur,
    mktEur: summary.total_mkt_eur,
    returnPct: summary.portfolio_return_pct,
  };
  const base = summary.total_portfolio_eur;
  if (liveTotalEur == null || base == null) return sync;

  const delta = liveTotalEur - base;
  const gain = summary.total_gain_eur == null ? null : r2(summary.total_gain_eur + delta);
  // El denominador es el del motor: `capital_neto_eur`. NO valor - beneficio:
  // con los datos del 24/11 son 10.650,00 contra 10.725,50, y el motor mide el
  // 18,74% sobre el primero (1.995,40 / 10.650,00).
  const capital = summary.capital_neto_eur;
  const returnPct =
    gain != null && capital != null && capital > 0
      ? (gain / capital) * 100
      : summary.portfolio_return_pct;

  return {
    enVivo: true,
    totalEur: liveTotalEur,
    deltaEur: delta,
    gainEur: gain,
    unrealizedEur:
      summary.unrealized_total_eur == null ? null : r2(summary.unrealized_total_eur + delta),
    mktEur: summary.total_mkt_eur == null ? null : r2(summary.total_mkt_eur + delta),
    returnPct,
  };
}

/**
 * La atribucion por posicion, llevada al presente.
 *
 * Las filas vienen del motor con el precio del sync y suman el beneficio de
 * entonces. Para que sumen el de ahora, las abiertas toman su no realizado de la
 * tabla de posiciones (que ya va en vivo) y lo demas es aritmetica del propio
 * motor, comprobada contra su salida:
 *
 *   total_pnl_eur   = no realizado + realizado + dividendos
 *   contribution_pp = total_pnl_eur / capital_neto_eur * 100
 *
 * Sin cambio de precio devuelve las mismas cifras que el motor (lo comprueba
 * `fechas-y-curva.test.mjs` con las filas reales del 24/11).
 *
 * `position_return_pct`, `unrealized_pct` y `weight_pct` de estas filas no se
 * pintan en ningun sitio, asi que no se tocan.
 */
export function filasVivas(
  breakdown: PnlBreakdown[],
  positions: Position[],
  capitalNetoEur: number | null,
  enVivo: boolean,
): PnlBreakdown[] {
  if (!enVivo) return breakdown;
  const porTicker = new Map(positions.map((p) => [p.ticker, p]));
  return breakdown.map((b) => {
    if (!b.is_open) return b;
    const p = porTicker.get(b.ticker);
    if (!p || p.pnl_eur == null) return b;
    const unrealized = r2(p.pnl_eur);
    const total = r2(unrealized + (b.realized_eur ?? 0) + (b.dividends_eur ?? 0));
    return {
      ...b,
      unrealized_eur: unrealized,
      total_pnl_eur: total,
      contribution_pp:
        capitalNetoEur != null && capitalNetoEur > 0
          ? r2((total / capitalNetoEur) * 100)
          : b.contribution_pp,
    };
  });
}
