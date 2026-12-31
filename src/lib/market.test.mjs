// Pruebas de revalue(): el cambio del dia solo cuenta lo que ha operado en la
// sesion de referencia. Sin red.
//
// El caso que lo motivo, con datos reales del martes 24/11/2026 a las 11:20 UTC:
// Milan llevaba dos horas operando y Nueva York no habia abierto. La app sumaba el
// movimiento del LUNES de las americanas (cierre del lunes menos cierre del
// viernes) y decia "Today +439,49" cuando lo unico que habia cotizado hoy valia
// -53,25.
import test from "node:test";
import assert from "node:assert/strict";

import { aCentimos, partesDelDia, soloRegular, armarPayload, revalue, bolsasCerradasHoy, posicionesAMostrar, extendida, extDeCotizacion, marketStatus, estadoBolsas, resumenMercado, cuentaAtras } from "./market.ts";
import { buildCurve } from "./intraday.ts";

const sec = (iso) => Date.parse(iso) / 1000;
const cerca = (a, b, tol = 0.005, msg) =>
  assert.ok(Math.abs(a - b) <= tol, `${msg ?? ""} ${a} vs ${b}`);
const q = (price, prevClose, at, currency = "EUR") => ({ price, prevClose, at: sec(at), session: null, currency });
const pos = (ticker, units, currency = "EUR") => ({ ticker, units, currency, cost_eur: 0 });

const FX = { USD: 1.0937 };

function martes() {
  return {
    quotes: {
      "GDX.MI": q(74.16, 76.29, "2026-11-24T10:59:00Z"),
      NVDA: q(165.05, 125.53, "2026-11-23T21:00:00Z", "USD"),
      AMZN: q(255.39, 246.82, "2026-11-23T21:00:00Z", "USD"),
      MYNQ100: q(1.62533, 1.62818, "2026-11-19T21:00:00Z"),
    },
    fx: FX,
    fetchedAt: 0,
  };
}
const posiciones = [pos("GDX.MI", 25), pos("NVDA", 12, "USD"), pos("AMZN", 8, "USD"), pos("MYNQ100", 1250.4387651)];

test("martes por la manana: Today es lo de Milan, no la subida del lunes de Nueva York", () => {
  const r = revalue(posiciones, martes(), 3100.50);
  assert.equal(r.applied, true);
  cerca(r.dayEur, 25 * (74.16 - 76.29), 0.001);
  cerca(r.dayEur, -53.25, 0.005);
});

test("las posiciones que no han operado hoy llevan el dia a cero, con su cierre anterior = su precio", () => {
  const r = revalue(posiciones, martes(), 0);
  const por = Object.fromEntries(r.positions.map((p) => [p.ticker, p]));
  assert.equal(por.NVDA.day_eur, 0);
  assert.equal(por.NVDA.day_pct, 0);
  assert.equal(por.NVDA.prev_close, 165.05);
  assert.equal(por.AMZN.day_eur, 0);
  assert.equal(por.MYNQ100.day_eur, 0, "un fondo con precio de dias atras tampoco");
  // La de hoy si cuenta, y su fila suma la cabecera.
  cerca(por["GDX.MI"].day_eur, -53.25, 0.005);
  cerca(r.positions.reduce((a, p) => a + p.day_eur, 0), r.dayEur, 1e-9);
});

test("el valor total no cambia: solo cambia lo que se llama 'del dia'", () => {
  const r = revalue(posiciones, martes(), 3100.50);
  const esperado =
    3100.50 + 25 * 74.16 + (12 * 165.05) / FX.USD + (8 * 255.39) / FX.USD + 1250.4387651 * 1.62533;
  cerca(r.totalEur, esperado, 1e-6);
});

test("el fin de semana todos operaron el viernes: cada uno ensena la ultima sesion, como antes", () => {
  const vie = "2026-11-20T21:00:00Z";
  const quotes = {
    quotes: {
      "GDX.MI": q(71.86, 75.66, "2026-11-20T16:30:00Z"),
      NVDA: q(125.53, 145.98, vie, "USD"),
    },
    fx: FX,
    fetchedAt: 0,
  };
  const r = revalue([pos("GDX.MI", 25), pos("NVDA", 12, "USD")], quotes, 0);
  cerca(r.dayEur, 25 * (71.86 - 75.66) + (12 * (125.53 - 145.98)) / FX.USD, 1e-9);
});

test("una cuenta con un solo fondo mide su propia ultima sesion (no se queda a cero)", () => {
  const solo = { quotes: { MYNQ100: martes().quotes.MYNQ100 }, fx: FX, fetchedAt: 0 };
  const r = revalue([pos("MYNQ100", 1250.4387651)], solo, 5550);
  cerca(r.dayEur, 1250.4387651 * (1.62533 - 1.62818), 1e-9);
});

test("todo o nada: a quien ha operado hoy le falta el cierre anterior -> no hay cambio del dia", () => {
  const quotes = martes();
  quotes.quotes["GDX.MI"] = { ...quotes.quotes["GDX.MI"], prevClose: null };
  assert.equal(revalue(posiciones, quotes, 0).dayEur, null);
});

test("pero si es quien NO ha operado hoy, que le falte el cierre anterior no importa", () => {
  const quotes = martes();
  quotes.quotes.NVDA = { ...quotes.quotes.NVDA, prevClose: null };
  const r = revalue(posiciones, quotes, 0);
  cerca(r.dayEur, -53.25, 0.005);
});

