// Pruebas de la ficha de una posicion: historico de precio, operaciones sobre la
// curva y formatos. Sin red, sin navegador.
//
//   npm test
import test from "node:test";
import assert from "node:assert/strict";

import { esIsin, etiquetaInstrumento, fmtUnidades, precioEn, rangeStartISO, signedPrecio, sliceRange } from "./calc.ts";
import {
  aEuros,
  alinearTasas,
  diaEnZona,
  importeEn,
  aligerar,
  compactarAntiguo,
  conPrecioDeAhora,
  marcasEnCurva,
  maximoHistorico,
  operaciones,
  puntosDeBarras,
  rangoDesde,
  rendimientoTramo,
  tenencia, puntosDeHoy } from "./historico.ts";

const sec = (iso) => Date.parse(iso) / 1000;
const serie = (pares) => pares.map(([date, value]) => ({ date, value }));

// ------------------------------------------------------------------- velas

test("velas diarias: un punto por sesion, y la del precio de ahora sustituye a la de su dia", () => {
  const p = puntosDeBarras([
    [sec("2026-11-24T14:30:00Z"), 250],
    [sec("2026-11-25T14:30:00Z"), 244.4321],
    [sec("2026-11-25T21:00:00Z"), 244.43], // el precio de ahora, mismo dia
    [sec("2026-11-20T14:30:00Z"), 1], // desordenada: se descarta
  ]);
  assert.deepEqual(p, serie([["2026-11-24", 250], ["2026-11-25", 244.43]]));
});

test("precio de ahora: dia nuevo se añade, mismo dia sustituye, dia ANTERIOR no toca nada", () => {
  const p = serie([["2026-11-24", 13.9], ["2026-11-26", 13.969]]);
  assert.deepEqual(conPrecioDeAhora(p, 14.1, sec("2026-11-27T08:00:00Z")).at(-1), { date: "2026-11-27", value: 14.1 });
  assert.deepEqual(conPrecioDeAhora(p, 14.0, sec("2026-11-26T16:00:00Z")).at(-1), { date: "2026-11-26", value: 14.0 });
  // El liquidativo del fondo es del martes 24 y el historico ya llega al jueves 26:
  // reescribir el ultimo punto le pondria la etiqueta del jueves a un precio del martes.
  assert.equal(conPrecioDeAhora(p, 13.969, sec("2026-11-24T21:00:00Z")), p);
  assert.equal(conPrecioDeAhora(p, null, null), p);
});

// --------------------------------------------------------------- aligerar

test("aligerar: por debajo del tope, la misma serie; por encima, el primero y el ultimo siempre", () => {
  const corta = serie([["2026-01-01", 1], ["2026-01-02", 2]]);
  assert.equal(aligerar(corta, 900), corta);

  const larga = Array.from({ length: 7430 }, (_, i) => ({ date: `d${String(i).padStart(5, "0")}`, value: 1 + i }));
  const a = aligerar(larga, 900);
  assert.ok(a.length <= 900, `${a.length} puntos`);
  assert.equal(a[0], larga[0]);
  assert.equal(a.at(-1), larga.at(-1));
  // El rendimiento del rango no cambia al aligerar: es el mismo primero y ultimo.
  assert.equal(rendimientoTramo(a), rendimientoTramo(larga));
  // En orden y sin repetidos.
  for (let i = 1; i < a.length; i++) assert.ok(a[i].date > a[i - 1].date);
});

test("compactar lo antiguo: diario desde la fecha, uno de cada cinco antes, y el primero siempre", () => {
  const p = Array.from({ length: 20 }, (_, i) => ({ date: `2020-01-${String(i + 1).padStart(2, "0")}`, value: i }));
  const c = compactarAntiguo(p, "2020-01-11", 5);
  assert.deepEqual(
    c.map((x) => x.value),
    [0, 5, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19],
  );
});

// --------------------------------------------------------------- operaciones

