// Pruebas de las cifras de cabecera en vivo. Sin red, sin navegador.
//
//   npm test
//
// El requisito: numeros que son lo mismo se calculan de la misma manera. El KPI,
// el grafico, Performance, Planning e Income leen UN objeto, y entre un sync y
// ahora solo se mueve el precio: lo que sube el valor sube el beneficio.
import test from "node:test";
import assert from "node:assert/strict";

import { cifrasVivas, filasVivas } from "./cifras.ts";
import { isoOf, seriesVivas } from "./intraday.ts";
import { nombreCorto } from "./calc.ts";

const sec = (iso) => Date.parse(iso) / 1000;
const cerca = (a, b, tol = 0.005, msg) =>
  assert.ok(Math.abs(a - b) <= tol, `${msg ?? ""} ${a} vs ${b} (tol ${tol})`);

// Un resumen como el de Supabase: el ultimo sync, con el cierre del viernes 20.
const summary = {
  total_portfolio_eur: 12720.90,
  total_mkt_eur: 9620.40,
  cash_eur: 3100.50,
  capital_neto_eur: 10650.00,
  total_gain_eur: 1995.40,
  unrealized_total_eur: 142.60,
  portfolio_return_pct: 18.74,
  dividendos_eur: 88.20,
};
const VIVO = 13533.25; // lo que enseñaba el KPI el lunes 23

// ------------------------------------------------------------------ cifras

test("con la bolsa abierta el beneficio, el no realizado y el valor de mercado suben lo mismo que el valor", () => {
  const c = cifrasVivas(summary, VIVO);
  assert.equal(c.enVivo, true);
  assert.equal(c.totalEur, VIVO);
  cerca(c.deltaEur, 812.35, 0.001);
  assert.equal(c.gainEur, 2807.75); // lo que ya decia el grafico en P&L
  assert.equal(c.unrealizedEur, 954.95);
  assert.equal(c.mktEur, 10432.75);
  // El invariante: un solo desfase para todo.
  cerca(c.gainEur - summary.total_gain_eur, VIVO - summary.total_portfolio_eur, 0.006);
  cerca(c.unrealizedEur - summary.unrealized_total_eur, VIVO - summary.total_portfolio_eur, 0.006);
  cerca(c.mktEur - summary.total_mkt_eur, VIVO - summary.total_portfolio_eur, 0.006);
});

test("el % sobre lo invertido usa el capital neto del motor, no valor menos beneficio", () => {
  // El motor mide el 18,74% sobre capital_neto_eur: 1.995,40 / 10.650,00.
  const sync = cifrasVivas(summary, null);
  assert.equal(sync.returnPct, 18.74);
  cerca((1995.40 / 10650.00) * 100, 18.74, 0.005);
  const c = cifrasVivas(summary, VIVO);
  cerca(c.returnPct, (2807.75 / 10650.00) * 100, 1e-9);
  cerca(c.returnPct, 26.3638, 0.0001);
  // Y NO el denominador "valor - beneficio" (10.725,50), que daria 26,18%.
  assert.ok(Math.abs(c.returnPct - (2807.75 / 10725.5) * 100) > 0.05);
});

test("con la bolsa cerrada o sin precios no hay desfase: devuelve el resumen tal cual", () => {
  for (const vivo of [null, undefined]) {
    const c = cifrasVivas(summary, vivo ?? null);
    assert.equal(c.enVivo, false);
    assert.equal(c.deltaEur, 0);
    assert.equal(c.totalEur, summary.total_portfolio_eur);
    assert.equal(c.gainEur, summary.total_gain_eur);
    assert.equal(c.unrealizedEur, summary.unrealized_total_eur);
    assert.equal(c.mktEur, summary.total_mkt_eur);
    assert.equal(c.returnPct, summary.portfolio_return_pct);
  }
  assert.equal(cifrasVivas(null, VIVO).totalEur, null);
});

test("un resumen sin beneficio no inventa uno", () => {
  const c = cifrasVivas({ ...summary, total_gain_eur: null }, VIVO);
  assert.equal(c.gainEur, null);
  assert.equal(c.returnPct, summary.portfolio_return_pct);
});