test("sin cotizacion o sin cambio de una posicion no se revalora nada", () => {
  const quotes = martes();
  delete quotes.quotes.AMZN;
  assert.equal(revalue(posiciones, quotes, 0).applied, false);
  assert.equal(revalue(posiciones, { ...martes(), fx: {} }, 0).applied, false);
});

test("la curva de hoy arranca EXACTAMENTE en el cierre anterior (la linea punteada)", () => {
  const quotes = martes();
  const r = revalue(posiciones, quotes, 3100.50);
  const base = r.totalEur - r.dayEur;
  // Milan abre el martes a las 08:00 UTC en su cierre anterior (76,29): hasta que se mueva algo,
  // la cartera vale lo del cierre anterior.
  const bars = {
    bars: {
      "GDX.MI": [[sec("2026-11-24T08:00:00Z"), 76.29], [sec("2026-11-24T10:55:00Z"), 74.16]],
      NVDA: [], AMZN: [], MYNQ100: [],
    },
    fetchedAt: 0,
  };
  const curva = buildCurve({ positions: posiciones, quotes, bars, cashEur: 3100.50, totalEur: r.totalEur });
  assert.ok(curva);
  cerca(curva[0].value, base, 0.006, "primer punto vs cierre anterior");
  cerca(curva.at(-1).value - base, r.dayEur, 0.006, "el cambio del dia es la distancia a la punteada");
});

// ------------------------------------------------------------ armarPayload
// La compone la ruta (cada 5 s) y la carga de la pagina: una sola implementacion.

const meta = (price, extra = {}) => ({
  regularMarketPrice: price,
  regularMarketTime: sec("2026-11-24T10:59:00Z"),
  chartPreviousClose: price - 1,
  currency: "EUR",
  currentTradingPeriod: { regular: { start: 1000, end: 2000 } },
  ...extra,
});
const NOW = sec("2026-11-24T11:00:00Z");

test("armarPayload: con todas las cotizaciones y divisas compone la respuesta", () => {
  const p = armarPayload({
    holdings: [{ ticker: "GDX.MI", currency: "EUR" }, { ticker: "NVDA", currency: "USD" }],
    metas: [meta(74.16), meta(165.05, { currency: "USD" })],
    currencies: ["USD"],
    fxMetas: [meta(1.0937)],
    nowSec: NOW,
  });
  assert.ok(p);
  assert.equal(p.fetchedAt, NOW);
  assert.equal(p.fx.USD, 1.0937);
  assert.equal(p.quotes["GDX.MI"].price, 74.16);
  assert.equal(p.quotes["GDX.MI"].prevClose, 73.16);
  assert.deepEqual(p.quotes["GDX.MI"].session, { start: 1000, end: 2000 });
  assert.equal(p.quotes.NVDA.currency, "USD");
});

test("armarPayload: todo o nada. Falta UNA cotizacion o UNA divisa -> null", () => {
  const base = {
    holdings: [{ ticker: "A", currency: "EUR" }, { ticker: "B", currency: "USD" }],
    currencies: ["USD"],
    nowSec: NOW,
  };
  assert.equal(armarPayload({ ...base, metas: [meta(1), null], fxMetas: [meta(1.1)] }), null);
  assert.equal(armarPayload({ ...base, metas: [meta(1), { regularMarketPrice: 0 }], fxMetas: [meta(1.1)] }), null);
  assert.equal(armarPayload({ ...base, metas: [meta(1), meta(2)], fxMetas: [null] }), null);
  assert.equal(armarPayload({ ...base, metas: [meta(1), meta(2)], fxMetas: [{}] }), null);
});

test("armarPayload: sin sesion o sin hora de operacion no inventa nada", () => {
  const p = armarPayload({
    holdings: [{ ticker: "F", currency: "EUR" }],
    metas: [{ regularMarketPrice: 1.6, chartPreviousClose: undefined }],
    currencies: [],
    fxMetas: [],
    nowSec: NOW,
  });
  assert.equal(p.quotes.F.session, null);
  assert.equal(p.quotes.F.at, 0);
  assert.equal(p.quotes.F.prevClose, null);
  assert.equal(p.quotes.F.currency, "EUR"); // la de la posicion cuando Yahoo no la dice
});

test("armarPayload: una cartera solo en euros no necesita divisas", () => {
  const p = armarPayload({
    holdings: [{ ticker: "A", currency: "EUR" }],
    metas: [meta(10)],
    currencies: [],
    fxMetas: [],
    nowSec: NOW,
  });
  assert.deepEqual(p.fx, {});
});

