// Pruebas de la curva de 1D con pre-market y after-hours (vista movil). Sin red.
import test from "node:test";
import assert from "node:assert/strict";

import {
  buildCurve,
  periodoDe,
  periodoReferencia,
  sesionesCurva,
  velasExtendidas,
  velasRegulares,
  SESION,
} from "./intraday.ts";

// Martes 2026-12-01 en Nueva York (UTC-5): pre 04:00, regular 09:30-16:00, post a las 20:00.
const H = 3600;
const D0 = Date.UTC(2026, 11, 1) / 1000; // medianoche UTC del martes
const per = {
  pre: { start: D0 + 9 * H, end: D0 + 14.5 * H },
  regular: { start: D0 + 14.5 * H, end: D0 + 21 * H },
  post: { start: D0 + 21 * H, end: D0 + 25 * H },
};
const res = (ts, close) => ({
  meta: { currentTradingPeriod: per },
  timestamp: ts,
  indicators: { quote: [{ close }] },
});

test("periodoDe exige las tres ventanas", () => {
  assert.deepEqual(periodoDe(res([], [])), per);
  assert.equal(periodoDe({ meta: { currentTradingPeriod: { regular: per.regular } } }), null);
  assert.equal(periodoDe(null), null);
});

test("velasExtendidas: pre y post de hoy y post de ayer; la regular no entra", () => {
  const postAyer = per.post.start - 86400 + 600; // 16:10 ET de ayer
  const preHoy = per.pre.start + 600;
  const reg = per.regular.start + 600;
  const postHoy = per.post.start + 600;
  const noche = per.pre.start - 3 * H; // hueco nocturno: fuera de toda ventana
  const out = velasExtendidas(res([postAyer, noche, preHoy, reg, postHoy], [10, 11, 12, 13, 14]));
  assert.deepEqual(out, [
    [postAyer, 10],
    [preHoy, 12],
    [postHoy, 14],
  ]);
  assert.deepEqual(velasRegulares(res([postAyer, preHoy, reg, postHoy], [10, 12, 13, 14])), [[reg, 13]]);
});

test("velasExtendidas: en lunes el after-hours anterior es el del viernes", () => {
  const lunes = Date.UTC(2026, 11, 7) / 1000;
  const p = {
    pre: { start: lunes + 9 * H, end: lunes + 14.5 * H },
    regular: { start: lunes + 14.5 * H, end: lunes + 21 * H },
    post: { start: lunes + 21 * H, end: lunes + 25 * H },
  };
  const viernesPost = p.post.start - 3 * 86400 + 600;
  const domingo = p.post.start - 86400 + 600;
  const out = velasExtendidas({
    meta: { currentTradingPeriod: p },
    timestamp: [viernesPost, domingo],
    indicators: { quote: [{ close: [5, 6] }] },
  });
  assert.deepEqual(out, [[viernesPost, 5]]);
});

test("velasExtendidas: sin ventanas o sin cierre no devuelve nada", () => {
  assert.deepEqual(velasExtendidas(null), []);
  assert.deepEqual(velasExtendidas(res([per.pre.start + 60], [null])), []);
});

test("sesionesCurva: una por punto y sin bajar nunca", () => {
  const iso = (s) => new Date(s * 1000).toISOString();
  const curva = [
    { date: iso(per.post.start - 86400 + 60), value: 1 },
    { date: iso(per.pre.start + 60), value: 1 },
    { date: iso(per.regular.start), value: 1 },
    { date: iso(per.regular.end - 1), value: 1 },
    { date: iso(per.regular.end), value: 1 },
  ];
  assert.deepEqual(sesionesCurva(curva, per), [SESION.postAnterior, SESION.pre, SESION.regular, SESION.regular, SESION.post]);
  assert.equal(sesionesCurva(curva, null), null);
});

