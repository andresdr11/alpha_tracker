// Pruebas de la comparacion contra un indice. Sin red, sin navegador.
//
//   npm test
//
// El requisito: el chip ("-3,45 pp vs S&P 500") y el tooltip ("Difference") son
// el MISMO numero, porque salen de la misma tabla, y un indice nunca se arrastra
// a un dia del que no se sabe nada.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { sliceRange } from "./calc.ts";
import { SIMBOLOS_INDICE, barrasDeYahoo, compararConIndice, indiceAlDia } from "./indices.ts";

const sec = (iso) => Date.parse(iso) / 1000;
const cerca = (a, b, tol, msg) =>
  assert.ok(Math.abs(a - b) <= tol, `${msg ?? ""} ${a} vs ${b} (tol ${tol})`);

// --------------------------------------------------- el caso real del 24/11/2026
//
// Cierres reales de Yahoo contra una cartera de ejemplo. La
// cartera llevaba su punto de ahora (seriesVivas): +3,10% en el año.
const twrBase = 40; // 31/12/2025
const twr = [
  { date: "2025-12-31", value: twrBase },
  { date: "2026-11-19", value: 41.4 },
  { date: "2026-11-20", value: 36.5 },
  { date: "2026-11-24", value: ((1 + twrBase / 100) * 1.031 - 1) * 100 },
];
const sp500 = [
  { date: "2025-12-31", value: 67.2919 },
  { date: "2026-11-19", value: 75.3646 },
  { date: "2026-11-20", value: 68.8777 },
];
const barrasSp = [
  [sec("2026-11-19T14:30:00Z"), 7175.83],
  [sec("2026-11-20T14:30:00Z"), 6910.39],
  [sec("2026-11-23T14:30:00Z"), 7237.17],
];
const LEIDO = sec("2026-11-24T14:12:00Z"); // NY aun no ha abierto

test("24/11 sin poner el indice al dia: el chip dice hasta que dia compara y el 24 no tiene S&P", () => {
  const { serie, hasta } = indiceAlDia(sp500, null, null);
  assert.equal(hasta, "2026-11-20");
  const c = compararConIndice(sliceRange(twr, "YTD"), serie, hasta);
  assert.equal(c.completa, false);
  assert.equal(c.ultima.date, "2026-11-20");
  cerca(c.ultima.diferencia, -3.4479, 0.0001, "el chip de la captura");
  // El 24 no lleva indice: el tooltip ya NO puede decir "+2,15 pp" con el S&P
  // del 20 rotulado como si fuera del 24.
  const hoy = c.filas.at(-1);
  assert.equal(hoy.date, "2026-11-24");
  assert.equal(hoy.indice, null);
  assert.equal(hoy.diferencia, null);
});

test("24/11 con el indice al dia: chip y tooltip dicen lo mismo, y es lo que de verdad pasaba", () => {
  const { serie, hasta } = indiceAlDia(sp500, barrasSp, LEIDO);
  assert.equal(hasta, "2026-11-24");
  // El lunes 23 entra con su cierre; el 24 (NY sin abrir) vale ese mismo cierre.
  assert.deepEqual(serie.slice(0, 3), sp500);
  assert.equal(serie.at(-1).date, "2026-11-23");

  const c = compararConIndice(sliceRange(twr, "YTD"), serie, hasta);
  assert.equal(c.completa, true);
  assert.equal(c.ultima, c.filas.at(-1));
  const spYtd = ((1.688777 * (7237.17 / 6910.39)) / 1.672919 - 1) * 100;
  cerca(c.ultima.cartera, 3.1, 1e-9);
  cerca(c.ultima.indice, spYtd, 1e-9);
  // La cartera iba ~2,6 pp POR DETRAS, no +2,15 por delante.
  cerca(c.ultima.diferencia, 3.1 - spYtd, 1e-9);
  assert.ok(c.ultima.diferencia < -2.5 && c.ultima.diferencia > -2.7);
});

test("en cualquier rango, el chip es una fila de la tabla y cada diferencia es cartera - indice", () => {
  const { serie, hasta } = indiceAlDia(sp500, barrasSp, LEIDO);
  for (const r of ["1M", "3M", "YTD", "1Y", "ALL"]) {
    const tramo = sliceRange(twr, r);
    const c = compararConIndice(tramo, serie, hasta);
    assert.equal(c.filas.length, tramo.length, r);
    assert.ok(c.filas.includes(c.ultima), r);
    // Las dos series abren en el MISMO dia, a cero.
    assert.equal(c.filas[0].cartera, 0, r);
    assert.equal(c.filas[0].indice, 0, r);
    for (const f of c.filas) {
      if (f.indice == null) assert.equal(f.diferencia, null);
      else assert.equal(f.diferencia, f.cartera - f.indice);
    }
  }
});