// ---------------------------------------------------------------- festivos
//
// Respuestas REALES de Yahoo del jueves 26/11/2026, Accion de Gracias, a las
// ~16:40 UTC. Nueva York cerrada todo el dia; Milan abierta; el fondo de
// Frankfurt con el liquidativo del martes (retraso, no festivo).
{
  const meta = (tz, exchange, start, end, time, price) => ({
    fullExchangeName: exchange,
    exchangeTimezoneName: tz,
    regularMarketTime: time,
    regularMarketPrice: price,
    chartPreviousClose: price,
    currency: "EUR",
    currentTradingPeriod: { regular: { start, end } },
  });
  const ny = (precio) =>
    meta("America/New_York", "NasdaqGS", 1795617000, 1795640400, 1795640402, precio);
  const holdings = ["AMZN", "NVDA", "VST", "GDX.MI", "FONDO"].map((ticker) => ({ ticker, currency: "EUR" }));
  const metas = [
    ny(244.43),
    ny(149.3),
    { ...ny(121.32), fullExchangeName: "NYSE" },
    meta("Europe/Rome", "Milan", 1795680000, 1795710600, 1795710911, 76.79),
    meta("Europe/Berlin", "Frankfurt", 1795676400, 1795726800, 1795554000, 13.969),
  ];
  const ahora = Date.parse("2026-11-26T16:40:00Z") / 1000;
  const payload = armarPayload({ holdings, metas, currencies: [], fxMetas: [], nowSec: ahora });
  const todos = holdings.map((h) => h.ticker);

  test("Accion de Gracias: Nueva York cerrada, y solo Nueva York", () => {
    const cerradas = bolsasCerradasHoy(payload, todos, ahora);
    // NYSE y Nasdaq son la misma ciudad: un solo aviso, con el nombre de la ciudad.
    assert.deepEqual(cerradas, [{ nombre: "New York", tickers: ["AMZN", "NVDA", "VST"] }]);
  });

  test("solo cuenta las posiciones de la cartera que se mira, en su orden", () => {
    // El nombre es el de la cartera entera: "New York" (hay NYSE y Nasdaq), el
    // mismo que en Overview, aunque aqui solo se pregunte por VST.
    assert.deepEqual(bolsasCerradasHoy(payload, ["VST", "GDX.MI"], ahora), [
      { nombre: "New York", tickers: ["VST"] },
    ]);
    // La ficha de Amazon dice lo mismo que Overview.
    assert.deepEqual(bolsasCerradasHoy(payload, ["AMZN"], ahora), [
      { nombre: "New York", tickers: ["AMZN"] },
    ]);
    assert.deepEqual(bolsasCerradasHoy(payload, ["GDX.MI", "FONDO"], ahora), []);
  });

  test("antes de la hora de apertura no es festivo: a las 10:00 de Madrid NY aun no abre", () => {
    // 14:00 UTC = 09:00 en Nueva York: su apertura habitual (09:30) no ha llegado.
    assert.deepEqual(bolsasCerradasHoy(payload, todos, Date.parse("2026-11-26T14:00:00Z") / 1000), []);
    // 14:31 UTC: ya deberia estar abierta y no lo esta.
    assert.equal(bolsasCerradasHoy(payload, todos, Date.parse("2026-11-26T14:31:00Z") / 1000).length, 1);
  });

  test("fin de semana: sin aviso", () => {
    assert.deepEqual(bolsasCerradasHoy(payload, todos, Date.parse("2026-11-28T16:40:00Z") / 1000), []);
  });

  test("un ticker atascado no cierra una bolsa abierta", () => {
    const hoyAbierta = metas.map((m, i) =>
      i === 1 ? { ...m, currentTradingPeriod: { regular: { start: 1795703400, end: 1795726800 } } } : m,
    );
    const p = armarPayload({ holdings, metas: hoyAbierta, currencies: [], fxMetas: [], nowSec: ahora });
    assert.deepEqual(bolsasCerradasHoy(p, ["AMZN", "NVDA"], ahora), []);
  });

  test("la hora de apertura respeta el cambio de hora de la bolsa", () => {
    // Ultima sesion conocida: viernes 30/10, aun en horario de verano (09:30 NY =
    // 13:30 UTC). El domingo 1/11 cambia la hora, y el lunes la apertura sigue
    // siendo las 09:30 de NY, que ahora son las 14:30 UTC, no las 13:30.
    const verano = Date.parse("2026-10-30T13:30:00Z") / 1000; // viernes, EDT
    const p = armarPayload({
      holdings: [{ ticker: "X", currency: "EUR" }],
      metas: [meta("America/New_York", "NYSE", verano, verano + 23400, verano + 23400, 1)],
      currencies: [],
      fxMetas: [],
      nowSec: 0,
    });
    // Lunes 2/11 (EST) a las 14:00 UTC = 09:00 NY: aun no tocaba abrir.
    assert.deepEqual(bolsasCerradasHoy(p, ["X"], Date.parse("2026-11-02T14:00:00Z") / 1000), []);
    assert.equal(bolsasCerradasHoy(p, ["X"], Date.parse("2026-11-02T14:31:00Z") / 1000).length, 1);
  });
}

// ------------------------------------------------- posiciones que se enseñan
//
// La tabla del Dashboard y la ficha de una posicion leen la MISMA regla.
test("posiciones que se enseñan: abierto, las revaloradas; cerrado, las del sync con el cambio del dia", () => {
  const sync = [
    { ticker: "A", mkt_eur: 100, pnl_eur: 10, weight_pct: 50, day_eur: null },
    { ticker: "B", mkt_eur: 100, pnl_eur: -5, weight_pct: 50, day_eur: null },
  ];
  const vivas = [
    { ticker: "A", mkt_eur: 110, pnl_eur: 20, weight_pct: 52, day_eur: 10, day_pct: 10, prev_close: 9 },
    { ticker: "B", mkt_eur: 101, pnl_eur: -4, weight_pct: 48, day_eur: 1, day_pct: 1, prev_close: 99 },
  ];
  // Sin revaloracion: lo del sync, tal cual.
  assert.equal(posicionesAMostrar(sync, { applied: false, positions: [] }, "live"), sync);
  // Abierto: las revaloradas.
  assert.equal(posicionesAMostrar(sync, { applied: true, positions: vivas }, "live"), vivas);
  // Cerrado: valor, P&L y peso del sync; el cambio del dia, de las cotizaciones.
  const cerrado = posicionesAMostrar(sync, { applied: true, positions: vivas }, "closed");
  assert.deepEqual(cerrado[0], { ...sync[0], day_eur: 10, day_pct: 10, prev_close: 9 });
  assert.equal(cerrado[1].mkt_eur, 100);
  assert.equal(cerrado[1].day_eur, 1);
});