// -------------------------------------------------------------------- filas

// Filas abiertas como las de pnl_breakdown y las posiciones del mismo sync. Suman el no realizado.
const abiertas = [
  ["GDX.MI", 510.2, 95.4, 0.0, 605.6, 5.69],
  ["AMZN", 214.35, 0, 0, 214.35, 2.01],
  ["NVDA", 96.1, 0, 6.15, 102.25, 0.96],
  ["MYNQ100", 12.4, 0, 0, 12.4, 0.12],
  ["BE", -58.25, 0, 0, -58.25, -0.55],
  ["NOW", -186.9, 0, 0, -186.9, -1.75],
  ["VST", -201.15, 0, 0, -201.15, -1.89],
  ["HOOD", -244.15, 0, 0, -244.15, -2.29],
];
const filas = [
  ...abiertas.map(([ticker, u, r, d, t, pp]) => ({
    ticker, description: ticker, is_open: true, unrealized_eur: u, realized_eur: r,
    dividends_eur: d, total_pnl_eur: t, position_return_pct: 0, contribution_pp: pp, weight_pct: 0,
  })),
  { ticker: "UNH", description: "UNH", is_open: false, unrealized_eur: 0, realized_eur: 421.3,
    dividends_eur: 0, total_pnl_eur: 421.3, position_return_pct: 0, contribution_pp: 3.96, weight_pct: 0 },
];
const posiciones = abiertas.map(([ticker, u]) => ({ ticker, pnl_eur: u }));

test("sin cambio de precio, las filas vivas son EXACTAMENTE las del motor", () => {
  const vivas = filasVivas(filas, posiciones, 10650.00, true);
  filas.forEach((f, i) => {
    assert.equal(vivas[i].unrealized_eur, f.unrealized_eur, f.ticker);
    assert.equal(vivas[i].total_pnl_eur, f.total_pnl_eur, f.ticker);
    assert.equal(vivas[i].contribution_pp, f.contribution_pp, `${f.ticker} pp`);
  });
});

test("una posicion que sube 100 EUR suma 100 al total de su fila y 0,94 pp", () => {
  const sube = posiciones.map((p) => (p.ticker === "HOOD" ? { ...p, pnl_eur: p.pnl_eur + 100 } : p));
  const vivas = filasVivas(filas, sube, 10650.00, true);
  const hood = vivas.find((f) => f.ticker === "HOOD");
  assert.equal(hood.unrealized_eur, -144.15);
  assert.equal(hood.total_pnl_eur, -144.15);
  assert.equal(hood.contribution_pp, -1.35);
  // Las demas no se mueven.
  assert.equal(vivas.find((f) => f.ticker === "AMZN").total_pnl_eur, 214.35);
});

test("las filas cerradas no se tocan, y sin vivo se devuelve el mismo array", () => {
  const sube = posiciones.map((p) => ({ ...p, pnl_eur: p.pnl_eur + 1000 }));
  const vivas = filasVivas(filas, sube, 10650.00, true);
  assert.deepEqual(vivas.find((f) => f.ticker === "UNH"), filas.find((f) => f.ticker === "UNH"));
  assert.equal(filasVivas(filas, sube, 10650.00, false), filas);
});

test("el total de las filas y el beneficio de arriba cuentan lo mismo (a falta de centimos de redondeo)", () => {
  // Cada posicion sube su parte del desfase; el total de arriba sube el desfase entero.
  const delta = 812.35;
  const repartido = posiciones.map((p, i) => ({
    ...p,
    pnl_eur: p.pnl_eur + (i === posiciones.length - 1 ? delta - Math.round(delta / 8 * 100) / 100 * 7 : Math.round(delta / 8 * 100) / 100),
  }));
  const vivas = filasVivas(filas, repartido, 10650.00, true);
  const c = cifrasVivas(summary, 12720.90 + delta);
  // El fixture solo trae las filas abiertas y UNH (las cerradas que faltan no
  // cambian con el precio): se compara lo que SE MUEVE, fila a fila, contra el
  // desfase del total.
  const suma = (rs) => rs.reduce((acc, f) => acc + f.total_pnl_eur, 0);
  cerca(suma(vivas) - suma(filas), c.gainEur - summary.total_gain_eur, 0.02, "movimiento de las filas vs del beneficio total");
  const sumaNoReal = vivas.reduce((a, f) => a + f.unrealized_eur, 0);
  cerca(sumaNoReal, c.unrealizedEur, 0.02, "suma no realizado vs KPI");
});

