import { test } from "node:test";
import assert from "node:assert/strict";
import { debeCerrarHoja } from "./hoja.ts";

test("arrastrar mas del 30% del alto cierra, aunque sea despacio", () => {
  assert.equal(debeCerrarHoja(130, 2000, 400), true);
  assert.equal(debeCerrarHoja(100, 2000, 400), false);
});

test("un golpe rapido hacia abajo cierra aunque sea corto", () => {
  assert.equal(debeCerrarHoja(60, 80, 600), true);
});

test("un toque tembloroso o un arrastre hacia arriba no cierran", () => {
  assert.equal(debeCerrarHoja(20, 10, 600), false);
  assert.equal(debeCerrarHoja(-200, 100, 600), false);
});

test("sin alto medido solo decide la velocidad", () => {
  assert.equal(debeCerrarHoja(300, 3000, 0), false);
  assert.equal(debeCerrarHoja(300, 200, 0), true);
});