// ------------------------------------------------ pre-market y after-hours
//
// Con el mercado cerrado las acciones se siguen moviendo. El ultimo precio de
// pre-market o after-hours pasa a ser el precio de ahora, medido contra el ultimo
// cierre OFICIAL. Datos de AMZN del miercoles 25/11/2026 (medidos en Yahoo):
// cerro a 244,43 y en after-hours llego a 246,77.
{
  const pre = { start: 1795597200, end: 1795617000 }; // 04:00-09:30 ET
  const reg = { start: 1795617000, end: 1795640400 }; // 09:30-16:00 ET
  const post = { start: 1795640400, end: 1795654800 }; // 16:00-20:00 ET
  const T = { pre, regular: reg, post };
  const res = {
    meta: { regularMarketPrice: 244.43, regularMarketTime: reg.end, currentTradingPeriod: T },
    timestamp: [reg.end - 60, post.start + 60, post.start + 3600, post.start + 7200],
    indicators: { quote: [{ close: [244.4, 245.1, null, 246.77] }] },
  };

  test("after-hours: el ultimo precio de la ventana, y solo si ahora estamos en ella", () => {
    const e = extendida(res, post.start + 7300);
    assert.deepEqual(e, { price: 246.77, at: post.start + 7200, start: pre.start, end: post.end, fase: "post" });
    // Dentro de la sesion regular manda el precio oficial.
    assert.equal(extendida(res, reg.start + 600), null);
    // Cerrada del todo (despues del after-hours) o de noche: nada.
    assert.equal(extendida(res, post.end + 60), null);
  });

  test("pre-market: una vela de un dia anterior no cuenta", () => {
    // Es el pre-market de la jornada siguiente: las velas de ayer no son de esta ventana.
    const manana = { ...T, pre: { start: pre.start + 86400, end: reg.start + 86400 },
      regular: { start: reg.start + 86400, end: reg.end + 86400 },
      post: { start: post.start + 86400, end: post.end + 86400 } };
    const r = { ...res, meta: { ...res.meta, currentTradingPeriod: manana } };
    assert.equal(extendida(r, pre.start + 86400 + 3600), null);
    // Con una vela de esta ventana, si cuenta.
    const con = { ...r, timestamp: [...res.timestamp, pre.start + 86400 + 1800],
      indicators: { quote: [{ close: [244.4, 245.1, null, 246.77, 248.0] }] } };
    assert.equal(extendida(con, pre.start + 86400 + 3600).price, 248.0);
  });

  test("el precio de pre-market entra en el valor y en el Today, contra el ultimo cierre oficial", () => {
    const metas = [{ ...res.meta, chartPreviousClose: 252.29, currency: "EUR", ext: extendida(res, post.start + 7300) }];
    const payload = armarPayload({ holdings: [{ ticker: "AMZN", currency: "EUR" }], metas, currencies: [], fxMetas: [], nowSec: post.start + 7300 });
    const q = payload.quotes.AMZN;
    assert.equal(q.price, 246.77);
    assert.equal(q.prevClose, 244.43); // el cierre oficial, no el de antes de ayer
    assert.equal(q.ext, true);
    assert.equal(marketStatus(payload, post.start + 7300), "live"); // cuenta como abierto
    const pos = [{ ticker: "AMZN", currency: "EUR", units: 10, mkt_eur: 2444.3, cost_eur: 2000, pnl_eur: 444.3, pnl_pct: 22, weight_pct: 100 }];
    const v = revalue(pos, payload, 0);
    assert.ok(Math.abs(v.totalEur - 2467.7) < 1e-9);
    assert.ok(Math.abs(v.dayEur - 23.4) < 1e-9); // 10 x (246,77 - 244,43)
    // Sin velas fuera de sesion, todo como antes.
    const sin = armarPayload({ holdings: [{ ticker: "AMZN", currency: "EUR" }], metas: [{ ...res.meta, chartPreviousClose: 252.29, currency: "EUR", ext: null }], currencies: [], fxMetas: [], nowSec: post.end + 60 });
    assert.equal(sin.quotes.AMZN.price, 244.43);
    assert.equal(sin.quotes.AMZN.ext, undefined);
  });
}

