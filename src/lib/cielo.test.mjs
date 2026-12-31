import test from "node:test";
import assert from "node:assert/strict";
import { FASES, cielo, faseCielo, fasePorReloj, horaDeInstante, luzFija } from "./cielo.ts";
import { arco, caida, repartir, tramoEn } from "./horizonte.ts";
import { aPagar, avisoDelDia, claveVenta, leerEjercicio, diasParaCerrar } from "./impuestos.ts";

test("el cielo: de noche sin sol, de dia pleno, y nunca verde ni rojo", () => {
  assert.equal(cielo(1.2).dia, 0);
  assert.equal(cielo(1.2).sol, 0);
  assert.equal(cielo(0.55).dia, 1);
  for (let t = -0.2; t <= 1.5; t += 0.01) {
    const l = cielo(t);
    assert.ok([...l.c1, ...l.c2, l.dia, l.sol, l.giro].every(Number.isFinite), `t=${t}`);
    // Ni verde ni rojo: ninguno manda sobre los otros dos.
    const [r, g, b] = l.c1;
    assert.ok(!(g > r * 1.15 && g > b * 1.15) && !(r > g * 3 && r > b * 3), `t=${t} ${l.c1}`);
  }
  assert.ok(FASES.every((f) => cielo(f.hora).c1.length === 3));
  assert.equal(luzFija("#8d97ff", "#4a2ff0", { sol: 0.2 }).sol, 0.2);
});

test("la fase la manda Nueva York", () => {
  assert.equal(faseCielo([]), null);
  assert.equal(faseCielo([{ nombre: "Milan", fase: "open" }, { nombre: "New York", fase: "pre" }]), "pre");
  assert.equal(faseCielo([{ nombre: "Milan", fase: "open" }, { nombre: "New York", fase: "closed" }]), "pre");
  assert.equal(faseCielo([{ nombre: "Milan", fase: "closed" }, { nombre: "New York", fase: "closed" }]), "closed");
  assert.equal(faseCielo([{ nombre: "Milan", fase: "open" }]), "open");
});

test("recorrer el dia va hacia delante, en la hora de Nueva York", () => {
  // Un dia de invierno (UTC-5): de las 9:00 a la 1:00 UTC del dia siguiente.
  const h = Array.from({ length: 64 }, (_, i) => horaDeInstante(new Date(Date.UTC(2026, 11, 23, 9, i * 15)).toISOString()));
  for (let i = 1; i < h.length; i++) assert.ok(h[i] >= h[i - 1], `${i}`);
  assert.equal(h[0], 0);
  assert.equal(horaDeInstante("2026-12-24T03:00:00Z"), 1.2);
  // En verano (UTC-4) la bolsa abre una hora antes en UTC.
  assert.ok(horaDeInstante("2026-07-01T13:31:00Z") >= 0.36 && horaDeInstante("2026-07-01T13:29:00Z") <= 0.33);
  assert.equal(horaDeInstante("2026-12-23"), null);
});

test("sin cotizaciones, la fase sale del reloj", () => {
  assert.equal(fasePorReloj(new Date("2026-12-27T15:00:00Z")), "closed");
  assert.equal(fasePorReloj(new Date("2026-12-28T13:00:00Z")), "pre");
  assert.equal(fasePorReloj(new Date("2026-12-28T15:00:00Z")), "open");
  assert.equal(fasePorReloj(new Date("2026-12-28T22:00:00Z")), "post");
});

test("el horizonte: simetrico, y el reparto ocupa todo sin perder a nadie", () => {
  assert.equal(caida(500), 0);
  assert.ok(Math.abs(caida(0) - caida(1000)) < 1e-9 && caida(0) > 80);
  assert.match(arco(50, 950, 60), /^M[\d.]+ [\d.]+A1500 1500 0 0 1 [\d.]+ [\d.]+$/);
  const t = repartir([3902.4, 1187.32, 296.8, -270.38]);
  assert.equal(t.length, 4);
  assert.ok(Math.abs(t[0].x1 - 50) < 1e-9 && Math.abs(t[3].x2 - 950) < 1e-6);
  assert.ok(t.every((x) => x.x2 - x.x1 > 30));
  assert.deepEqual(repartir([-41.5, 0, 0, 0]).map((x) => [x.i, x.x1, x.x2]), [[0, 50, 950]]);
  assert.deepEqual(repartir([0, 0]), []);
  assert.equal(tramoEn(t, 0), 0);
  assert.equal(tramoEn(t, 1000), 3);
  assert.equal(tramoEn([], 10), null);
});

const EJ = { anio: 2026, a_pagar: 102, si_vendes: { "HOOD|NOW": 30, HOOD: 61 }, ahorro_max: 72 };

test("impuestos: se busca la combinacion calculada, no se suma", () => {
  assert.equal(claveVenta(["NOW", "HOOD"]), "HOOD|NOW");
  assert.equal(aPagar(EJ, []), 102);
  assert.equal(aPagar(EJ, new Set(["NOW", "HOOD"])), 30);
  assert.equal(aPagar(EJ, ["BE"]), null);
  assert.equal(diasParaCerrar("2026-12-27"), 4);
});

test("lo que toca hoy: primero lo que caduca, y si no hay nada, nada", () => {
  const proximo = { ticker: "NVDA", fecha: "2027-01-02", eur: 3.15, dias: 6 };
  assert.deepEqual(avisoDelDia({ hoy: "2026-12-27", ejercicio: EJ, proximo }), { tipo: "impuestos", dias: 4, ahorro: 72 });
  assert.equal(avisoDelDia({ hoy: "2026-08-27", ejercicio: EJ, proximo })?.tipo, "dividendo");
  // En enero la cuenta guardada es la del año pasado: ya no se puede hacer nada.
  assert.equal(avisoDelDia({ hoy: "2027-01-02", ejercicio: EJ, proximo: null }), null);
  assert.equal(avisoDelDia({ hoy: "2026-12-27", ejercicio: { ...EJ, ahorro_max: 0 }, proximo: { ...proximo, dias: 40 } }), null);
  assert.equal(avisoDelDia({ hoy: "2026-12-27", ejercicio: null, proximo: null }), null);
});

test("impuestos: un campo con otra forma no tira la pagina", () => {
  // Lo que habia guardado el 28/12/2026: `opciones` era un contador, no una lista.
  const e = leerEjercicio({ anio: 2026, a_pagar: 102, opciones: 0, posiciones: [{ ticker: "NOW" }], avisos: null, si_vendes: { NOW: 40 } });
  assert.deepEqual([e.opciones, e.avisos, e.si_vendes, e.ahorro_max], [[], [], { NOW: 40 }, 0]);
  assert.deepEqual(leerEjercicio({ anio: 2026, a_pagar: 1, opciones: ["NOW", "X", 3], posiciones: [{ ticker: "NOW" }] }).opciones, ["NOW"]);
  assert.equal(leerEjercicio(null), null);
  assert.equal(leerEjercicio({ anio: 2026 }), null);
});
