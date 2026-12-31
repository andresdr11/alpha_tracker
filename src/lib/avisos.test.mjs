// Que se avisa en el movil y con que palabras. Sin red.
import { test } from "node:test";
import assert from "node:assert/strict";
import { AJUSTES_INICIALES, avisosDeAhora, enHorario, hitoBajo, limpiarAjustes } from "./avisos.ts";
import { eur, eurSinTapar, fijarPrivado, nombreCorto, signedEur, signedPct, taparEuros } from "./calc.ts";
import { cambioDelDia, revalue } from "./market.ts";

const sec = (iso) => Date.parse(iso) / 1000;
const F = { pct: signedPct, eur: (n) => eur(n, { decimals: 0 }), signedEur, nombre: (p) => nombreCorto(p.description) || p.ticker };

// Martes 29/12/2026: Milan 08:00-16:30 UTC, Nueva York 14:30-21:00 UTC (22:00 en Madrid).
const NY = { start: sec("2026-12-29T14:30:00Z"), end: sec("2026-12-29T21:00:00Z") };
const MI = { start: sec("2026-12-29T08:00:00Z"), end: sec("2026-12-29T16:30:00Z") };
const DESC = { AMZN: "Amazon.com Inc.", NVDA: "NVIDIA Corporation", NOVO: "Novo Nordisk A/S", GDX: "VanEck Gold Miners UCITS ETF" };
const q = (price, prevClose, at, session) => ({ price, prevClose, at: sec(at), session, currency: "EUR" });

/** Una cartera real pasada por `revalue()`: las cifras del aviso son las de la app. */
function mercado(precios, { cash = 1000, sp500 = 0.6 } = {}) {
  const quotes = { quotes: precios, fx: {}, fetchedAt: 0 };
  const positions = Object.keys(precios).map((t) => ({ ticker: t, description: DESC[t] ?? t, units: 10, currency: "EUR", cost_eur: 0 }));
  const v = revalue(positions, quotes, cash);
  return { positions: v.positions, quotes, totalEur: v.totalEur, dayEur: v.dayEur, dayPct: cambioDelDia(v.totalEur, v.dayEur).pct, sp500 };
}
const dia = (at = "2026-12-29T21:00:01Z") => ({
  AMZN: q(103.4, 100, at, NY),
  NVDA: q(101, 100, at, NY),
  NOVO: q(93.9, 100, at, NY),
  GDX: q(70, 70, "2026-12-29T16:30:00Z", MI),
});
const estado = (ahora, extra = {}) => ({
  ahora: sec(ahora),
  tz: "Europe/Madrid",
  ajustes: { ...AJUSTES_INICIALES },
  desde: "2026-12-26",
  mercado: null,
  maximo: 1e9,
  dividendos: [],
  sync: { ultimoBueno: "2026-12-29T17:00:00Z", fallando: false, motivo: null },
  enviados: [],
  ...extra,
});
const de = (e, tipo) => avisosDeAhora(e, F).find((a) => a.tipo === tipo);

test("el cierre sale 10 minutos despues de la ultima bolsa, con el % de la app", () => {
  const m = mercado(dia());
  assert.equal(de(estado("2026-12-29T21:05:00Z", { mercado: m }), "cierre"), undefined);
  const a = de(estado("2026-12-29T21:15:00Z", { mercado: m }), "cierre");
  assert.equal(a.titulo, `Portfolio ${signedPct(m.dayPct)} today`);
  assert.equal(a.cuerpo, "S&P 500 +0.60%. Best: Amazon.com +3.40%. Worst: Novo Nordisk A/S −6.10%.");
  assert.equal(a.clave, "cierre:2026-12-29");
});

test("el cierre no se repite, ni llega tarde si el vigilante estuvo parado", () => {
  const m = mercado(dia());
  const env = [{ tipo: "cierre", clave: "cierre:2026-12-29", refs: [] }];
  assert.equal(de(estado("2026-12-29T21:25:00Z", { mercado: m, enviados: env }), "cierre"), undefined);
  const corto = { ...NY, end: sec("2026-12-29T18:00:00Z") };
  const p = { AMZN: q(103, 100, "2026-12-29T18:00:00Z", corto) };
  assert.ok(de(estado("2026-12-29T18:15:00Z", { mercado: mercado(p) }), "cierre"), "media jornada: a los 10 minutos de su cierre");
  assert.equal(de(estado("2026-12-29T21:15:00Z", { mercado: mercado(p) }), "cierre"), undefined);
});