// ----------------------------- pre-market desde la cotizacion de Yahoo (v7/quote)
//
// Valores REALES del viernes 27/11/2026 a las 12:45 UTC: Yahoo no tenia velas de
// pre-market, pero la cotizacion si lo tenia.
{
  const reg = { start: 1795790400, end: 1795805000 };
  const meta = {
    regularMarketPrice: 244.43,
    regularMarketTime: 1795640400,
    currentTradingPeriod: {
      pre: { start: 1795770000, end: reg.start },
      regular: reg,
      post: { start: reg.end, end: 1795820000 },
    },
  };
  const ahora = 1795779900;
  test("la cotizacion de Yahoo da el pre-market aunque el grafico no tenga velas", () => {
    const q = { marketState: "PRE", preMarketPrice: 250.0, preMarketTime: 1795779900 - 30 };
    assert.deepEqual(extDeCotizacion(q, meta, ahora), { price: 250.0, at: ahora - 30, start: 1795770000, end: 1795820000, fase: "pre" });
    // Entra en el payload: precio de pre-market, cierre oficial como base.
    const p = armarPayload({ holdings: [{ ticker: "AMZN", currency: "EUR" }],
      metas: [{ ...meta, chartPreviousClose: 252.29, currency: "EUR", ext: extDeCotizacion(q, meta, ahora) }],
      currencies: [], fxMetas: [], nowSec: ahora });
    assert.equal(p.quotes.AMZN.price, 250.0);
    assert.equal(p.quotes.AMZN.prevClose, 244.43);
    assert.ok(Math.abs((250.0 / 244.43 - 1) * 100 - 2.2788) < 1e-3); // el +2,28% de Yahoo
  });

  test("solo en PRE o POST, y con un precio posterior al ultimo cierre", () => {
    const base = { preMarketPrice: 250, preMarketTime: ahora - 30, postMarketPrice: 247, postMarketTime: ahora - 30 };
    assert.equal(extDeCotizacion({ ...base, marketState: "REGULAR" }, meta, ahora), null);
    assert.equal(extDeCotizacion({ ...base, marketState: "CLOSED" }, meta, ahora), null);
    assert.equal(extDeCotizacion({ ...base, marketState: "POST" }, meta, ahora).price, 247);
    // Un pre-market de AYER (anterior al ultimo cierre) no cuenta.
    assert.equal(extDeCotizacion({ marketState: "PRE", preMarketPrice: 250, preMarketTime: 1795640000 }, meta, ahora), null);
    // Sin precio, o con un precio del futuro.
    assert.equal(extDeCotizacion({ marketState: "PRE" }, meta, ahora), null);
    assert.equal(extDeCotizacion({ marketState: "PRE", preMarketPrice: 250, preMarketTime: ahora + 600 }, meta, ahora), null);
    assert.equal(extDeCotizacion(null, meta, ahora), null);
  });
}

// ---------------------------------------- la curva de hoy con pre-market sin velas
//
// Yahoo da el ULTIMO precio de pre-market de una accion pero no sus velas. Sin
// tratamiento, la curva la dejaba plana en el cierre y todo el movimiento saltaba en
// el ultimo punto (la linea "plana y de repente un repunte").
{
  const { buildCurve } = await import("./intraday.ts");
  const ini = Date.parse("2026-11-27T08:00:00Z") / 1000;     // abre Milan
  const preIni = Date.parse("2026-11-27T09:00:00Z") / 1000;  // abre el pre-market de EE. UU.
  const ahora = Date.parse("2026-11-27T13:00:00Z") / 1000;
  const posiciones = [
    { ticker: "GDX.MI", currency: "EUR", units: 10 },
    { ticker: "AMZN", currency: "EUR", units: 10 },
  ];
  const quotes = {
    quotes: {
      "GDX.MI": { price: 80, at: ahora - 60, prevClose: 76, session: { start: ini, end: ini + 30600 }, currency: "EUR" },
      AMZN: { price: 250, at: ahora, prevClose: 244, session: { start: preIni, end: preIni + 57600 }, currency: "EUR", ext: true },
    },
    fx: {}, fetchedAt: ahora,
  };
  // Milan tiene velas (de 08:00 a 12:55, planas a 80, su precio de ahora); Amazon, ninguna.
  const gdx = []; for (let t = ini; t < ahora - 300; t += 300) gdx.push([t, 80]);
  const bars = { bars: { "GDX.MI": gdx, AMZN: [] }, fetchedAt: ahora };
  const total = 10 * 80 + 10 * 250;
  const curva = buildCurve({ positions: posiciones, quotes, bars, cashEur: 0, totalEur: total });

  test("pre-market sin velas: la accion sube en rampa desde que abrio, no de golpe al final", () => {
    assert.ok(curva);
    assert.equal(curva.at(-1).value, total);
    const antes = curva.filter((p) => Date.parse(p.date) / 1000 <= preIni);
    const despues = curva.filter((p) => Date.parse(p.date) / 1000 > preIni);
    // Antes de que abriera el pre-market, Amazon esta en su cierre y nada es estimado.
    assert.ok(antes.every((p) => !p.est));
    // Despues sube de forma gradual: sin ningun salto mayor que un par de pasos de la rampa.
    const pasos = despues.slice(1).map((p, i) => p.value - despues[i].value);
    const mayor = Math.max(...pasos.map(Math.abs));
    assert.ok(mayor < 0.1 * (250 - 244) * 10 + 5, `salto de ${mayor}`);
    // Y los puntos del tramo estan marcados como estimados.
    assert.ok(despues.every((p) => p.est));
    // Los extremos son reales: el ultimo es el KPI, y justo al abrir esta en el cierre.
    assert.ok(Math.abs(antes.at(-1).value - (10 * 80 + 10 * 244)) < 1e-6);
  });

  test("si la accion SI tiene velas de pre-market, se usan y no se estima desde antes", () => {
    const conVelas = { bars: { "GDX.MI": gdx, AMZN: [[preIni, 245], [ahora - 600, 249]] }, fetchedAt: ahora };
    const c = buildCurve({ positions: posiciones, quotes, bars: conVelas, cashEur: 0, totalEur: total });
    const alAbrir = c.find((p) => Date.parse(p.date) / 1000 >= preIni);
    assert.ok(Math.abs(alAbrir.value - (10 * 80 + 10 * 245)) < 1e-6); // la vela real, no el cierre
    // Solo el ultimo tramo (de la ultima vela a ahora) es estimado.
    const primeraEst = c.findIndex((p) => p.est);
    assert.ok(Date.parse(c[primeraEst].date) / 1000 >= ahora - 600);
  });
}

