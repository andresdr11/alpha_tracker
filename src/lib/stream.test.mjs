// Pruebas del streamer de Yahoo: decodificar sus mensajes y mezclar los ticks con
// el payload del sondeo. Sin red.
//
// Los mensajes son reales, capturados el viernes 27/11/2026 a las 14:21 UTC
// (pre-market en Nueva York): NVDA en pre-market y EURUSD=X en sesion.
import test from "node:test";
import assert from "node:assert/strict";

import { decodificarTick, leerMensaje, aplicarTicks, suscripcion, simboloFx } from "./stream.ts";
import { revalue } from "./market.ts";

const NVDA_PRE = "CgROVkRBFboKGEMY0NuO1sNoKgNOTVMwCDgARYAS6z9lQHsvQNgBBPUCQHsvQP0CgBLrPw==";
const EURUSD = "CghFVVJVU0Q9WBWvJYw/GNDbjtbDaCoDQ0NZMA44AUWd5GC+ZQDwHbvYAQj1AgDwHbv9Ap3kYL4=";
const T = Date.parse("2026-11-27T14:21:21Z") / 1000;

test("decodifica un tick real de pre-market", () => {
  assert.deepEqual(decodificarTick(NVDA_PRE), { id: "NVDA", price: 152.0419, at: T, fase: "pre" });
});

test("decodifica un cambio de divisa en sesion, sin ruido de float32", () => {
  assert.deepEqual(decodificarTick(EURUSD), { id: "EURUSD=X", price: 1.0949, at: T, fase: "regular" });
});

test("lee el sobre JSON del socket", () => {
  assert.equal(leerMensaje(JSON.stringify({ type: "pricing", message: EURUSD }))?.id, "EURUSD=X");
});

test("un mensaje raro se ignora, no lanza", () => {
  for (const m of ["", "AAAA", "////", "CgROVkRB"]) assert.equal(decodificarTick(m), null);
  for (const m of [null, 42, "no es json", "{}", '{"message":5}']) assert.equal(leerMensaje(m), null);
});

// ---------------------------------------------------------------- la mezcla

const S = (iso) => Date.parse(iso) / 1000;
const regular = { start: S("2026-11-27T14:30:00Z"), end: S("2026-11-27T18:00:00Z") };
const milan = { start: S("2026-11-27T08:00:00Z"), end: S("2026-11-27T16:30:00Z") };
const jornadaAmpliada = { start: S("2026-11-27T09:00:00Z"), end: S("2026-11-27T22:00:00Z") };

const positions = [
  { ticker: "NVDA", yf_symbol: "NVDA", currency: "USD", units: 10 },
  { ticker: "ENI", yf_symbol: "ENI.MI", currency: "EUR", units: 100 },
  { ticker: "FONDO", yf_symbol: "0P0001XYZ.F", currency: "EUR", units: 50 },
];

function payload(over = {}) {
  return {
    fetchedAt: S("2026-11-27T15:00:00Z"),
    fx: { USD: 1.09 },
    quotes: {
      NVDA: { price: 150, at: S("2026-11-27T15:00:00Z"), prevClose: 148, session: regular, currency: "USD" },
      ENI: { price: 14, at: S("2026-11-27T15:00:00Z"), prevClose: 13.9, session: milan, currency: "EUR" },
      FONDO: { price: 10, at: S("2026-11-26T20:00:00Z"), prevClose: 9.9, session: null, currency: "EUR" },
      ...over,
    },
  };
}

const tick = (id, price, iso, fase = "regular") => [id, { id, price, at: S(iso), fase }];
const sus = suscripcion(positions);

test("suscribe acciones, fondos y el cambio de cada divisa", () => {
  assert.deepEqual(sus.simbolos, ["0P0001XYZ.F", "ENI.MI", "EURUSD=X", "NVDA"]);
  assert.equal(simboloFx("usd"), "EURUSD=X");
});

test("un tick mas nuevo sustituye precio y hora, y nada mas", () => {
  const p = payload();
  const out = aplicarTicks(p, new Map([tick("NVDA", 151.5, "2026-11-27T15:00:03Z")]), sus);
  assert.deepEqual(out.quotes.NVDA, { ...p.quotes.NVDA, price: 151.5, at: S("2026-11-27T15:00:03Z") });
  assert.equal(out.quotes.ENI, p.quotes.ENI);
  assert.equal(p.quotes.NVDA.price, 150, "no muta el payload del sondeo");
});