// ------------------------------------------------------------------- series

test("las series diarias de hoy terminan en las cifras del KPI: valor, beneficio y TWR encadenado", () => {
  const c = cifrasVivas(summary, VIVO);
  const tick = sec("2026-11-23T14:45:00Z");
  const portfolio = [{ date: "2026-11-19", value: 13874.60 }, { date: "2026-11-20", value: 12720.90 }];
  const pnl = [{ date: "2026-11-19", value: 2540.10 }, { date: "2026-11-20", value: 1995.40 }];
  const twr = [{ date: "2026-11-19", value: 55 }, { date: "2026-11-20", value: 50 }];
  const s = seriesVivas({ portfolio, pnl, twr, totalEur: c.totalEur, gainEur: c.gainEur, tickSec: tick });

  assert.equal(s.liveDay, "2026-11-23");
  // El valor y el beneficio del ultimo punto SON los del KPI, no otros calculados aparte.
  assert.equal(s.portfolio.at(-1).value, c.totalEur);
  assert.equal(s.pnl.at(-1).value, c.gainEur);
  // El punto de hoy es de HOY, y el viernes no se toca.
  assert.equal(s.portfolio.at(-1).date, "2026-11-23");
  assert.deepEqual(s.portfolio.slice(0, 2), portfolio);
  assert.deepEqual(s.pnl.slice(0, 2), pnl);
  // TWR: (1 + 50%) x (13.533,25 / 12.720,90) - 1.
  const esperado = (1.5 * (VIVO / 12720.90) - 1) * 100;
  cerca(s.twr.at(-1).value, esperado, 0.0001);
  assert.equal(s.twr.at(-1).date, "2026-11-23");
  assert.deepEqual(s.twr.slice(0, 2), twr);
});

test("TWR: si el valor no cambia, la rentabilidad tampoco", () => {
  const twr = [{ date: "2026-11-20", value: 50 }];
  const portfolio = [{ date: "2026-11-20", value: 1000 }];
  const s = seriesVivas({ portfolio, pnl: [], twr, totalEur: 1000, gainEur: null, tickSec: sec("2026-11-23T10:00:00Z") });
  cerca(s.twr.at(-1).value, 50, 1e-9);
});

test("si el sync de hoy ya escribio el dia, se actualiza en vez de duplicarlo", () => {
  const portfolio = [{ date: "2026-11-20", value: 1 }, { date: "2026-11-23", value: 2 }];
  const s = seriesVivas({ portfolio, pnl: [], twr: [], totalEur: 3, gainEur: null, tickSec: sec("2026-11-23T14:45:00Z") });
  assert.equal(s.portfolio.length, 2);
  assert.equal(s.portfolio.at(-1).value, 3);
});

test("sin vivo, las series se devuelven intactas y sin dia de ahora", () => {
  const portfolio = [{ date: "2026-11-20", value: 1 }];
  const pnl = [{ date: "2026-11-20", value: 1 }];
  const twr = [{ date: "2026-11-20", value: 1 }];
  const s = seriesVivas({ portfolio, pnl, twr, totalEur: null, gainEur: null, tickSec: sec("2026-11-21T10:00:00Z") });
  assert.equal(s.portfolio, portfolio);
  assert.equal(s.pnl, pnl);
  assert.equal(s.twr, twr);
  assert.equal(s.liveDay, null);
  // Y sin precio del que fiarse (tick), tampoco.
  const t = seriesVivas({ portfolio, pnl, twr, totalEur: 5, gainEur: 5, tickSec: null });
  assert.equal(t.portfolio, portfolio);
  assert.equal(isoOf(sec("2026-11-23T14:45:00Z")).slice(0, 10), "2026-11-23");
});

