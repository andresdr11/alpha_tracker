// Pruebas de la lectura por paginas en paralelo. Sin red: la tabla es un array.
import test from "node:test";
import assert from "node:assert/strict";

import { PAGE_SIZE, fetchAll } from "./paginar.ts";

/** Una "tabla" de n filas y la funcion que la sirve por rangos, contando las peticiones. */
function tabla(n, { falla = null } = {}) {
  const filas = Array.from({ length: n }, (_, i) => ({ i }));
  const llamadas = [];
  const page = async (from, to) => {
    llamadas.push([from, to]);
    if (falla !== null && from === falla) return { data: null, error: new Error("boom") };
    return { data: filas.slice(from, to + 1), error: null };
  };
  return { filas, page, llamadas };
}

test("una tabla corta se lee de un viaje y sin perder filas", async () => {
  const t = tabla(934);
  const out = await fetchAll(t.page);
  assert.equal(out.length, 934);
  assert.deepEqual(out, t.filas);
  // Las dos paginas se piden A LA VEZ (un solo viaje), aunque la segunda venga vacia.
  assert.equal(t.llamadas.length, 2);
});

test("el caso que antes costaba dos viajes seguidos: 1.185 filas salen en uno", async () => {
  const t = tabla(1185);
  const out = await fetchAll(t.page);
  assert.equal(out.length, 1185);
  assert.deepEqual(out, t.filas);
  assert.equal(t.llamadas.length, 2); // ambas paginas, en paralelo
});

test("el orden de la consulta se conserva entre paginas", async () => {
  const t = tabla(2500);
  const out = await fetchAll(t.page);
  assert.deepEqual(out.map((r) => r.i), t.filas.map((r) => r.i));
});

test("justo en el borde: 1.000 y 2.000 filas no pierden ni duplican", async () => {
  for (const n of [0, 1, 999, 1000, 1001, 1999, 2000, 2001, 3000, 3001]) {
    const t = tabla(n);
    const out = await fetchAll(t.page);
    assert.equal(out.length, n, `n=${n}`);
    assert.deepEqual(out, t.filas, `n=${n}`);
  }
});

test("si todas las paginas vienen llenas, sigue con el siguiente lote", async () => {
  const t = tabla(3 * PAGE_SIZE + 5);
  await fetchAll(t.page);
  // Lote 1: paginas 0 y 1 (llenas). Lote 2: paginas 2 (llena) y 3 (corta).
  assert.equal(t.llamadas.length, 4);
});

test("un error en cualquier pagina se propaga: nunca se devuelve media tabla", async () => {
  const t = tabla(2500, { falla: PAGE_SIZE });
  await assert.rejects(() => fetchAll(t.page), /boom/);
});

test("data null se trata como pagina vacia", async () => {
  const out = await fetchAll(async () => ({ data: null, error: null }));
  assert.deepEqual(out, []);
});

test("se puede pedir otro paralelismo", async () => {
  const t = tabla(2500);
  const out = await fetchAll(t.page, 3);
  assert.deepEqual(out, t.filas);
  assert.equal(t.llamadas.length, 3);
});