test("un tick mas viejo que el sondeo no hace retroceder el precio", () => {
  const p = payload();
  const out = aplicarTicks(p, new Map([tick("NVDA", 149, "2026-11-27T14:59:58Z")]), sus);
  assert.equal(out, p);
});

test("cerrado es cerrado: un tick fuera de la sesion no se aplica", () => {
  const p = payload();
  const out = aplicarTicks(p, new Map([tick("NVDA", 155, "2026-11-27T18:30:00Z")]), sus);
  assert.equal(out.quotes.NVDA.price, 150);
});

test("en pre-market solo valen ticks de pre-market, contra el cierre oficial", () => {
  const ext = { price: 150, at: S("2026-11-27T13:00:00Z"), prevClose: 148, session: jornadaAmpliada, currency: "USD", ext: true, extFase: "pre" };
  const p = payload({ NVDA: ext });
  const pre = aplicarTicks(p, new Map([tick("NVDA", 152, "2026-11-27T13:00:05Z", "pre")]), sus);
  assert.equal(pre.quotes.NVDA.price, 152);
  assert.equal(pre.quotes.NVDA.prevClose, 148);
  assert.equal(pre.quotes.NVDA.ext, true);
  // Un tick de sesion regular con el payload aun en pre: espera al sondeo.
  const reg = aplicarTicks(p, new Map([tick("NVDA", 153, "2026-11-27T14:31:00Z", "regular")]), sus);
  assert.equal(reg.quotes.NVDA.price, 150);
});

test("en sesion regular un tick de after-hours espera al sondeo", () => {
  const p = payload();
  const out = aplicarTicks(p, new Map([tick("NVDA", 160, "2026-11-27T17:59:00Z", "post")]), sus);
  assert.equal(out.quotes.NVDA.price, 150);
});

test("el cambio de divisa se mueve con alguna bolsa abierta, y no con todo cerrado", () => {
  const abierto = aplicarTicks(payload(), new Map([tick("EURUSD=X", 1.1, "2026-11-27T15:00:02Z")]), sus);
  assert.equal(abierto.fx.USD, 1.1);
  const tarde = S("2026-11-27T20:00:00Z");
  const cerrado = payload({
    // Ultima operacion dentro de la sesion, como pasa siempre al cerrar.
    NVDA: { price: 150, at: S("2026-11-27T17:59:59Z"), prevClose: 148, session: regular, currency: "USD" },
    ENI: { price: 14, at: S("2026-11-27T16:29:59Z"), prevClose: 13.9, session: milan, currency: "EUR" },
  });
  const out = aplicarTicks(cerrado, new Map([tick("EURUSD=X", 1.1, "2026-11-27T20:00:00Z")]), sus);
  assert.equal(tarde, S("2026-11-27T20:00:00Z"));
  assert.equal(out.fx.USD, 1.09);
});

test("los fondos se quedan con su liquidativo y revalue cuadra con los ticks", () => {
  const p = payload();
  const out = aplicarTicks(
    p,
    new Map([tick("NVDA", 151.5, "2026-11-27T15:00:03Z"), tick("ENI.MI", 14.2, "2026-11-27T15:00:04Z")]),
    sus,
  );
  assert.equal(out.quotes.FONDO, p.quotes.FONDO);
  const r = revalue(positions, out, 0);
  assert.equal(r.applied, true);
  assert.equal(Math.round(r.totalEur * 100) / 100, Math.round(((10 * 151.5) / 1.09 + 100 * 14.2 + 50 * 10) * 100) / 100);
});

test("sin ticks devuelve el mismo payload (misma identidad: no repinta)", () => {
  const p = payload();
  assert.equal(aplicarTicks(p, new Map(), sus), p);
  assert.equal(aplicarTicks(null, new Map([tick("NVDA", 1, "2026-11-27T15:00:03Z")]), sus), null);
});

test("un tick de Londres llega en peniques y entra en libras", () => {
  const p = payload();
  const q = Object.keys(p.quotes)[0];
  const sim = Object.keys(sus.ticker).find((k) => sus.ticker[k].includes(q));
  const conLibras = { ...p, quotes: { ...p.quotes, [q]: { ...p.quotes[q], menor: 100 } } };
  const out = aplicarTicks(conLibras, new Map([tick(sim, 8100, "2026-11-27T15:00:03Z")]), sus);
  assert.equal(out.quotes[q].price, 81);
});
