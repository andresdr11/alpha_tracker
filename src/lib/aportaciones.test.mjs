import { test } from "node:test";
import assert from "node:assert/strict";
import { años, casillas, deEsePeriodo, diaSemana, limites, mesVecino, movimientos, sumar } from "./aportaciones.ts";

const filas = [
  { date: "2026-10-23", type: "wdw", amount_eur: -300 },
  { date: "2026-10-15T09:30:00", type: "dep", amount_eur: 400.1 },
  { date: "2026-10-02", type: "dep", amount_eur: 500.2 },
  { date: "2026-10-05", type: "buy", amount_eur: -900 },
  { date: "2025-11-30", type: "dep", amount_eur: 1500 },
  { date: "2026-07-01", type: "wdw", amount_eur: -500 },
  { date: "2026-07-01", type: "dep", amount_eur: null },
];
const lista = movimientos(filas);
const l = limites(lista, "2026-12-22");

test("solo ingresos y retiradas, en orden y con el dia limpio", () => {
  assert.deepEqual(lista.map((m) => m.fecha), ["2025-11-30", "2026-07-01", "2026-10-02", "2026-10-15", "2026-10-23"]);
});

test("un mes suma lo que suman sus dias, sin colas de coma flotante", () => {
  assert.deepEqual(sumar(deEsePeriodo(lista, "2026-10")), { neto: 600.3, entra: 900.3, sale: 300 });
  assert.deepEqual(sumar([]), { neto: 0, entra: 0, sale: 0 });
});

test("las doce casillas suman el año", () => {
  for (const a of años(l)) {
    const meses = casillas(lista, a, l).reduce((s, c) => s + (c.neto ?? 0), 0);
    assert.ok(Math.abs(meses - sumar(deEsePeriodo(lista, String(a))).neto) < 0.005);
  }
});

test("antes de empezar y despues de hoy no hay casilla; un mes en blanco es cero", () => {
  const de25 = casillas(lista, 2025, l);
  assert.equal(de25[9].neto, null);
  assert.equal(de25[10].neto, 1500);
  assert.equal(de25[11].neto, 0);
  assert.deepEqual([de25[10].nivel, de25[11].nivel], [3, 0]);
  assert.equal(casillas(lista, 2026, limites(lista, "2026-10-24"))[10].neto, null);
});

test("años y meses vecinos no se salen de lo que hay", () => {
  assert.deepEqual(años(l), [2026, 2025]);
  assert.equal(mesVecino("2026-01", -1, l), "2025-12");
  assert.equal(mesVecino("2025-12", 1, l), "2026-01");
  assert.equal(mesVecino("2025-11", -1, l), null);
  assert.equal(mesVecino("2026-12", 1, l), null);
  assert.equal(limites([], "2026-12-22"), null);
});

test("el dia de la semana no depende de la zona horaria", () => {
  assert.equal(diaSemana("2026-10-02"), "Friday");
  assert.equal(diaSemana("2026-10-15"), "Thursday");
});
