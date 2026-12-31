import { test } from "node:test";
import assert from "node:assert/strict";
import { ALTO_ETIQUETA, LIENZO, VISTAS, abrirGrupo, agrupar, colocarBurbujas, colocarGrupos, repartoCartera } from "./burbujas.ts";

const cartera = [
  { ticker: "IE00BYX5NX33", mkt_eur: 2510.30 },
  { ticker: "MYNQ100", mkt_eur: 1905.80 },
  { ticker: "AMZN", mkt_eur: 1790.40 },
  { ticker: "GDX.MI", mkt_eur: 1712.90 },
  { ticker: "NVDA", mkt_eur: 1480.20 },
  { ticker: "HOOD", mkt_eur: 1395.60 },
  { ticker: "VST", mkt_eur: 1420.75 },
  { ticker: "NOW", mkt_eur: 1080.35 },
  { ticker: "BE", mkt_eur: 330.10 },
  { ticker: "CERRADA", mkt_eur: 0 },
  { ticker: "SINDATO", mkt_eur: null },
];

test("el reparto suma 100, incluye el efectivo y va de mayor a menor", () => {
  const r = repartoCartera(cartera, 1250.00);
  assert.equal(Math.round(r.reduce((a, b) => a + b.peso, 0) * 1e6) / 1e6, 100);
  assert.ok(r.some((p) => p.clave === "Cash"));
  for (let i = 1; i < r.length; i++) assert.ok(r[i - 1].valor >= r[i].valor);
  assert.ok(!r.some((p) => p.clave === "CERRADA" || p.clave === "SINDATO"));
});

test("sin nada que repartir no hay burbujas", () => {
  assert.deepEqual(repartoCartera([], null), []);
  assert.deepEqual(colocarBurbujas([]), []);
});

test("ninguna burbuja pisa a otra ni se sale del lienzo", () => {
  const b = colocarBurbujas(repartoCartera(cartera, 1250.00).map((p) => p.peso));
  for (const x of b) {
    assert.ok(x.x - x.r >= -0.001 && x.x + x.r <= LIENZO.W + 0.001);
    assert.ok(x.y - x.r >= -0.001 && x.y + x.r <= LIENZO.H + 0.001);
  }
  for (let i = 0; i < b.length; i++)
    for (let j = i + 1; j < b.length; j++)
      assert.ok(Math.hypot(b[i].x - b[j].x, b[i].y - b[j].y) >= b[i].r + b[j].r);
});

test("la mas grande va arriba a la izquierda y la mas pequeña, mas abajo y a la derecha", () => {
  const b = colocarBurbujas(repartoCartera(cartera, 1250.00).map((p) => p.peso));
  assert.ok(b.every((q) => q.x - q.r >= b[0].x - b[0].r - 1e-9 && q.y - q.r >= b[0].y - b[0].r - 1e-9));
  const ultima = b[b.length - 1];
  assert.ok(ultima.x + ultima.y > b[0].x + b[0].y);
});

test("el area es proporcional al peso", () => {
  const r = repartoCartera(cartera, 1250.00);
  const b = colocarBurbujas(r.map((p) => p.peso));
  const i = 0;
  const j = r.length - 1;
  assert.ok(Math.abs((b[i].r / b[j].r) ** 2 - r[i].peso / r[j].peso) < 0.01);
});

/* ── Agrupadas ── */

const posiciones = [
  { ticker: "FID", mkt_eur: 21.6, kind: "fund", sector: "Diversified", currency: "EUR", country: "Global" },
  { ticker: "AMZN", mkt_eur: 12.5, kind: "stock", sector: "Consumer Cyclical", currency: "USD", country: "United States" },
  { ticker: "MYNQ100", mkt_eur: 12.4, kind: "fund", sector: "Diversified", currency: "EUR", country: "United States" },
  { ticker: "NVDA", mkt_eur: 11.9, kind: "equity", sector: "Technology", currency: "USD", country: "United States" },
  { ticker: "GDX.MI", mkt_eur: 11.4, kind: "fund", sector: "Basic Materials", currency: "EUR", country: "Global" },
  { ticker: "HOOD", mkt_eur: 9.9, kind: "stock", sector: "Financial", currency: "USD", country: "United States" },
  { ticker: "NOW", mkt_eur: 8.6, kind: "stock", sector: "Technology", currency: "USD", country: "—" },
  { ticker: "BE", mkt_eur: 2.2, kind: "stock", sector: null, currency: "USD", country: null },
];
const reparto = repartoCartera(posiciones, 9.5);
const pesos = reparto.map((p) => p.peso);
const nombres = (v) => agrupar(reparto, posiciones, v).map((g) => g.nombre);

