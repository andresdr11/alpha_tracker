// Pruebas de la parte pura de la cuenta de cifras. Sin React, sin navegador.
//
// Lo que se anima en pantalla (que arranque a cero, que cuente una vez y que no
// salte al llegar los precios) lo ves tu; aqui se prueba lo que SI se puede:
// el texto a cero, el formato y que la cuenta nunca pasa de su meta.
import test from "node:test";
import assert from "node:assert/strict";

import { easeOutCubic, formatCifra, interpolar, parseCifra, textoACero } from "./countup.ts";

test("parseCifra lee prefijo, valor absoluto, decimales y sufijo", () => {
  assert.deepEqual(parseCifra("−€54.30"), { prefix: "−€", target: 54.30, decimals: 2, suffix: "" });
  assert.deepEqual(parseCifra("+€2,790.60"), { prefix: "+€", target: 2790.60, decimals: 2, suffix: "" });
  assert.deepEqual(parseCifra("+25.26%"), { prefix: "+", target: 25.26, decimals: 2, suffix: "%" });
  assert.deepEqual(parseCifra("€1,234"), { prefix: "€", target: 1234, decimals: 0, suffix: "" });
});

test("lo que no es una cifra, o vale cero, no se anima", () => {
  assert.equal(parseCifra("—"), null);
  assert.equal(parseCifra("€0.00"), null);
  assert.equal(parseCifra(""), null);
  assert.equal(parseCifra("sin dato"), null);
});

test("la coma agrupa y el punto es el decimal (en-IE): '2,666' no son 2,666 decimales", () => {
  // El fallo historico: "+26.66%" se leia como 2666 y se enseñaba "+2,666%" durante la animacion.
  assert.equal(parseCifra("+26.66%").target, 26.66);
  assert.equal(parseCifra("€14,869.26").target, 14869.26);
});

test("a cero y sin signo: el signo del sync podia ser el contrario del definitivo", () => {
  assert.equal(textoACero(parseCifra("−€54.30")), "€0.00");
  assert.equal(textoACero(parseCifra("+€2,790.60")), "€0.00");
  assert.equal(textoACero(parseCifra("+25.26%")), "0.00%");
  assert.equal(textoACero(parseCifra("€13,508.76")), "€0.00");
  assert.equal(textoACero(parseCifra("€1,234")), "€0");
});

test("formatCifra devuelve el mismo texto que se parseo", () => {
  for (const t of ["−€54.30", "+€2,790.60", "+25.26%", "€13,508.76", "€3,100.50", "€1,234"]) {
    const c = parseCifra(t);
    assert.equal(formatCifra(c, c.target), t);
  }
});

test("la cuenta empieza en 0, acaba en la meta y nunca se pasa de ella (sin llegar a -2K)", () => {
  const meta = 54.30;
  let anterior = -1;
  for (let i = 0; i <= 100; i++) {
    const v = interpolar(0, meta, i / 100);
    assert.ok(v >= anterior, "no retrocede");
    assert.ok(v <= meta + 1e-9, `${v} se pasa de ${meta}`);
    anterior = v;
  }
  assert.equal(interpolar(0, meta, 0), 0);
  assert.equal(interpolar(0, meta, 1), meta);
});

test("si la meta cambia a mitad de la cuenta, sigue desde donde va, sin saltar", () => {
  // Iba por el 60% hacia 100 y la meta pasa a 5.000: arranca en lo que se veia.
  const enPantalla = interpolar(0, 100, 0.6);
  assert.equal(interpolar(enPantalla, 5000, 0), enPantalla);
  assert.equal(interpolar(enPantalla, 5000, 1), 5000);
  // Y tambien puede bajar (meta menor que lo que se veia).
  assert.equal(interpolar(80, 20, 1), 20);
});

test("p fuera de [0,1] se recorta", () => {
  assert.equal(interpolar(0, 10, -1), 0);
  assert.equal(interpolar(0, 10, 2), 10);
  assert.equal(easeOutCubic(0), 0);
  assert.equal(easeOutCubic(1), 1);
});
