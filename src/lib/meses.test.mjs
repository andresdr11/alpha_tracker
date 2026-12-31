import { test } from "node:test";
import assert from "node:assert/strict";
import { acumuladoAnual, añosConDatos, maximoAbs, mesesDelAño, resumenMeses, totalDelAño, valorMes } from "./meses.ts";

const celdas = [
  { year: 2025, month: 11, pct: 10, eur: 100 },
  { year: 2025, month: 12, pct: -5, eur: -60 },
  { year: 2026, month: 1, pct: 2, eur: 30 },
  { year: 2026, month: 2, pct: null, eur: 4 },
];
const cerca = (a, b) => Math.abs(a - b) < 1e-9;

test("en % los meses se encadenan y en euros se suman", () => {
  const p = resumenMeses(celdas, "pct");
  assert.ok(cerca(p.total, (1.1 * 0.95 * 1.02 - 1) * 100));
  const e = resumenMeses(celdas, "eur");
  assert.equal(e.total, 74);
});

test("un mes sin % no cuenta en % pero si en euros", () => {
  assert.equal(valorMes(celdas[3], "pct"), null);
  assert.equal(valorMes(celdas[3], "eur"), 4);
  assert.ok(cerca(resumenMeses(celdas, "pct").media, (10 - 5 + 2) / 3));
  assert.equal(resumenMeses(celdas, "eur").media, 74 / 4);
});

test("mejor y peor mes en el modo pedido", () => {
  const p = resumenMeses(celdas, "pct");
  assert.equal(p.mejor.celda.month, 11);
  assert.equal(p.peor.celda.month, 12);
  const e = resumenMeses(celdas, "eur");
  assert.equal(e.mejor.valor, 100);
  assert.equal(e.peor.valor, -60);
});

test("sin meses no hay mejor ni peor", () => {
  const r = resumenMeses([], "pct");
  assert.equal(r.mejor, null);
  assert.equal(r.total, 0);
});

test("el acumulado del año solo mira ese año hasta ese mes", () => {
  assert.ok(cerca(acumuladoAnual(celdas, 2025, 12, "pct"), (1.1 * 0.95 - 1) * 100));
  assert.equal(acumuladoAnual(celdas, 2025, 11, "eur"), 100);
  assert.equal(acumuladoAnual(celdas, 2026, 2, "eur"), 34);
  assert.equal(acumuladoAnual(celdas, 2024, 5, "pct"), null);
});

test("años con datos: solo los que tienen algun mes, en orden", () => {
  assert.deepEqual(añosConDatos(celdas), [2025, 2026]);
  assert.deepEqual(añosConDatos([...celdas, { year: 2024, month: 5, pct: null, eur: 0 }]), [2025, 2026]);
  assert.deepEqual(añosConDatos([]), []);
});

test("el total del año es lo acumulado a diciembre, en % encadenado y en euros sumado", () => {
  assert.ok(cerca(totalDelAño(celdas, 2025, "pct"), (1.1 * 0.95 - 1) * 100));
  assert.equal(totalDelAño(celdas, 2025, "eur"), 40);
  // Un mes sin % no cuenta en %: el año en curso es solo enero.
  assert.ok(cerca(totalDelAño(celdas, 2026, "pct"), 2));
  assert.equal(totalDelAño(celdas, 2026, "eur"), 34);
  assert.equal(totalDelAño(celdas, 2023, "pct"), null);
});

test("meses de un año y escala de las barras", () => {
  assert.deepEqual(mesesDelAño(celdas, 2025).map((c) => c.month), [11, 12]);
  assert.equal(maximoAbs(mesesDelAño(celdas, 2025), "pct"), 10);
  assert.equal(maximoAbs(mesesDelAño(celdas, 2025), "eur"), 100);
  assert.equal(maximoAbs([], "pct"), 0);
});