// ---------------------------------------- la base del dia es ESTATICA aunque se mueva el dolar
//
// "prev. close" del grafico = total - dayEur. Convertirlo todo con el cambio de ahora
// lo movia con cada tick del EUR/USD. El cierre anterior se convierte con el cambio
// de AYER (fxPrev), asi que la base no depende del cambio de ahora, y el Today sigue
// siendo lo que ha ganado la cartera en euros.
{
  const ahora = Date.parse("2026-11-27T15:00:00Z") / 1000;
  const posiciones = [
    { ticker: "AMZN", currency: "USD", units: 10, cost_eur: 0, mkt_eur: 0, pnl_eur: 0, pnl_pct: 0, weight_pct: 0 },
    { ticker: "GDX.MI", currency: "EUR", units: 10, cost_eur: 0, mkt_eur: 0, pnl_eur: 0, pnl_pct: 0, weight_pct: 0 },
  ];
  const payload = (fx) => ({
    quotes: {
      AMZN: { price: 250, at: ahora, prevClose: 240, session: null, currency: "USD" },
      "GDX.MI": { price: 80, at: ahora, prevClose: 76, session: null, currency: "EUR" },
    },
    fx: { USD: fx },
    fxPrev: { USD: 1.2 },
    fetchedAt: ahora,
  });

  test("el Today incluye el efecto del cambio y es ahora - ayer, con cada cierre a su cambio", () => {
    const v = revalue(posiciones, payload(1.25), 100);
    const ahoraEur = (10 * 250) / 1.25 + 10 * 80 + 100;
    const ayerEur = (10 * 240) / 1.2 + 10 * 76 + 100;
    assert.ok(Math.abs(v.totalEur - ahoraEur) < 1e-9);
    assert.ok(Math.abs(v.dayEur - (ahoraEur - ayerEur)) < 1e-9);
  });

  test("la base (total - dayEur) NO se mueve con el cambio de ahora", () => {
    const bases = [1.18, 1.22, 1.25, 1.31].map((fx) => {
      const v = revalue(posiciones, payload(fx), 100);
      return v.totalEur - v.dayEur;
    });
    for (const b of bases) assert.ok(Math.abs(b - bases[0]) < 1e-9, `base ${b} != ${bases[0]}`);
  });

  test("las filas suman el Today y cada % es el de su propio euro", () => {
    const v = revalue(posiciones, payload(1.25), 100);
    const suma = v.positions.reduce((a, p) => a + (p.day_eur ?? 0), 0);
    assert.ok(Math.abs(suma - v.dayEur) < 1e-9);
    const amzn = v.positions.find((p) => p.ticker === "AMZN");
    const ayer = (10 * 240) / 1.2;
    assert.ok(Math.abs(amzn.day_pct - (amzn.day_eur / ayer) * 100) < 1e-9);
  });

  test("sin cambio de ayer en la respuesta, se usa el de ahora (comportamiento anterior)", () => {
    const p = payload(1.25);
    delete p.fxPrev;
    const v = revalue(posiciones, p, 100);
    const esperado = (10 * (250 - 240)) / 1.25 + 10 * (80 - 76);
    assert.ok(Math.abs(v.dayEur - esperado) < 1e-9);
  });
}