// Una posicion americana en USD (cambio 1) con velas de las tres sesiones.
function escenario({ conExt = true } = {}) {
  const postAyer = per.post.start - 86400 + 300;
  const preHoy = per.pre.start + 300;
  const reg1 = per.regular.start + 300;
  const reg2 = per.regular.start + 600;
  const postHoy = per.post.start + 300;
  return {
    positions: [{ ticker: "AAA", units: 10, currency: "USD" }],
    quotes: {
      quotes: {
        AAA: { price: 112, at: postHoy, prevClose: 100, session: { start: per.pre.start, end: per.post.end }, currency: "USD", ext: true, phase: "post" },
      },
      fx: { USD: 1 },
      fetchedAt: postHoy,
    },
    bars: {
      bars: { AAA: [[reg1, 104], [reg2, 108]] },
      ext: conExt ? { AAA: [[postAyer, 101], [preHoy, 102], [postHoy, 112]] } : undefined,
      periodo: { AAA: per },
      fetchedAt: postHoy,
    },
    cashEur: 50,
    totalEur: 50 + 10 * 112,
    conExtendido: true,
    postHoy,
    postAyer,
  };
}

test("conExtendido: abre en el after-hours de ayer y acaba en el KPI al centimo", () => {
  const e = escenario();
  const curva = buildCurve(e);
  assert.ok(curva && curva.length > 4);
  assert.equal(Date.parse(curva[0].date) / 1000, Math.floor(e.postAyer / 300) * 300);
  assert.equal(curva.at(-1).value, e.totalEur);
  // Las marcas van en orden y sin repetir.
  for (let i = 1; i < curva.length; i++) assert.ok(Date.parse(curva[i].date) > Date.parse(curva[i - 1].date));
  const ses = sesionesCurva(curva, periodoReferencia(e.positions, e.quotes, e.bars));
  assert.equal(ses[0], SESION.postAnterior);
  assert.equal(ses.at(-1), SESION.post);
  assert.ok(ses.includes(SESION.pre) && ses.includes(SESION.regular));
  for (let i = 1; i < ses.length; i++) assert.ok(ses[i] >= ses[i - 1]);
});

test("conExtendido: la noche y el fin de semana sin velas se pliegan, no son una raya plana", () => {
  const e = escenario();
  const curva = buildCurve(e);
  // Cinco velas distintas (+ el punto de ahora): sin pliegue eran cientos de pasos de
  // 5 minutos entre el after-hours de ayer y el pre-market de hoy.
  assert.ok(curva.length <= 6, `salieron ${curva.length} puntos`);
  // Y la rejilla sigue siendo estrictamente creciente, con el ultimo punto en el KPI.
  assert.equal(curva.at(-1).value, e.totalEur);
});

test("conExtendido: el valor de cada tramo es unidades x precio de la vela de esa sesion", () => {
  const e = escenario();
  const curva = buildCurve(e);
  const en = (t) => curva.find((p) => Date.parse(p.date) / 1000 === t).value;
  assert.equal(en(Math.floor(e.postAyer / 300) * 300), 50 + 10 * 101);
  assert.equal(en(per.pre.start + 300), 50 + 10 * 102);
  assert.equal(en(per.regular.start + 600), 50 + 10 * 108);
});

test("sin conExtendido la curva sigue recortada a hoy y a la sesion regular de las velas", () => {
  const e = escenario();
  const resto = { ...e, conExtendido: false };
  // Cotizacion de la sesion regular: sin lo extendido no hay mas que las dos velas.
  const quotes = {
    ...e.quotes,
    quotes: { AAA: { ...e.quotes.quotes.AAA, price: 108, at: per.regular.start + 600, ext: false } },
  };
  const curva = buildCurve({ ...resto, quotes, totalEur: 50 + 10 * 108 });
  assert.ok(curva);
  assert.ok(curva.every((p) => Date.parse(p.date) / 1000 >= per.regular.start));
});

test("conExtendido sin velas extendidas no rompe: rampa hasta el precio y mismo KPI", () => {
  const e = escenario({ conExt: false });
  const curva = buildCurve(e);
  assert.ok(curva);
  assert.equal(curva.at(-1).value, e.totalEur);
});

test("periodoReferencia elige la posicion de mas peso", () => {
  const e = escenario();
  const otro = { ...per, post: { start: 1, end: 2 } };
  const positions = [...e.positions, { ticker: "BBB", units: 1, currency: "USD" }];
  const quotes = { ...e.quotes, quotes: { ...e.quotes.quotes, BBB: { ...e.quotes.quotes.AAA, price: 5 } } };
  const bars = { ...e.bars, periodo: { AAA: per, BBB: otro } };
  assert.equal(periodoReferencia(positions, quotes, bars), per);
  assert.equal(periodoReferencia(positions, quotes, { ...bars, periodo: undefined }), null);
});
