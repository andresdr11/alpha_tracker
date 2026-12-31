import { test } from "node:test";
import assert from "node:assert/strict";
import { eurCorto, fijarPrivado } from "./calc.ts";
import { aportacionInicial, aportacionMedia, duracionCorta, duracionLarga, mesAño, luces, mesDeLlegada, objetivos, paradas, rotulos, ultimoHito, valorFuturo } from "./plan.ts";

test("valor futuro: sin rentabilidad suma, con ella capitaliza mes a mes", () => {
  assert.equal(valorFuturo(1000, 100, 0, 12), 2200);
  // El mismo resultado paso a paso.
  let v = 25_000;
  for (let i = 0; i < 40; i++) v = v * (1 + 0.07 / 12) + 500;
  assert.ok(Math.abs(valorFuturo(25_000, 500, 7, 40) - v) < 1e-6);
});

test("el mes de llegada es el primero que alcanza la cifra", () => {
  const m = mesDeLlegada(25_695, 500, 7, 50_000);
  assert.ok(valorFuturo(25_695, 500, 7, m) >= 50_000);
  assert.ok(valorFuturo(25_695, 500, 7, m - 1) < 50_000);
  assert.equal(mesDeLlegada(60_000, 0, 7, 50_000), 0);
  assert.equal(mesDeLlegada(100, 0, 3, 1_000_000), null);
});

test("las paradas: pasadas llenas, la de ahora a medias y las demas vacias", () => {
  const l = paradas(75_000, 500, 7, 250_000);
  assert.deepEqual(l.map((p) => p.valor), [50_000, 100_000, 150_000, 200_000, 250_000]);
  assert.deepEqual(l.map((p) => p.avance), [1, 0.5, 0, 0, 0]);
  assert.deepEqual(l.map((p) => p.pasada), [true, false, false, false, false]);
  const meses = l.map((p) => p.mes);
  assert.deepEqual(meses, [...meses].sort((a, b) => a - b));
});

test("solo se ofrecen objetivos por alcanzar", () => {
  assert.deepEqual(objetivos(25_000), [100_000, 250_000, 500_000, 1_000_000]);
  assert.deepEqual(objetivos(100_000)[0], 250_000);
});

test("el ultimo hito lleva el dia en que se alcanzo por PRIMERA vez", () => {
  const s = [
    { date: "2024-01-01", value: 900 },
    { date: "2025-03-02", value: 10_100 },
    { date: "2025-03-03", value: 9_800 },
    { date: "2025-06-01", value: 12_000 },
  ];
  assert.deepEqual(ultimoHito(s, 12_000), { valor: 10_000, fecha: "2025-03-02" });
  assert.equal(ultimoHito(s, 500), null);
});

test("la media cuenta los meses sin aportacion", () => {
  const m = [{ month: "2026-01", amount: 600 }, { month: "2026-04", amount: 600 }];
  assert.equal(aportacionMedia(m, "2026-06-15"), 200);
  assert.equal(aportacionMedia([], "2026-06-15"), null);
  assert.equal(aportacionInicial(212), 200);
  assert.equal(aportacionInicial(9000), 2000);
  assert.equal(aportacionInicial(-5), 500);
  assert.equal(aportacionInicial(4.5), 50);
});

test("fechas y duraciones", () => {
  assert.equal(mesAño("2026-12-22", 0), "Dec 2026");
  assert.equal(mesAño("2026-12-22", 34), "Oct 2029");
  assert.equal(duracionLarga(34), "2 years and 10 months");
  assert.equal(duracionLarga(12), "1 year");
  assert.equal(duracionCorta(1), "1 m");
  assert.equal(eurCorto(250_000), "€250k");
  assert.equal(eurCorto(2_500), "€2.5k");
  assert.equal(eurCorto(1_000_000), "€1M");
});

test("las luces: mas dinero, mas alta y mas a la derecha; aportar mas las acerca", () => {
  for (const objetivo of [100_000, 250_000, 1_000_000])
    for (const alMes of [0, 500, 2000]) {
      const ls = luces(paradas(25_300, alMes, 7, objetivo), 159);
      assert.ok(!/null|NaN/.test(JSON.stringify(ls)));
      for (let i = 1; i < ls.length; i++) assert.ok(ls[i].x >= ls[i - 1].x && ls[i].alto > ls[i - 1].alto);
      assert.ok(ls[0].x > 159 && ls.at(-1).x <= 944 && Math.abs(ls.at(-1).alto - 1) < 1e-9);
    }
  const x = (alMes) => luces(paradas(25_300, alMes, 7, 250_000), 159).at(-1).x;
  assert.ok(x(1500) < x(500) && x(500) < x(0));
  // Lo ya pasado no es una luz, y lo que no se alcanza se queda al fondo.
  assert.equal(luces(paradas(60_000, 0, 7, 250_000), 159)[0].valor, 100_000);
  assert.ok(luces(paradas(390, 0, 3, 1_000_000), 159).every((l) => l.x > 900));
});

test("los rotulos no se pisan y la elegida siempre lo lleva", () => {
  const ls = luces(paradas(1_597, 100, 7, 1_000_000), 159);
  for (const l of ls) assert.ok(rotulos(ls, l.valor).has(l.valor));
  assert.ok(rotulos(ls, ls[0].valor).has(1_000_000));
  const con = ls.filter((l) => rotulos(ls, ls[0].valor).has(l.valor));
  con.forEach((a, i) => con.slice(i + 1).forEach((b) => assert.ok(Math.abs(a.x - b.x) >= 150 || Math.abs(a.alto - b.alto) >= 0.12)));
});

test("modo privado: los importes salen tapados y sin cifras", () => {
  fijarPrivado(true);
  assert.equal(eurCorto(250000), "€••••");
  fijarPrivado(false);
  assert.equal(eurCorto(250000), "€250k");
});
