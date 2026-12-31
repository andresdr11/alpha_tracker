import { test } from "node:test";
import assert from "node:assert/strict";
import { MAXIMO, UMBRAL, debeRefrescar, distanciaTirada, esTirada } from "./tirar.ts";

test("hacia arriba no se mueve nada", () => {
  assert.equal(distanciaTirada(-40), 0);
  assert.equal(distanciaTirada(0), 0);
});

test("el indicador baja la mitad que el dedo y tiene tope", () => {
  assert.equal(distanciaTirada(100), 50);
  assert.equal(distanciaTirada(2000), MAXIMO);
});

test("solo refresca pasado el umbral", () => {
  assert.equal(debeRefrescar(distanciaTirada(100)), false);
  assert.equal(debeRefrescar(UMBRAL), true);
});

test("un arrastre horizontal no es una tirada", () => {
  assert.equal(esTirada(60, 20), false);
  assert.equal(esTirada(5, 40), true);
  assert.equal(esTirada(0, -30), false);
});
