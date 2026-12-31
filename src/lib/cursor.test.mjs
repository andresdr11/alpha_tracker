// Pruebas de la etiqueta del cursor y de los grupos por dia. Sin red.
import test from "node:test";
import assert from "node:assert/strict";

import { etiquetaCursor, gruposPorDia } from "./cursor.ts";

test("1D: solo la hora, en la zona de quien mira", () => {
  assert.equal(etiquetaCursor("2026-12-01T14:30:00+00:00", "1D", "Europe/Madrid"), "15:30");
  assert.equal(etiquetaCursor("2026-12-01T14:30:00+00:00", "1D", "America/New_York"), "09:30");
});

test("1W: hora y dia", () => {
  assert.equal(etiquetaCursor("2026-12-01T09:00:00+00:00", "1W", "Europe/Madrid"), "10:00, 1 Dec");
});

test("1W: el dia sale de la zona de quien mira, no del UTC", () => {
  // 23:30 UTC del 30 Nov ya es 1 Dec en Madrid.
  assert.equal(etiquetaCursor("2026-11-30T23:30:00+00:00", "1W", "Europe/Madrid"), "00:30, 1 Dec");
  assert.equal(etiquetaCursor("2026-11-30T23:30:00+00:00", "1W", "UTC"), "23:30, 30 Nov");
});

test("septiembre se escribe Sep, no Sept", () => {
  assert.equal(etiquetaCursor("2026-09-15", "1Y"), "15 Sep 2026");
});

test("rangos largos: el dia con el año, sin hora", () => {
  assert.equal(etiquetaCursor("2025-03-31", "5Y"), "31 Mar 2025");
  assert.equal(etiquetaCursor("2026-07-06", "ALL"), "6 Jul 2026");
});

test("un dia sin hora no cambia con la zona horaria", () => {
  for (const tz of ["Pacific/Pago_Pago", "UTC", "Pacific/Kiritimati"]) {
    process.env.TZ = tz;
    assert.equal(etiquetaCursor("2026-01-01", "YTD"), "1 Jan 2026");
  }
});

test("un instante con hora en un rango largo enseña el dia con el año", () => {
  assert.equal(etiquetaCursor("2026-12-01T14:30:00+00:00", "1M", "Europe/Madrid"), "1 Dec 2026");
});

test("grupos por dia: sube cuando cambia el dia", () => {
  const f = [
    "2026-12-01T14:30:00+00:00",
    "2026-12-01T20:55:00+00:00",
    "2026-12-02T14:30:00+00:00",
    "2026-12-02T20:55:00+00:00",
    "2026-12-03T14:30:00+00:00",
  ];
  assert.deepEqual(gruposPorDia(f, "Europe/Madrid"), [0, 0, 1, 1, 2]);
});

test("grupos por dia: el limite es la medianoche de quien mira", () => {
  const f = ["2026-12-01T22:30:00+00:00", "2026-12-01T23:30:00+00:00"];
  assert.deepEqual(gruposPorDia(f, "UTC"), [0, 0]);
  assert.deepEqual(gruposPorDia(f, "Europe/Madrid"), [0, 1]);
});

test("grupos por dia con marcas solo de dia", () => {
  assert.deepEqual(gruposPorDia(["2026-12-01", "2026-12-01", "2026-12-02"]), [0, 0, 1]);
});

test("sin puntos: lista vacia", () => {
  assert.deepEqual(gruposPorDia([]), []);
});
