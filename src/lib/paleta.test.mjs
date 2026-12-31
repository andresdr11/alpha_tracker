// Pruebas de la busqueda de la paleta de comandos. Sin red.
import test from "node:test";
import assert from "node:assert/strict";

import { agrupar, filtrar, normalizar } from "./paleta.ts";

const fila = (grupo, etiqueta, claves) => ({ grupo, etiqueta, claves });
const FILAS = [
  fila("go", "Overview"),
  fila("go", "Performance"),
  fila("go", "Income"),
  fila("go", "Planning"),
  fila("cuentas", "DEGIRO"),
  fila("cuentas", "MyInvestor"),
  fila("acciones", "Sync now"),
  fila("posiciones", "Amazon.com", "AMZN"),
  fila("posiciones", "VanEck Gold Miners", "GDX.MI"),
  fila("posiciones", "Fóndo Indexado", "ES0165265002"),
  fila("posiciones", "Planet Labs", "PL"),
];
const etiquetas = (rs) => rs.map((r) => r.item.etiqueta);

test("sin consulta salen todas, en su orden y sin puntos", () => {
  const rs = filtrar(FILAS, "   ");
  assert.equal(rs.length, FILAS.length);
  assert.deepEqual(etiquetas(rs), FILAS.map((f) => f.etiqueta));
  assert.ok(rs.every((r) => r.puntos === 0 && r.rangos.length === 0));
});

test("ignora acentos y mayusculas, en la consulta y en el texto", () => {
  assert.deepEqual(etiquetas(filtrar(FILAS, "fondo")), ["Fóndo Indexado"]);
  assert.deepEqual(etiquetas(filtrar(FILAS, "FÓNDO")), ["Fóndo Indexado"]);
});

test("encuentra por ticker aunque la etiqueta no lo diga", () => {
  assert.deepEqual(etiquetas(filtrar(FILAS, "amzn")), ["Amazon.com"]);
  assert.deepEqual(etiquetas(filtrar(FILAS, "es0165")), ["Fóndo Indexado"]);
});

test("varias palabras: todas, en cualquier orden", () => {
  assert.deepEqual(etiquetas(filtrar(FILAS, "gold min")), ["VanEck Gold Miners"]);
  assert.deepEqual(etiquetas(filtrar(FILAS, "miners gold")), ["VanEck Gold Miners"]);
  assert.deepEqual(etiquetas(filtrar(FILAS, "gold zzz")), []);
});

test("lo que empieza por lo escrito va antes que lo que lo contiene", () => {
  // "in" empieza "Income" y "Fóndo Indexado" (palabra suelta) y esta DENTRO de "Planning".
  const rs = etiquetas(filtrar(FILAS, "in"));
  assert.ok(rs.indexOf("Income") < rs.indexOf("Planning"));
  assert.ok(rs.indexOf("Fóndo Indexado") < rs.indexOf("Planning"));
  // Solo esta dentro de una: solo sale esa.
  assert.deepEqual(etiquetas(filtrar(FILAS, "ing")), ["Planning"]);
});

test("un ticker exacto gana a una etiqueta que solo empieza igual", () => {
  // "pl" es el ticker de Planet Labs y el comienzo de "Planning" y de "Planet Labs".
  assert.equal(filtrar(FILAS, "pl")[0].item.etiqueta, "Planet Labs");
});

test("letras sueltas pero en orden tambien encuentran, y van las ultimas", () => {
  const rs = filtrar(FILAS, "vnk");
  assert.deepEqual(etiquetas(rs), ["VanEck Gold Miners"]);
  assert.equal(rs[0].puntos, 10);
});

test("lo que no casa no sale", () => {
  assert.deepEqual(etiquetas(filtrar(FILAS, "xyz")), []);
});

test("los rangos de resaltado caen sobre la etiqueta ORIGINAL", () => {
  const [r] = filtrar(FILAS, "fond");
  assert.deepEqual(r.rangos, [[0, 4]]);
  assert.equal(r.item.etiqueta.slice(...r.rangos[0]), "Fónd");
  const [g] = filtrar(FILAS, "gold min");
  assert.deepEqual(g.rangos.map((x) => g.item.etiqueta.slice(...x)), ["Gold", "Min"]);
});

test("normalizar conserva la longitud: cada caracter, un caracter", () => {
  for (const s of ["Fóndo", "Ñandú", "Çà va", "plain"]) assert.equal(normalizar(s).length, s.length);
});

test("agrupar sin consulta respeta el orden dado y salta los grupos vacios", () => {
  const gs = agrupar(filtrar(FILAS, ""), ["posiciones", "go", "acciones", "cuentas"], false);
  assert.deepEqual(gs.map((g) => g.grupo), ["posiciones", "go", "acciones", "cuentas"]);
  const sinCuentas = agrupar(filtrar(FILAS.filter((f) => f.grupo !== "cuentas"), ""), ["go", "cuentas", "acciones"], false);
  assert.deepEqual(sinCuentas.map((g) => g.grupo), ["go", "acciones"]);
});

test("agrupar con consulta pone delante el grupo que mejor casa", () => {
  // "amz" solo casa una posicion; "sync" solo una accion: cada una su grupo, y con
  // "overview" (prefijo exacto, 100) las secciones van antes que cualquier otra.
  const gs = agrupar(filtrar(FILAS, "overview"), ["go", "cuentas", "acciones", "posiciones"], true);
  assert.equal(gs[0].grupo, "go");
  const gs2 = agrupar(filtrar(FILAS, "amazon"), ["go", "cuentas", "acciones", "posiciones"], true);
  assert.equal(gs2[0].grupo, "posiciones");
});