test("un festivo no tiene cierre: las cotizaciones son de otro dia", () => {
  const ayer = { start: NY.start - 86400, end: NY.end - 86400 };
  const m = mercado({ AMZN: q(103, 100, "2026-12-28T21:00:00Z", ayer) });
  assert.equal(de(estado("2026-12-29T21:15:00Z", { mercado: m }), "cierre"), undefined);
});

test("sin euros mientras no se pidan, en ningun aviso", () => {
  const e = estado("2026-12-29T21:15:00Z", {
    mercado: mercado(dia()),
    maximo: 3000,
    dividendos: [{ ticker: "V", description: "Visa Inc.", date: "2026-12-29", amount_eur: 4.2 }],
  });
  const todos = (importes) =>
    ["2026-12-29T20:55:00Z", "2026-12-29T21:15:00Z"].flatMap((t) =>
      avisosDeAhora({ ...e, ahora: sec(t), ajustes: { ...e.ajustes, importes } }, F),
    );
  const sin = todos(false);
  assert.deepEqual([...new Set(sin.map((a) => a.tipo))].sort(), ["cierre", "dividendo", "movimiento"]);
  assert.ok(!JSON.stringify(sin.map((a) => [a.titulo, a.cuerpo])).includes("€"));
  for (const a of todos(true)) assert.ok(`${a.titulo}${a.cuerpo}`.includes("€"), a.tipo);
});

test("un movimiento fuerte: el % de la fila, y una vez al dia por posicion", () => {
  const m = mercado(dia("2026-12-29T16:00:00Z"));
  const e = estado("2026-12-29T16:05:00Z", { mercado: m });
  const a = de(e, "movimiento");
  assert.equal(a.titulo, "Novo Nordisk A/S −6.10% today");
  assert.equal(a.url, "/position/NOVO");
  assert.deepEqual(a.refs, ["NOVO"]);
  assert.equal(de({ ...e, enviados: [a] }, "movimiento"), undefined);
});

test("varios a la vez son un solo aviso, y como mucho dos avisos al dia", () => {
  const p = dia("2026-12-29T16:00:00Z");
  p.AMZN.price = 88;
  p.NVDA.price = 92;
  p.GDX = q(60, 70, "2026-12-29T16:00:00Z", MI);
  const e = estado("2026-12-29T16:05:00Z", { mercado: mercado(p) });
  const a = de(e, "movimiento");
  assert.equal(a.titulo, "4 positions moved more than 5%");
  assert.equal(a.cuerpo, "VanEck Gold Miners −14.29%, Amazon.com −12.00%, NVIDIA −8.00% and 1 more.");
  const dos = [1, 2].map((n) => ({ tipo: "movimiento", clave: `movimiento:2026-12-29:${n}`, refs: [`X${n}`] }));
  assert.equal(de({ ...e, enviados: dos }, "movimiento"), undefined);
  assert.ok(de({ ...e, enviados: dos.map((x) => ({ ...x, clave: x.clave.replace("-29", "-28") })) }, "movimiento"), "los de ayer no cuentan");
});

test("lo que no ha abierto hoy no se mueve, aunque su ultimo cierre fuera un salto", () => {
  const p = { AMZN: q(80, 100, "2026-12-28T21:00:00Z", NY), GDX: q(70, 69, "2026-12-29T10:00:00Z", MI) };
  assert.equal(de(estado("2026-12-29T10:05:00Z", { mercado: mercado(p) }), "movimiento"), undefined);
});

test("un hito solo la primera vez que se pasa", () => {
  assert.deepEqual([4999, 5000, 25_695, 99_999, 130_000, 620_000].map(hitoBajo), [null, 5000, 25_000, 95_000, 125_000, 600_000]);
  const m = { ...mercado(dia("2026-12-29T16:00:00Z")), totalEur: 30_010 };
  const e = estado("2026-12-29T16:05:00Z", { mercado: m, maximo: 29_990, ajustes: { ...AJUSTES_INICIALES, importes: true } });
  assert.equal(de(e, "hito").titulo, "Portfolio above €30,000");
  assert.equal(de({ ...e, maximo: 30_400 }, "hito"), undefined);
  assert.equal(de({ ...e, maximo: null }, "hito"), undefined);
});