test("cada vista reparte lo mismo: todas las posiciones una vez y suma 100", () => {
  for (const { id } of VISTAS.slice(1)) {
    const gs = agrupar(reparto, posiciones, id);
    assert.deepEqual(gs.flatMap((g) => g.miembros).sort((a, b) => a - b), reparto.map((_, i) => i));
    assert.ok(Math.abs(gs.reduce((a, g) => a + g.peso, 0) - 100) < 1e-9);
    assert.ok(gs.every((g, i) => i === 0 || gs[i - 1].peso >= g.peso));
  }
});

test("los grupos: el efectivo es suyo salvo en divisa, y lo que no se sabe es Other", () => {
  assert.deepEqual(nombres("type").sort(), ["Cash", "Funds", "Stocks"]);
  assert.deepEqual(nombres("currency"), ["Euro", "US dollar"]);
  assert.deepEqual(nombres("country").sort(), ["Cash", "Global", "Other", "United States"]);
  assert.ok(nombres("sector").includes("Other"));
});

const M = { W: LIENZO.W, H: LIENZO.H };
const dentroDelDisco = (d) => d.dentro.every((b) => Math.hypot(b.x, b.y) + b.r <= d.R + 1e-6);
const sinPisarse = (bs) => bs.every((a, i) => bs.every((b, j) => j <= i || Math.hypot(a.x - b.x, a.y - b.y) >= (a.R ?? a.r) + (b.R ?? b.r) - 1e-6));

test("los discos caben con su nombre, no se pisan y guardan dentro sus burbujas", () => {
  for (const u of [2.4, 2.7, 3.4]) {
    for (const { id } of VISTAS.slice(1)) {
      const gs = agrupar(reparto, posiciones, id);
      const ds = colocarGrupos(gs, pesos, { ...M, u });
      assert.equal(ds.length, gs.length);
      assert.ok(sinPisarse(ds), `${id} u=${u}`);
      for (const d of ds) {
        assert.ok(d.x - d.R >= -1e-6 && d.x + d.R <= M.W + 1e-6 && d.y - d.R >= -1e-6);
        assert.ok(d.y + d.R + ALTO_ETIQUETA * u <= M.H + 1e-6, `${id} u=${u}: el nombre se sale`);
        assert.ok(dentroDelDisco(d) && sinPisarse(d.dentro));
      }
      // El area es el peso, a la misma escala en todos.
      const k = ds.flatMap((d, i) => d.dentro.map((b, j) => b.r / Math.sqrt(pesos[gs[i].miembros[j]])));
      assert.ok(Math.max(...k) - Math.min(...k) < 1e-6);
    }
  }
});

test("abrir un grupo: cabe, es mas grande que antes y deja a los demas debajo sin tocarlo", () => {
  for (const { id } of VISTAS.slice(1)) {
    const gs = agrupar(reparto, posiciones, id);
    const base = colocarGrupos(gs, pesos, M);
    gs.forEach((_, j) => {
      const ds = abrirGrupo(base, gs, pesos, j, M);
      assert.ok(ds[j].R > base[j].R, `${id} ${j}`);
      assert.ok(sinPisarse(ds) && ds.every(dentroDelDisco), `${id} ${j}`);
      for (const d of ds) assert.ok(d.x - d.R >= 0 && d.x + d.R <= M.W && d.y - d.R >= 0 && d.y + d.R <= M.H);
    });
  }
});

test("aguanta una cartera de una posicion, muchas posiciones y muchos grupos, y deprisa", () => {
  const una = [{ clave: "A", valor: 1, peso: 100 }];
  const g1 = agrupar(una, [{ ticker: "A" }], "country");
  const b1 = colocarGrupos(g1, [100], M);
  assert.ok(b1[0].R * 2 <= M.W);
  assert.ok(abrirGrupo(b1, g1, [100], 0, M)[0].R > 0);
  const t = performance.now();
  for (const sectores of [7, 11, 14]) {
    const ps = Array.from({ length: 30 }, (_, i) => ({ ticker: `T${i}`, mkt_eur: 60 - i * 1.7, sector: `Sector ${i % sectores}` }));
    const rep = repartoCartera(ps, 5);
    const gs = agrupar(rep, ps, "sector");
    const ds = colocarGrupos(gs, rep.map((p) => p.peso), M);
    assert.equal(ds.filter(Boolean).length, sectores + 1);
    assert.ok(sinPisarse(ds), `${sectores} sectores`);
  }
  assert.ok(performance.now() - t < 1500, `tarda ${performance.now() - t} ms`);
  assert.deepEqual(colocarGrupos([], [], M), []);
});