// Movimientos REALES de AMZN en DEGIRO (julio 2026): la compra va con su cambio de
// divisa y su comision, que no son operaciones de la posicion.
const txAmzn = [
  { date: "2026-07-23", type: "fx", ticker: "AMZN", amount_eur: -288.40 },
  { date: "2026-07-23", type: "buy", ticker: "AMZN", amount_eur: -300.15 },
  { date: "2026-07-23", type: "commission", ticker: "AMZN", amount_eur: -2 },
  { date: "2026-05-02", type: "buy", ticker: "AMZN", amount_eur: -1000 }, // sabado
  { date: "2026-09-10", type: "sell", ticker: "AMZN", amount_eur: 500 },
  { date: "2026-08-01", type: "div", ticker: "AMZN", amount_eur: 3.1 },
];

test("operaciones: solo compras y ventas, importe en positivo, por fecha", () => {
  assert.deepEqual(operaciones(txAmzn), [
    { date: "2026-05-02", tipo: "buy", importe: 1000 },
    { date: "2026-07-23", tipo: "buy", importe: 300.15 },
    { date: "2026-09-10", tipo: "sell", importe: 500 },
  ]);
});

test("marcas: en la primera sesion desde la orden, sumadas por punto, y fuera las de antes de la ventana", () => {
  const p = serie([
    ["2026-05-01", 1], // viernes
    ["2026-05-04", 2], // lunes: aqui cae la compra del sabado 2
    ["2026-07-23", 3],
    ["2026-09-10", 4],
  ]);
  const ops = [...operaciones(txAmzn), { date: "2026-07-23", tipo: "buy", importe: 199.85 }];
  assert.deepEqual(marcasEnCurva(p, ops), [
    { i: 1, compras: 1000, ventas: 0, nCompras: 1, nVentas: 0 },
    { i: 2, compras: 500, ventas: 0, nCompras: 2, nVentas: 0 },
    { i: 3, compras: 0, ventas: 500, nCompras: 0, nVentas: 1 },
  ]);
  // Con la ventana empezando despues de la primera compra, esa no se pinta.
  assert.deepEqual(marcasEnCurva(p.slice(2), operaciones(txAmzn)).map((m) => m.i), [0, 1]);
  // Una orden posterior al ultimo cierre cae en el ultimo punto.
  assert.deepEqual(marcasEnCurva(p, [{ date: "2026-12-01", tipo: "buy", importe: 1 }]), [
    { i: 3, compras: 1, ventas: 0, nCompras: 1, nVentas: 0 },
  ]);
  assert.deepEqual(marcasEnCurva([], ops), []);
});

// ---------------------------------------------------------------- estadisticas

test("maximo historico, rango de 52 semanas y rendimiento del tramo", () => {
  const p = serie([
    ["2025-11-20", 200],
    ["2025-11-26", 287.2],
    ["2026-04-01", 196],
    ["2026-11-26", 244.43],
  ]);
  assert.deepEqual(maximoHistorico(p), { date: "2025-11-26", value: 287.2 });
  // 52 semanas desde el 26/11/2025 (la misma regla de inicio que el resto: rangeStartISO).
  assert.equal(rangeStartISO(p, "1Y"), "2025-11-26");
  assert.deepEqual(rangoDesde(p, rangeStartISO(p, "1Y")), { min: 196, max: 287.2 });
  // 1Y abre en el cierre ANTERIOR a la ventana (sliceRange): 200 -> 244,43.
  assert.equal(sliceRange(p, "1Y")[0].value, 200);
  assert.ok(Math.abs(rendimientoTramo(sliceRange(p, "1Y")) - 22.215) < 1e-9);
  assert.equal(rendimientoTramo([]), null);
  assert.equal(rangoDesde(p, "2030-01-01"), null);
});

