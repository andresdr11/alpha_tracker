// Pruebas de las horas del eje del 1D. Sin red.
import test from "node:test";
import assert from "node:assert/strict";

import { ejeHoras } from "./eje.ts";

/** Una sesion de velas de 5 minutos, de `desde` a `hasta` (ISO, UTC). */
function velas(desde, hasta) {
  const out = [];
  for (let t = Date.parse(desde); t <= Date.parse(hasta); t += 300_000) out.push(new Date(t).toISOString());
  return out;
}

test("un dia de Europa y EEUU, visto desde Madrid: horas pares y la apertura de NY destacada", () => {
  const f = velas("2026-11-27T08:00:00Z", "2026-11-27T16:30:00Z");
  const m = ejeHoras(f, "Europe/Madrid");
  const ny = m.find((x) => x.fuerte);
  assert.equal(ny.label, "15:30");
  assert.equal(f[ny.i], "2026-11-27T14:30:00.000Z");
  assert.deepEqual(m.filter((x) => !x.fuerte).map((x) => x.label), ["10:00", "12:00", "14:00"]);
});

test("la misma sesion vista desde Nueva York dice 09:30", () => {
  const m = ejeHoras(velas("2026-11-27T08:00:00Z", "2026-11-27T16:30:00Z"), "America/New_York");
  assert.equal(m.find((x) => x.fuerte).label, "09:30");
});

test("las marcas no se montan: nunca dos a menos de un 9% del ancho", () => {
  const f = velas("2026-11-27T08:00:00Z", "2026-11-27T21:00:00Z");
  const m = ejeHoras(f, "Europe/Madrid");
  for (let k = 1; k < m.length; k++) assert.ok(m[k].i - m[k - 1].i >= Math.round(f.length * 0.09));
});

test("solo Europa: sin marca de Nueva York", () => {
  const m = ejeHoras(velas("2026-11-27T08:00:00Z", "2026-11-27T13:00:00Z"), "Europe/Madrid");
  assert.ok(m.length > 0);
  assert.ok(m.every((x) => !x.fuerte));
});

test("series diarias o demasiado cortas: sin eje", () => {
  assert.deepEqual(ejeHoras(["2026-11-26", "2026-11-27"], "UTC"), []);
  assert.deepEqual(ejeHoras(velas("2026-11-27T08:00:00Z", "2026-11-27T08:30:00Z"), "UTC"), []);
});
