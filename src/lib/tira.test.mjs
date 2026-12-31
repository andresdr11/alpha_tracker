// Pruebas de la tira de mercado: cuando hay bolsa abierta y como se mezclan los ticks
// del streamer con el sondeo. Sin red.
//
// Las sesiones son las reales de Yahoo (`currentTradingPeriod.regular`) del viernes
// 27/11/2026: Nueva York 14:30-21:00 UTC (9:30-16:00 ET), Europa 08:00-16:30 UTC.
import test from "node:test";
import assert from "node:assert/strict";

import { armarTira, tiraAbierta, itemAbierto, cambioPct, aplicarTicksTira, TIRA } from "./tira.ts";

const S = (iso) => Date.parse(iso) / 1000;
const ny = { regular: { start: S("2026-11-27T14:30:00Z"), end: S("2026-11-27T21:00:00Z") } };
const eu = { regular: { start: S("2026-11-27T08:00:00Z"), end: S("2026-11-27T16:30:00Z") } };
const fx24 = { regular: { start: S("2026-11-26T22:00:00Z"), end: S("2026-11-27T22:00:00Z") } };

const meta = (price, prev, periodo, at = "2026-11-27T15:00:00Z") => ({
  regularMarketPrice: price,
  chartPreviousClose: prev,
  regularMarketTime: S(at),
  currentTradingPeriod: periodo,
});

const metas = () => ({
  "^GSPC": meta(6000, 5970, ny),
  "^IXIC": meta(19500, 19600, ny),
  "^DJI": meta(44000, 44000, ny),
  "^STOXX50E": meta(5000, 4990, eu),
  "^IBEX": meta(12000, 11900, eu),
  "EURUSD=X": meta(1.0949, 1.09, fx24),
});

test("compone los items con precio, cierre anterior y sesion", () => {
  const p = armarTira(metas(), 1);
  assert.equal(Object.keys(p.items).length, 6);
  assert.deepEqual(p.items["^GSPC"].session, ny.regular);
  assert.equal(p.items["^GSPC"].prev, 5970);
});

test("no es todo o nada: el indice que no contesta simplemente no sale", () => {
  const m = metas();
  m["^DJI"] = null;
  m["^IBEX"] = { regularMarketPrice: 12000 }; // sin cierre anterior: no hay cambio que dar
  const p = armarTira(m, 1);
  assert.equal(p.items["^DJI"], undefined);
  assert.equal(p.items["^IBEX"], undefined);
  assert.equal(Object.keys(p.items).length, 4);
});

test("sin ningun indice, null", () => {
  assert.equal(armarTira({}, 1), null);
  assert.equal(armarTira({ "^GSPC": { regularMarketPrice: 0, chartPreviousClose: 5 } }, 1), null);
});

test("el cambio del dia es contra el cierre anterior", () => {
  const p = armarTira(metas(), 1);
  assert.ok(Math.abs(cambioPct(p.items["^GSPC"]) - (30 / 5970) * 100) < 1e-9);
  assert.ok(cambioPct(p.items["^IXIC"]) < 0);
  assert.equal(cambioPct(p.items["^DJI"]), 0);
});

test("hay mercado solo dentro de la sesion regular de algun indice de renta variable", () => {
  const p = armarTira(metas(), 1);
  assert.equal(tiraAbierta(p, S("2026-11-27T15:00:00Z")), true); // NY y Europa
  assert.equal(tiraAbierta(p, S("2026-11-27T08:30:00Z")), true); // solo Europa
  assert.equal(tiraAbierta(p, S("2026-11-27T20:00:00Z")), true); // solo NY
  assert.equal(tiraAbierta(p, S("2026-11-27T21:30:00Z")), false); // todo cerrado
  assert.equal(tiraAbierta(p, S("2026-11-27T07:00:00Z")), false); // antes de abrir
  assert.equal(tiraAbierta(null, S("2026-11-27T15:00:00Z")), false);
});

test("el cambio de divisa cotiza casi 24 h y NO abre la tira por si solo", () => {
  const m = metas();
  for (const s of ["^GSPC", "^IXIC", "^DJI", "^STOXX50E", "^IBEX"]) m[s] = null;
  const p = armarTira(m, 1);
  assert.equal(tiraAbierta(p, S("2026-11-27T15:00:00Z")), false);
});

test("fin de semana: la sesion vigente es la del viernes y la tira no sale", () => {
  const p = armarTira(metas(), 1);
  assert.equal(tiraAbierta(p, S("2026-11-28T15:00:00Z")), false);
  assert.equal(tiraAbierta(p, S("2026-11-29T15:00:00Z")), false);
});

test("una bolsa que ya cerro se marca cerrada aunque la tira siga; el cambio acompaña", () => {
  const p = armarTira(metas(), 1);
  const t = S("2026-11-27T17:00:00Z"); // Europa cerro a las 16:30, NY sigue
  const def = (sim) => TIRA.find((d) => d.sim === sim);
  assert.equal(itemAbierto(def("^GSPC"), p, t), true);
  assert.equal(itemAbierto(def("^IBEX"), p, t), false);
  assert.equal(itemAbierto(def("EURUSD=X"), p, t), true);
});

// ---------------------------------------------------------------- la mezcla

const tick = (id, price, iso) => ({ id, price, at: S(iso), fase: "regular" });
const mapa = (...ts) => new Map(ts.map((t) => [t.id, t]));

test("un tick mas nuevo y dentro de sesion sustituye precio y hora", () => {
  const p = armarTira(metas(), 1);
  const r = aplicarTicksTira(p, mapa(tick("^GSPC", 6010.5, "2026-11-27T15:00:05Z")));
  assert.equal(r.items["^GSPC"].price, 6010.5);
  assert.equal(r.items["^GSPC"].at, S("2026-11-27T15:00:05Z"));
  assert.equal(r.items["^GSPC"].prev, 5970); // el cierre anterior lo manda el sondeo
  assert.equal(r.items["^IXIC"].price, 19500); // lo demas, intacto
  assert.equal(p.items["^GSPC"].price, 6000); // y el original no se muta
});

test("un tick mas viejo que el sondeo no hace retroceder el precio", () => {
  const p = armarTira(metas(), 1);
  const r = aplicarTicksTira(p, mapa(tick("^GSPC", 5900, "2026-11-27T14:59:59Z")));
  assert.equal(r, p);
});

test("fuera de la sesion de su bolsa no se toca nada: cerrado es cerrado", () => {
  const p = armarTira(metas(), 1);
  const r = aplicarTicksTira(p, mapa(tick("^GSPC", 6100, "2026-11-27T22:00:00Z")));
  assert.equal(r, p);
});

test("el cambio de divisa solo necesita ser mas nuevo", () => {
  const p = armarTira(metas(), 1);
  const r = aplicarTicksTira(p, mapa(tick("EURUSD=X", 1.0951, "2026-11-27T23:00:00Z")));
  assert.equal(r.items["EURUSD=X"].price, 1.0951);
});

test("sin ticks o sin payload, devuelve lo que recibe", () => {
  const p = armarTira(metas(), 1);
  assert.equal(aplicarTicksTira(p, new Map()), p);
  assert.equal(aplicarTicksTira(null, mapa(tick("^GSPC", 1, "2026-11-27T15:00:00Z"))), null);
  assert.equal(aplicarTicksTira(p, mapa(tick("NVDA", 1, "2026-11-27T15:00:00Z"))), p);
});