test("tiempo en cartera, por meses de calendario", () => {
  assert.deepEqual(tenencia("2025-07-23", "2026-11-26"), { anios: 1, meses: 4, dias: 3 });
  // Del 31 de enero al 1 de marzo: 1 mes y 1 dia (31 ene + 1 mes = 28 feb).
  assert.deepEqual(tenencia("2026-01-31", "2026-03-01"), { anios: 0, meses: 1, dias: 1 });
  assert.deepEqual(tenencia("2026-11-26", "2026-11-26"), { anios: 0, meses: 0, dias: 0 });
  assert.deepEqual(tenencia("2026-11-20", "2026-11-26"), { anios: 0, meses: 0, dias: 6 });
  assert.deepEqual(tenencia("2027-01-01", "2026-11-26"), { anios: 0, meses: 0, dias: 0 });
  // Bisiesto: 29/02/2024 + 1 año = 28/02/2025.
  assert.deepEqual(tenencia("2024-02-29", "2025-03-01"), { anios: 1, meses: 0, dias: 1 });
});

// ------------------------------------------------------------------ formatos

test("precio en la moneda del instrumento, con 4 decimales por debajo de 10", () => {
  assert.equal(precioEn(244.43, "USD"), "$244.43");
  assert.equal(precioEn(1.62553, "EUR"), "€1.63"); // nunca mas de dos decimales
  assert.equal(precioEn(1.5799, "EUR", 4), "€1.58"); // ni aunque se pida
  assert.equal(precioEn(13.969, "EUR"), "€13.97");
  assert.equal(precioEn(1234.5, "DKK"), "1,234.50 kr");
  assert.equal(precioEn(-3.1, "USD", 2), "−$3.10");
  assert.equal(precioEn(null, "USD"), "—");
  assert.equal(signedPrecio(12.34, "USD"), "+$12.34");
  assert.equal(signedPrecio(-0.0512, "EUR"), "−€0.05");
  assert.equal(fmtUnidades(20), "20");
  assert.equal(fmtUnidades(1250.4387651), "1,250.44");
  assert.equal(fmtUnidades(415.208), "415.21");
});

// ------------------------------------------------------------------ monedas
//
// La ficha de una accion en dolares se mira en euros (con el efecto del cambio)
// o en dolares (sin el). Cada vista cuadra consigo misma.

test("una vela de divisas es del dia de Londres, no del dia UTC", () => {
  // EURUSD=X en verano: la vela del 10/07 lleva la medianoche de Londres, que son
  // las 23:00 UTC del 9. En UTC el cambio caeria un dia antes.
  const t = Date.parse("2026-07-09T23:00:00Z") / 1000;
  assert.equal(diaEnZona(t, null), "2026-07-09");
  assert.equal(diaEnZona(t, "Europe/London"), "2026-07-10");
  assert.deepEqual(puntosDeBarras([[t, 1.0975123]], "Europe/London", 6), [{ date: "2026-07-10", value: 1.097512 }]);
  // En invierno Londres es UTC: mismo dia.
  const inv = Date.parse("2026-11-26T00:00:00Z") / 1000;
  assert.equal(diaEnZona(inv, "Europe/London"), "2026-11-26");
  // Una accion de Nueva York abre a las 14:30 UTC: su dia es el mismo en las dos.
  const ny = Date.parse("2026-11-25T14:30:00Z") / 1000;
  assert.equal(diaEnZona(ny, "America/New_York"), diaEnZona(ny, null));
});

test("cada precio toma el cambio de su dia, o el ultimo anterior (festivos de cada mercado)", () => {
  const precios = serie([["2026-11-24", 250], ["2026-11-25", 244.43], ["2026-11-27", 245]]);
  const tasas = serie([["2026-11-24", 1.09], ["2026-11-26", 1.1]]); // el 25 sin cambio
  assert.deepEqual(alinearTasas(precios, tasas), [1.09, 1.09, 1.1]);
  // Antes del primer cambio conocido: ninguno.
  assert.deepEqual(alinearTasas(serie([["2003-01-02", 10]]), tasas), [null]);
});