test("dividendos: solo desde que se activaron, y ninguno dos veces", () => {
  const d = (ticker, date, amount_eur) => ({ ticker, description: `${ticker} Group Inc.`, date, amount_eur });
  const e = estado("2026-12-29T10:05:00Z", { dividendos: [d("V", "2026-12-28", 4.2), d("KO", "2026-12-20", 9)] });
  const a = de(e, "dividendo");
  assert.equal(a.titulo, "Dividend from V Group");
  assert.equal(de({ ...e, enviados: [a], dividendos: [d("V", "2026-12-28", 4.21)] }, "dividendo"), undefined, "un centimo de diferencia no lo hace nuevo");
  const dos = de({ ...e, enviados: [a], dividendos: [...e.dividendos, d("MSFT", "2026-12-29", 1), d("AAPL", "2026-12-29", 1)] }, "dividendo");
  assert.equal(dos.titulo, "2 dividends received");
});

test("el sync: un fallo suelto no se cuenta, doce horas si, y una vez", () => {
  const sync = { ultimoBueno: "2026-12-29T05:00:00Z", fallando: true, motivo: null };
  assert.equal(de(estado("2026-12-29T16:05:00Z", { sync }), "sync"), undefined);
  const a = de(estado("2026-12-29T17:05:00Z", { sync }), "sync");
  assert.equal(a.cuerpo, "Your positions are from 29 Dec, 06:00.");
  assert.equal(de(estado("2026-12-29T18:05:00Z", { sync, enviados: [a] }), "sync"), undefined);
});

test("con posiciones de hace dia y medio no se habla de precios", () => {
  const sync = { ultimoBueno: "2026-12-28T05:00:00Z", fallando: true, motivo: null };
  const r = avisosDeAhora(estado("2026-12-29T21:15:00Z", { mercado: mercado(dia()), sync }), F);
  assert.deepEqual(r.map((a) => a.tipo), ["sync"]);
});

test("de 23:00 a 08:00, hora de quien recibe, silencio", () => {
  assert.equal(enHorario(sec("2026-12-29T06:55:00Z"), "Europe/Madrid"), false);
  assert.equal(enHorario(sec("2026-12-29T07:00:00Z"), "Europe/Madrid"), true);
  assert.equal(enHorario(sec("2026-12-29T21:55:00Z"), "Europe/Madrid"), true);
  assert.equal(enHorario(sec("2026-12-29T22:00:00Z"), "Europe/Madrid"), false);
  // En verano el cierre de Nueva York tambien son las 22:00 de Madrid: 20:00 UTC.
  assert.equal(enHorario(sec("2026-07-28T20:15:00Z"), "Europe/Madrid"), true);
});

test("cada interruptor apaga lo suyo, y unos ajustes raros caen a los de fabrica", () => {
  const e = estado("2026-12-29T21:05:00Z", { mercado: mercado(dia()), ajustes: limpiarAjustes({ movimientos: false }) });
  assert.equal(de(e, "movimiento"), undefined);
  assert.deepEqual(limpiarAjustes({ umbral: 7, importes: "yes" }), AJUSTES_INICIALES);
  assert.deepEqual(limpiarAjustes(null), AJUSTES_INICIALES);
});

test("con el modo privado, la lista tapa los euros y el aviso que se manda no", () => {
  const t = "Portfolio +1.15% today (+€1,520.40)";
  assert.equal(taparEuros(t), t);
  fijarPrivado(true);
  try {
    assert.equal(taparEuros(t), "Portfolio +1.15% today (+€••••)");
    assert.equal(taparEuros("Portfolio above €30,000. S&P 500 +0.60%."), "Portfolio above €••••. S&P 500 +0.60%.");
    assert.equal(eurSinTapar(1520.40), "€1,520.40");
  } finally {
    fijarPrivado(false);
  }
});