// ------------------------------------------------ lo ganado en un periodo
//
// El grafico de Overview enseña "Profit · YTD" y "Return · YTD". Los dos tienen
// que medir la MISMA ventana: la que abre en el cierre anterior al periodo.
import { pnlDeApertura, rangeStartISO, sliceRange } from "./calc.ts";

// P&L acumulado en los dias que importan.
const pnlReal = [
  { date: "2023-04-12", value: -2.0 }, // la comision de la primera compra
  { date: "2025-12-31", value: 2480.50 },
  { date: "2026-10-23", value: 4000.0 }, // viernes: el cierre con el que abre 1M
  { date: "2026-10-26", value: 4018.25 }, // lunes: el primer dia DENTRO de 1M
  { date: "2026-11-26", value: 2412.40 },
];
const apertura = (r) => pnlDeApertura(pnlReal, sliceRange(pnlReal, r), rangeStartISO(pnlReal, r), r);

test("YTD: lo ganado se mide desde el 31/12 — los -68,10 EUR de la cabecera", () => {
  assert.equal(apertura("YTD"), 2480.50);
  cerca(2412.40 - apertura("YTD"), -68.10, 1e-9);
});

test("1M abre en el cierre ANTERIOR a la ventana, igual que el %: el primer punto vale 0", () => {
  // La ventana empieza el lunes 26/10; el periodo abre con el cierre del viernes 23.
  assert.equal(rangeStartISO(pnlReal, "1M"), "2026-10-26");
  assert.equal(sliceRange(pnlReal, "1M")[0].date, "2026-10-23");
  assert.equal(apertura("1M"), 4000.0);
  // Antes se tomaba el P&L del 26 y el primer punto de la curva marcaba -18,25.
  const tramo = sliceRange(pnlReal, "1M");
  assert.equal(tramo[0].value - apertura("1M"), 0);
});

test("Max, y un rango mas largo que el historial, abren antes del primer euro: P&L 0", () => {
  assert.equal(apertura("ALL"), 0);
  // 5Y desde el 26/11/2021 con la cartera empezando en abril de 2023: es "Max".
  assert.equal(apertura("5Y"), 0);
  // Lo ganado en Max es el beneficio total del KPI, no 2 EUR mas.
  assert.equal(2412.40 - apertura("ALL"), 2412.40);
  assert.equal(pnlDeApertura(pnlReal, [], "2026-01-01", "YTD"), 0);
});

test("nombreCorto: quita clase, tipo de titulo, forma societaria y clave de fondo", () => {
  assert.equal(nombreCorto("Amazon.com Inc."), "Amazon.com");
  assert.equal(nombreCorto("NVIDIA Corporation"), "NVIDIA");
  assert.equal(nombreCorto("Vistra Corp."), "Vistra");
  assert.equal(nombreCorto("ServiceNow Inc."), "ServiceNow");
  assert.equal(nombreCorto("Robinhood Markets Inc. Class A Common Stock"), "Robinhood Markets");
  assert.equal(nombreCorto("Bloom Energy Corp. Class A Common Stock"), "Bloom Energy");
  assert.equal(nombreCorto("VanEck Gold Miners UCITS ETF"), "VanEck Gold Miners");
  assert.equal(nombreCorto("Fidelity MSCI World Index Fund P-ACC-EUR"), "Fidelity MSCI World Index Fund");
  // lo que va en medio es el nombre: no se toca
  assert.equal(nombreCorto("Corporacion Financiera Alba"), "Corporacion Financiera Alba");
  assert.equal(nombreCorto("MyInvestor Nasdaq 100"), "MyInvestor Nasdaq 100");
  // si no queda nada, el original
  assert.equal(nombreCorto("Inc."), "Inc.");
  assert.equal(nombreCorto(null), "");
});