// ------------------------------------------------------------ poner al dia

test("un ancla que no cuadra (otro instrumento o precio ajustado) no se encadena", () => {
  const otras = barrasSp.map(([t, c], i) => [t, i === 0 ? c * 1.01 : c]);
  const { serie, hasta } = indiceAlDia(sp500, otras, LEIDO);
  assert.equal(serie, sp500);
  assert.equal(hasta, "2026-11-20");
});

test("sin vela del ultimo dia guardado no hay ancla: la serie se queda como estaba", () => {
  const { serie, hasta } = indiceAlDia(sp500, barrasSp.slice(2), LEIDO);
  assert.equal(serie, sp500);
  assert.equal(hasta, "2026-11-20");
});

test("festivo del indice: su valor de ese dia es el ultimo cierre, y SI cuenta", () => {
  // Jueves 26/11, Accion de Gracias: Europa opera, NY no. El indice se leyo el
  // viernes 27 y su ultima vela es la del miercoles.
  const indice = [
    { date: "2026-11-24", value: 10 },
    { date: "2026-11-25", value: 11 },
  ];
  const cartera = [
    { date: "2026-11-25", value: 0 },
    { date: "2026-11-26", value: 1 },
  ];
  const c = compararConIndice(cartera, indice, "2026-11-27");
  assert.equal(c.completa, true);
  assert.equal(c.filas[1].indice, 0); // el indice no se movio: no opero
  cerca(c.ultima.diferencia, 1, 1e-12);
});

test("antes del primer cierre del indice no hay indice (ni se dibuja a cero)", () => {
  const indice = [{ date: "2026-03-01", value: 0 }, { date: "2026-03-02", value: 1 }];
  const cartera = [{ date: "2026-02-27", value: 0 }, { date: "2026-03-02", value: 2 }];
  const c = compararConIndice(cartera, indice, "2026-03-02");
  assert.equal(c.ultima, null);
  assert.ok(c.filas.every((f) => f.indice == null));
});

// ------------------------------------------------------------------- Yahoo

test("las velas de Yahoo: sin huecos, y la sesion en curso con el precio de ahora", () => {
  const res = {
    timestamp: [sec("2026-11-20T08:00:00Z"), sec("2026-11-23T08:00:00Z"), sec("2026-11-24T08:00:00Z")],
    indicators: { quote: [{ close: [5941.95, null, 6020] }] },
    meta: { regularMarketPrice: 6021.69, regularMarketTime: sec("2026-11-24T14:03:00Z") },
  };
  assert.deepEqual(barrasDeYahoo(res), [
    [sec("2026-11-20T08:00:00Z"), 5941.95],
    [sec("2026-11-24T08:00:00Z"), 6021.69],
  ]);
  // Si el precio es de un dia que aun no tiene vela, se añade.
  const nuevo = { ...res, meta: { regularMarketPrice: 6100, regularMarketTime: sec("2026-11-25T09:00:00Z") } };
  assert.deepEqual(barrasDeYahoo(nuevo).at(-1), [sec("2026-11-25T09:00:00Z"), 6100]);
  assert.equal(barrasDeYahoo(null), null);
});

// -------------------------------------------- mismos simbolos que el notebook

test("los simbolos de los indices son los del notebook", () => {
  const nb = JSON.parse(
    readFileSync(new URL("../../notebook/analytics.ipynb", import.meta.url), "utf8"),
  );
  const fuente = nb.cells.map((c) => [].concat(c.source).join("")).join("\n");
  // El S&P va aparte, con su propia llamada.
  assert.ok(fuente.includes("YF.pedir('indice', '%5EGSPC'"), "el S&P del notebook ya no es ^GSPC");
  assert.equal(SIMBOLOS_INDICE.sp500, "^GSPC");
  // Celda 39: el resto, en _BENCH_MAP.
  const mapa = fuente.match(/_BENCH_MAP\s*=\s*\{([^}]*)\}/);
  assert.ok(mapa, "no encuentro _BENCH_MAP en el notebook");
  const delNotebook = Object.fromEntries(
    [...mapa[1].matchAll(/'(\w+)'\s*:\s*'([^']+)'/g)].map((m) => [m[1], m[2]]),
  );
  const resto = Object.fromEntries(
    Object.entries(SIMBOLOS_INDICE).filter(([id]) => id !== "sp500"),
  );
  assert.deepEqual(resto, delNotebook);
});
