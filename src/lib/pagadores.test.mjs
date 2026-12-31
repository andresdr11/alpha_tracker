import { test } from "node:test";
import assert from "node:assert/strict";
import { diasEntre, fechaCorta, fechaLarga, hoyISO, pagadores, textoPagos } from "./pagadores.ts";

const pos = (ticker, anual, extra = {}) => ({
  ticker,
  description: ticker,
  annual_income_eur: anual,
  yield_on_cost_pct: 2,
  next_ex_date: null,
  paid_total_eur: 10,
  cost_eur: 1000,
  ...extra,
});
const ev = (ticker, ex_date, eur, frequency = "quarterly") => ({ ticker, ex_date, estimated_eur: eur, frequency, currency: "EUR" });
const div = { byPosition: [pos("B", 50), pos("A", 96), pos("Z", 0), pos("C", 50)], monthly: [], schedule: [] };

test("solo los que pagan, de mayor a menor y a igualdad por ticker", () => {
  const r = pagadores(div, [], "2026-12-18");
  assert.deepEqual(r.map((p) => p.ticker), ["A", "B", "C"]);
});

test("los proximos pagos son de hoy en adelante, ordenados y como mucho cuatro", () => {
  const d = {
    ...div,
    schedule: [
      ev("A", "2027-12-14", 24),
      ev("A", "2026-11-20", 99),
      ev("A", "2027-03-14", 24),
      ev("A", "2026-12-18", 24),
      ev("A", "2027-06-14", 24),
      ev("A", "2027-09-14", 24),
      ev("B", "2027-01-05", 5),
    ],
  };
  const a = pagadores(d, [], "2026-12-18")[0];
  assert.deepEqual(a.proximos.map((p) => p.fecha), ["2026-12-18", "2027-03-14", "2027-06-14", "2027-09-14"]);
  assert.deepEqual(a.proximos.map((p) => p.dias), [0, 86, 178, 270]);
  assert.equal(pagadores(d, [], "2026-12-18")[1].proximos.length, 1);
});

test("el ultimo cobro es el movimiento div mas reciente de ese ticker y no cuenta el futuro", () => {
  const tx = [
    { date: "2026-09-14", type: "div", ticker: "A", description: "", currency: "EUR", amount_orig: 20, amount_eur: 20 },
    { date: "2026-12-14", type: "div", ticker: "A", description: "", currency: "EUR", amount_orig: 24, amount_eur: 24 },
    { date: "2027-01-01", type: "div", ticker: "A", description: "", currency: "EUR", amount_orig: 1, amount_eur: 1 },
    { date: "2026-12-15", type: "buy", ticker: "A", description: "", currency: "EUR", amount_orig: -5, amount_eur: -5 },
    { date: "2026-12-16", type: "div", ticker: "B", description: "", currency: "EUR", amount_orig: 7, amount_eur: 7 },
  ];
  const r = pagadores(div, tx, "2026-12-18");
  assert.deepEqual(r[0].ultimo, { fecha: "2026-12-14", eur: 24 });
  assert.deepEqual(r[1].ultimo, { fecha: "2026-12-16", eur: 7 });
  assert.equal(r[2].ultimo, null);
});

test("la frecuencia del notebook se traduce y se cuentan los pagos", () => {
  const d = {
    ...div,
    schedule: [ev("A", "2027-03-14", 1, "quarterly"), ev("B", "2027-02-01", 1, "semi-annual"), ev("C", "2027-02-01", 1, "annual")],
  };
  const r = pagadores(d, [], "2026-12-18");
  assert.equal(textoPagos(r[0]), "Quarterly · 4 payments");
  assert.equal(textoPagos(r[1]), "Semi-annual · 2 payments");
  assert.equal(textoPagos(r[2]), "Annual · 1 payment");
  assert.equal(textoPagos({ frecuencia: null, pagosAlAño: null }), "Dividend payer");
  const raro = pagadores({ ...div, schedule: [ev("A", "2027-03-14", 1, "biweekly")] }, [], "2026-12-18")[0];
  assert.equal(textoPagos(raro), "Biweekly");
});

test("los dias se cuentan en calendario, tambien con cambio de hora", () => {
  assert.equal(diasEntre("2026-12-18", "2027-03-14"), 86);
  assert.equal(diasEntre("2027-03-27", "2027-03-29"), 2);
  assert.equal(diasEntre("2026-12-18", "2026-12-18"), 0);
  assert.equal(diasEntre("2027-03-14", "2026-12-18"), -86);
});

test("las fechas se escriben con el nombre del mes, sin zona horaria", () => {
  assert.equal(fechaLarga("2027-03-14"), "14 March 2027");
  assert.equal(fechaCorta("2027-06-05"), "5 Jun");
  assert.equal(hoyISO(new Date(2026, 11, 8, 23, 59)), "2026-12-08");
});