// ---- estado de las bolsas (el chip de la cabecera) ------------------------------
// Todo sale de la sesion que da Yahoo, sin horarios escritos a mano: abierta,
// cerrada con la apertura aun por llegar, cerrada sin saber la proxima, y
// pre-market / after-hours.
{
  const T0 = Date.parse("2026-11-27T14:30:00Z") / 1000; // 09:30 en Nueva York
  const NY = { start: T0, end: T0 + 23400 };
  const MI = { start: T0 - 19800, end: T0 + 3600 }; // 09:00-15:30 UTC, mas o menos
  const cot = (tz, exchange, session, extra = {}) => ({
    price: 1, prevClose: 1, at: T0, session, currency: "EUR", tz, exchange, ...extra,
  });
  const payload = {
    quotes: {
      AMZN: cot("America/New_York", "NasdaqGS", NY),
      VST: cot("America/New_York", "NYSE", NY),
      "GDX.MI": cot("Europe/Rome", "Milan", MI),
      FONDO: cot(null, null, null),
    },
    fx: {},
    fetchedAt: T0,
  };
  const todos = ["AMZN", "VST", "GDX.MI", "FONDO"];

  test("con la sesion en curso: abierta, y cuanto falta para el cierre", () => {
    const e = estadoBolsas(payload, todos, T0 + 3600);
    const ny = e.find((x) => x.nombre === "New York");
    assert.equal(ny.fase, "open");
    assert.equal(ny.enSeg, 23400 - 3600);
    assert.equal(cuentaAtras(ny.enSeg), "5h 30m");
    // NYSE y Nasdaq: una sola fila, con el nombre de la ciudad y los dos tickers.
    assert.deepEqual(ny.tickers, ["AMZN", "VST"]);
  });

  test("una fila por bolsa, en el orden de los tickers; los fondos no entran", () => {
    const e = estadoBolsas(payload, todos, T0 + 60);
    assert.deepEqual(e.map((x) => x.nombre), ["New York", "Milan"]);
    assert.ok(!e.flatMap((x) => x.tickers).includes("FONDO"));
  });

  test("la cabecera elige la abierta que mas pesa (la primera de la lista)", () => {
    const r = resumenMercado(estadoBolsas(payload, todos, T0 + 60));
    assert.equal(r.fase, "open");
    assert.equal(r.nombre, "New York");
    // Si solo Milan esta abierta (NY aun no), manda Milan.
    const r2 = resumenMercado(estadoBolsas(payload, todos, T0 - 3600));
    assert.equal(r2.nombre, "Milan");
  });

  test("cerrada con la apertura por llegar: cuenta atras hasta ella", () => {
    const e = estadoBolsas(payload, ["AMZN"], T0 - 7500);
    assert.equal(e[0].fase, "closed");
    assert.equal(e[0].enSeg, 7500);
    const r = resumenMercado(e);
    assert.deepEqual([r.fase, r.nombre, cuentaAtras(r.enSeg)], ["closed", "New York", "2h 5m"]);
  });

  test("cerrada con la sesion de hoy ya terminada: no se inventa la proxima apertura", () => {
    const e = estadoBolsas(payload, ["AMZN"], NY.end + 600);
    assert.equal(e[0].fase, "closed");
    assert.equal(e[0].enSeg, null);
    const r = resumenMercado(e);
    assert.deepEqual([r.fase, r.nombre, r.enSeg], ["closed", null, null]);
  });

  test("pre-market y after-hours: su fase, y sin cuenta atras (la sesion regular ya no es la vigente)", () => {
    const ext = {
      AMZN: cot("America/New_York", "NasdaqGS", { start: T0 - 19800, end: T0 + 23400 + 16200 }, { ext: true, extFase: "pre" }),
    };
    const e = estadoBolsas({ ...payload, quotes: ext }, ["AMZN"], T0 - 3600);
    assert.deepEqual([e[0].fase, e[0].enSeg], ["pre", null]);
    const post = estadoBolsas(
      { ...payload, quotes: { AMZN: { ...ext.AMZN, extFase: "post" } } }, ["AMZN"], T0 + 24000,
    );
    assert.deepEqual([post[0].fase, post[0].enSeg], ["post", null]);
  });

  test("las bolsas de EEUU se llaman New York aunque solo haya una (no 'NasdaqGS')", () => {
    const solo = { ...payload, quotes: { AMZN: cot("America/New_York", "NasdaqGS", NY) } };
    assert.equal(estadoBolsas(solo, ["AMZN"], T0 + 60)[0].nombre, "New York");
    // Y lo mismo dice el aviso de festivo: un solo nombre en toda la app.
    const nyse = { ...payload, quotes: { VST: cot("America/New_York", "NYSE", NY) } };
    assert.equal(estadoBolsas(nyse, ["VST"], T0 + 60)[0].nombre, "New York");
    // Las demas bolsas conservan el nombre de Yahoo: la ciudad de la zona seria
    // otra (Europe/Rome para Milan).
    assert.equal(estadoBolsas(payload, ["GDX.MI"], T0)[0].nombre, "Milan");
  });

  test("sin cotizaciones: nada que decir", () => {
    assert.deepEqual(estadoBolsas(null, todos, T0), []);
    assert.deepEqual(resumenMercado([]), { fase: "closed", nombre: null, enSeg: null });
  });

  test("cuentaAtras", () => {
    assert.equal(cuentaAtras(20), "<1m");
    assert.equal(cuentaAtras(45 * 60), "45m");
    assert.equal(cuentaAtras(3600), "1h");
    assert.equal(cuentaAtras(2 * 3600 + 10 * 60), "2h 10m");
    assert.equal(cuentaAtras(24 * 3600), "1d");
    assert.equal(cuentaAtras(41 * 3600), "1d 17h");
  });
}