test("a euros: cada cierre a su cambio, y el precio en vivo al cambio de la misma lectura que el KPI", () => {
  const precios = serie([["2003-01-02", 10], ["2026-11-24", 250], ["2026-11-25", 244.43]]);
  const tasas = [null, 1.09, 1.1];
  // Sin vivo: cada uno a su cambio; el de 2003 no se puede convertir y se queda fuera.
  const e = aEuros(precios, tasas, null, null);
  assert.deepEqual(e.map((p) => p.date), ["2026-11-24", "2026-11-25"]);
  assert.ok(Math.abs(e[0].value - 250 / 1.09) < 1e-12);
  // Con el precio en vivo del 26 (añadido al final) y el cambio de ahora.
  const vivos = [...precios, { date: "2026-11-26", value: 246 }];
  const v = aEuros(vivos, tasas, "2026-11-26", 1.0975);
  assert.equal(v.at(-1).date, "2026-11-26");
  assert.ok(Math.abs(v.at(-1).value - 246 / 1.0975) < 1e-12);
  // Por los titulos, el ultimo punto en euros ES el valor que da revalue():
  // titulos x precio / cambio.
  const titulos = 8;
  assert.ok(Math.abs(v.at(-1).value * titulos - (titulos * 246) / 1.0975) < 1e-9);
});

test("importe en la moneda que se mira: el ORIGINAL si se hizo en ella", () => {
  const compra = { date: "2026-07-23", type: "buy", ticker: "AMZN", currency: "USD", amount_orig: -329.25, amount_eur: -300.15 };
  const comision = { date: "2026-07-23", type: "commission", ticker: "AMZN", currency: "EUR", amount_orig: -2, amount_eur: -2 };
  const usd = { codigo: "USD", tasa: 1.0975 };
  assert.equal(importeEn(compra, null), -300.15);
  assert.equal(importeEn(compra, usd), -329.25); // lo que se pago de verdad
  assert.ok(Math.abs(importeEn(comision, usd) - -2 * 1.0975) < 1e-12); // hecho en euros: al cambio de hoy
  assert.deepEqual(operaciones([compra, comision], usd), [{ date: "2026-07-23", tipo: "buy", importe: 329.25 }]);
});

test("un fondo se nombra por su nombre, no por su ISIN", () => {
  assert.equal(esIsin("IE00BYX5NX33"), true);
  assert.equal(esIsin("DK0062498333"), true);
  for (const t of ["AMZN", "GDX.MI", "MYNQ100", "NOVC.XGAT", "", null]) assert.equal(esIsin(t), false, String(t));
  const nombres = { IE00BYX5NX33: "Fidelity MSCI World Index Fund EUR P Acc", AMZN: "Amazon.com Inc." };
  assert.equal(etiquetaInstrumento("IE00BYX5NX33", nombres), "Fidelity MSCI World Index Fund EUR P Acc");
  // Un ticker de verdad se queda: es como se reconoce una accion en una lista.
  assert.equal(etiquetaInstrumento("AMZN", nombres), "AMZN");
  // Sin nombre conocido, el ISIN antes que nada.
  assert.equal(etiquetaInstrumento("LU0000000001", nombres), "LU0000000001");
});

test("la jornada de hoy: solo el ultimo dia, en orden, con el precio de ahora al final", () => {
  const s = (iso) => Date.parse(iso) / 1000;
  const p = puntosDeHoy({
    velas: [[s("2026-12-22T20:55:00Z"), 90], [s("2026-12-23T14:30:00Z"), 100], [s("2026-12-23T14:35:00Z"), 102]],
    // El after-hours del dia anterior ya es "mañana" en UTC, pero no en Nueva York.
    fuera: [[s("2026-12-23T00:30:00Z"), 91], [s("2026-12-23T10:00:00Z"), 98]],
    tz: "America/New_York",
    precio: 104,
    atSec: s("2026-12-23T14:37:00Z"),
    escala: 0.5,
  });
  assert.deepEqual(p.map((x) => x.value), [49, 50, 51, 52]);
  assert.equal(p.at(-1).date, "2026-12-23T14:37:00.000Z");
  assert.deepEqual(puntosDeHoy({ velas: [], fuera: [], tz: null, precio: null, atSec: null, escala: 1 }), []);
});
