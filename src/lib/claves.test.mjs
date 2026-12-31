// Las claves (`key`) que dependen de la cartera no pueden repetirse dentro de un
// mismo componente.
//
// El fallo que lo motivo: la fila de KPIs y la tabla de posiciones, hermanas en
// el mismo contenedor, llevaban las dos `key={data.accountId}`. Con dos hermanos
// de clave igual, React pierde la pista del primero: no lo borra nunca y monta
// otro en cada cambio de cartera. Se apilaron cinco filas de KPIs, una por
// cartera visitada (reproducido con el React de Next: 165 filas en 40 rondas con
// la misma clave, 0 con claves distintas).
//
// Esta prueba lee el codigo: cada `key={...accountId...}` de un fichero tiene que
// ser distinta de las demas del mismo fichero. Basta con darles un prefijo
// (`kpi-${id}`, `tabla-${id}`).
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(fileURLToPath(new URL(".", import.meta.url)), "..");

function tsx(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? tsx(p) : p.endsWith(".tsx") ? [p] : [];
  });
}

/** Las expresiones de `key={...}` que mencionan la cartera, con su linea. */
function clavesDeCartera(codigo) {
  const out = [];
  const re = /key=\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}/g;
  for (const m of codigo.matchAll(re)) {
    const expr = m[1].replace(/\s+/g, "");
    if (/accountId/.test(expr)) {
      out.push({ expr, linea: codigo.slice(0, m.index).split("\n").length });
    }
  }
  return out;
}

test("ninguna clave que depende de la cartera se repite dentro de un componente", () => {
  const ficheros = tsx(RAIZ);
  assert.ok(ficheros.length > 10, "deberia encontrar los componentes");
  const problemas = [];
  for (const f of ficheros) {
    const vistas = new Map();
    for (const { expr, linea } of clavesDeCartera(readFileSync(f, "utf8"))) {
      if (vistas.has(expr)) {
        problemas.push(`${f.slice(RAIZ.length)}: key={${expr}} en las lineas ${vistas.get(expr)} y ${linea}`);
      } else vistas.set(expr, linea);
    }
  }
  assert.deepEqual(problemas, [], `Claves repetidas:\n${problemas.join("\n")}`);
});

test("la prueba detecta el caso que rompio la pantalla", () => {
  const roto = `<KpiStrip key={data.accountId} />\n<PositionsTable key={data.accountId} />`;
  const claves = clavesDeCartera(roto).map((c) => c.expr);
  assert.equal(claves.length, 2);
  assert.equal(new Set(claves).size, 1, "las dos son iguales: la prueba de arriba fallaria");
  const bien = "<KpiStrip key={`kpi-${data.accountId}`} />\n<PositionsTable key={`tabla-${data.accountId}`} />";
  assert.equal(new Set(clavesDeCartera(bien).map((c) => c.expr)).size, 2);
});