// ---- por que se mueve hoy ----
{
  const T = 1_798_000_000;
  const q = (price, prevClose, extra = {}) => ({ price, prevClose, at: T, session: null, currency: "USD", ...extra });
  const pos = (ticker, units, currency) => ({ ticker, units, currency, description: ticker, cost_eur: 100 });
  const cartera = [pos("AMZN", 40, "USD"), pos("NVDA", 25, "USD"), pos("NOVO", 30, "EUR"), pos("DSV", 4, "DKK")];
  const payload = {
    quotes: { AMZN: q(258.5, 250), NVDA: q(181, 180), NOVO: q(37.56, 40), DSV: q(1500, 1510) },
    fx: { USD: 1.12, DKK: 7.46 },
    fxPrev: { USD: 1.1, DKK: 7.45 },
    fetchedAt: T,
  };

  test("las partes del dia suman el Today, con cada divisa en su fila", () => {
    const v = revalue(cartera, payload, 1000);
    const partes = partesDelDia(v.positions, payload);
    const suma = partes.reduce((a, p) => a + p.eur, 0);
    assert.ok(Math.abs(suma - v.dayEur) < 1e-9);
    assert.deepEqual(partes.filter((p) => !p.ticker).map((p) => p.moneda).sort(), ["DKK", "USD"]);
    const amzn = partes.find((p) => p.ticker === "AMZN");
    // El precio, al cambio de ahora: 40 x 8,50 $ / 1,12.
    assert.ok(Math.abs(amzn.eur - (40 * 8.5) / 1.12) < 1e-9);
    assert.ok(Math.abs(amzn.pct - 3.4) < 1e-9);
    assert.equal(amzn.conDivisa, v.positions[0].day_eur);
    // El dolar se ha abaratado: resta, y su % es el de un dolar en euros.
    const usd = partes.find((p) => p.id === "d-USD");
    assert.ok(usd.eur < 0 && Math.abs(usd.pct - (1.1 / 1.12 - 1) * 100) < 1e-9);
    assert.deepEqual(partes.map((p) => p.eur), partes.map((p) => p.eur).sort((a, b) => b - a));
  });

  test("en pantalla suman al centimo, y ninguna fila se aparta mas de uno", () => {
    const p = (...eur) => eur.map((e, i) => ({ id: `${i}`, eur: e }));
    const suma = (x) => Math.round(x.reduce((a, y) => a + y.eur, 0) * 100) / 100;
    assert.deepEqual(aCentimos(p(1.004, 1.004, -0.504), 1.504).map((x) => x.eur), [1, 1, -0.5]);
    const a = aCentimos(p(1.004, 1.004, 1.004), 3.012);
    assert.equal(suma(a), 3.01);
    for (const x of a) assert.ok(Math.abs(x.eur - 1.004) < 0.01);
    const b = aCentimos(p(-1.004, -1.004, -1.004), -3.012);
    assert.equal(suma(b), -3.01);
  });

  test("lo que hoy no ha operado solo se mueve por la divisa", () => {
    const p = { ...payload, quotes: { ...payload.quotes, AMZN: q(258.5, 250, { at: T - 2 * 86400 }) } };
    const v = revalue(cartera, p, 0);
    const amzn = partesDelDia(v.positions, p).find((x) => x.ticker === "AMZN");
    assert.ok(Math.abs(amzn.eur) < 1e-9 && Math.abs(amzn.pct) < 1e-9);
  });

  test("sin una cifra del dia no hay partes: a medias no", () => {
    const v = revalue(cartera, { ...payload, quotes: { ...payload.quotes, NVDA: q(181, null) } }, 0);
    assert.deepEqual(partesDelDia(v.positions, payload), []);
  });

  test("en after-hours, soloRegular da lo mismo que el aviso del cierre", () => {
    const metas = [
      { regularMarketPrice: 258.5, regularMarketTime: T, chartPreviousClose: 250, currency: "USD" },
      { regularMarketPrice: 37.56, regularMarketTime: T - 9000, chartPreviousClose: 40, currency: "EUR" },
    ];
    const args = { holdings: [{ ticker: "AMZN", currency: "USD" }, { ticker: "NOVO", currency: "EUR" }], currencies: ["USD"], fxMetas: [{ regularMarketPrice: 1.12, chartPreviousClose: 1.1 }], nowSec: T + 900 };
    const ext = { price: 260, at: T + 800, start: T, end: T + 14400, fase: "post" };
    const aviso = armarPayload({ ...args, metas });
    const app = armarPayload({ ...args, metas: [{ ...metas[0], ext }, metas[1]] });
    const dos = [cartera[0], cartera[2]];
    assert.equal(revalue(dos, soloRegular(app), 10).dayEur, revalue(dos, aviso, 10).dayEur);
    assert.notEqual(revalue(dos, app, 10).dayEur, revalue(dos, aviso, 10).dayEur);
    assert.equal(soloRegular(aviso), null, "sin after-hours no hay a que volver");
    const pre = armarPayload({ ...args, metas: [{ ...metas[0], ext: { ...ext, fase: "pre" } }, metas[1]] });
    assert.equal(soloRegular(pre), null);
  });
}

test("armarPayload: Londres cotiza en peniques y aqui solo hay libras", () => {
  const p = armarPayload({
    holdings: [{ ticker: "VOD.L", currency: "GBP" }],
    metas: [{ regularMarketPrice: 80, chartPreviousClose: 79, currency: "GBp", ext: { price: 81, at: 5, start: 1, end: 9, fase: "post" } }],
    currencies: ["GBP"],
    fxMetas: [{ regularMarketPrice: 0.8, chartPreviousClose: 0.8 }],
    nowSec: 1,
  });
  const q = p.quotes["VOD.L"];
  assert.deepEqual([q.price, q.prevClose, q.currency, q.menor], [0.81, 0.8, "GBP", 100]);
  // 1.000 titulos a 0,81 libras, a 0,80 libras por euro: 1.012,50. En peniques salian 101.250.
  const r = revalue([{ ticker: "VOD.L", units: 1000, currency: "GBP", cost_eur: 900 }], p, 0);
  cerca(r.totalEur, 1012.5);
});
