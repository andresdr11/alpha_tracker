// Pruebas de las etiquetas de fecha y de la curva de hoy. Sin red, sin navegador.
//
//   node --test src/lib/fechas-y-curva.test.mjs
//
// El requisito que motiva todo esto: un punto de HOY no puede llevar nunca la
// etiqueta de otro dia, y la hora que se ensena es la de quien mira.
import test from "node:test";
import assert from "node:assert/strict";

import { fmtDate, formatStamp } from "./calc.ts";
import {
  buildCurve,
  isoOf,
  joinCurve,
  withLiveDay,
  withLiveInstant,
} from "./intraday.ts";

const MAD = "Europe/Madrid";
const sec = (iso) => Date.parse(iso) / 1000;

// ---------------------------------------------------------------- etiquetas

test("el cierre del viernes (21:00 UTC) son las 22:00 en Madrid, no las 21:00", () => {
  assert.match(formatStamp("2026-11-20T21:00:00+00:00", MAD), /Fri,? 20 Nov 2026 · 22:00$/);
  assert.match(formatStamp("2026-11-20T21:00:00+00:00", "UTC"), /Fri,? 20 Nov 2026 · 21:00$/);
});

test("la cabecera y el tooltip cuentan el mismo instante", () => {
  for (const stamp of ["2026-11-23T14:59:00.000Z", "2026-11-20T21:00:00+00:00", "2026-11-23T08:00:00Z"]) {
    const largo = formatStamp(stamp, MAD);
    const corto = fmtDate(stamp, MAD);
    const hora = largo.slice(-5);
    assert.equal(corto.slice(-5), hora, stamp);
    const dia = largo.match(/(\d{1,2} \w{3}) 2026/)[1];
    assert.ok(corto.includes(dia), `${corto} deberia contener ${dia}`);
  }
});

test("la hora de la pantalla es la del reloj de quien mira (15:59 en Madrid)", () => {
  assert.match(fmtDate("2026-11-23T14:59:00.000Z", MAD), /Mon,? 23 Nov · 15:59$/);
});

test("una marca solo con dia no es un instante: no se mueve de dia ni gana hora", () => {
  assert.match(formatStamp("2026-11-20", MAD), /^Fri,? 20 Nov 2026$/);
  assert.equal(fmtDate("2026-11-20", MAD), "20 Nov 2026");
  // Ni siquiera a las 23:30 UTC cambia de dia.
  assert.equal(fmtDate("2026-11-20", "Pacific/Auckland"), "20 Nov 2026");
});

test("el dia que cambia de hora no se descuadra una hora", () => {
  // 29/03/2026: a la 01:00 UTC Madrid pasa de CET (+1) a CEST (+2).
  assert.match(fmtDate("2026-03-29T00:30:00Z", MAD), /01:30$/);
  assert.match(fmtDate("2026-03-29T01:30:00Z", MAD), /03:30$/);
  // 25/10/2026: a la 01:00 UTC pasa de CEST a CET.
  assert.match(fmtDate("2026-10-25T00:30:00Z", MAD), /02:30$/);
  assert.match(fmtDate("2026-10-25T01:30:00Z", MAD), /02:30$/);
});

test("pasada la medianoche local, el dia es el de quien mira", () => {
  // 23:30 UTC del viernes es ya las 00:30 del sabado en Madrid.
  assert.match(fmtDate("2026-11-20T23:30:00Z", MAD), /Sat,? 21 Nov · 00:30$/);
});

// -------------------------------------------------------------------- curva

const LUNES = "2026-11-23";
const pos = (ticker, units, currency = "EUR") => ({ ticker, units, currency });
const q = (price, prevClose, at, currency = "EUR") => ({ price, prevClose, at, session: null, currency });

function escenario(over = {}) {
  const tick = sec(`${LUNES}T14:45:00Z`);
  const quotes = {
    quotes: {
      // Milan: abre a las 08:00 UTC.
      GDX: q(76, 72, sec(`${LUNES}T14:29:00Z`)),
      // Nueva York: abre a las 14:30 UTC.
      NVDA: q(160, 125, tick, "USD"),
      // Fondo: Yahoo lo publica con dias de retraso.
      FUND: q(1.6282, 1.6194, sec("2026-11-18T21:00:00Z")),
    },
    fx: { USD: 1.1 },
    fetchedAt: tick,
    ...over.quotes,
  };
  const t = (hh, mm) => sec(`${LUNES}T${hh}:${mm}:00Z`);
  const bars = {
    bars: {
      GDX: [[t("08", "00"), 72], [t("08", "05"), 72.5], [t("14", "25"), 76]],
      NVDA: [[t("14", "30"), 150], [t("14", "35"), 155], [t("14", "40"), 160]],
      FUND: [],
      ...over.bars,
    },
    fetchedAt: tick,
  };
  const positions = over.positions ?? [pos("GDX", 20), pos("NVDA", 10, "USD"), pos("FUND", 100)];
  const cashEur = 1000;
  const total = (px) =>
    cashEur + positions.reduce((a, p) => {
      const rate = p.currency === "USD" ? 1.1 : 1;
      return a + (p.units * px[p.ticker]) / rate;
    }, 0);
  const totalEur = total({ GDX: 76, NVDA: 160, FUND: 1.6282 });
  return { positions, quotes, bars, cashEur, totalEur, tick, total };
}

test("la curva de hoy empieza HOY y cada punto lleva su instante, nunca el del viernes", () => {
  const e = escenario();
  const curva = buildCurve(e);
  assert.ok(curva && curva.length > 2);
  for (const p of curva) {
    assert.ok(p.date.startsWith(LUNES), `${p.date} no es de hoy`);
  }
  // La primera vela del dia es la de Milan, a las 08:00 UTC = 09:00 en Madrid.
  assert.equal(curva[0].date, `${LUNES}T08:00:00.000Z`);
  assert.match(fmtDate(curva[0].date, MAD), /09:00$/);
});

test("el ultimo punto es el valor del KPI al centimo y lleva la hora del ultimo precio", () => {
  const e = escenario();
  const curva = buildCurve(e);
  const ultimo = curva[curva.length - 1];
  assert.equal(ultimo.value, Math.round(e.totalEur * 100) / 100);
  assert.equal(ultimo.date, isoOf(e.tick));
  assert.match(fmtDate(ultimo.date, MAD), /15:45$/);
});

test("los instantes crecen y estan a 5 minutos (salvo el ultimo, que es el del precio)", () => {
  const curva = buildCurve(escenario());
  for (let i = 1; i < curva.length - 1; i++) {
    assert.equal(Date.parse(curva[i].date) - Date.parse(curva[i - 1].date), 300_000);
  }
  assert.ok(Date.parse(curva.at(-1).date) > Date.parse(curva.at(-2).date));
});

test("antes de abrir Nueva York esa posicion vale su cierre anterior", () => {
  const e = escenario();
  const curva = buildCurve(e);
  // 08:00: GDX en su primera vela (72), NVDA sin velas -> 125 (su prevClose),
  // el fondo plano en su ultimo precio.
  const esperado = e.total({ GDX: 72, NVDA: 125, FUND: 1.6282 });
  assert.equal(curva[0].value, Math.round(esperado * 100) / 100);
});

test("un fondo con precio de dias atras no mete velas de otro dia en la curva de hoy", () => {
  const e = escenario({ bars: { FUND: [[sec("2026-11-18T21:00:00Z"), 1.6282]] } });
  const curva = buildCurve(e);
  assert.ok(curva.every((p) => p.date.startsWith(LUNES)));
  // Y su valor no se mueve a lo largo del dia: es el ultimo precio publicado.
  const sinFondo = buildCurve(escenario({ positions: [pos("GDX", 20), pos("NVDA", 10, "USD")] }));
  assert.ok(sinFondo);
});

test("todo o nada: falta una cotizacion, un cambio o un cierre anterior -> no hay curva", () => {
  const e = escenario();
  const sinNvda = { ...e.quotes, quotes: { GDX: e.quotes.quotes.GDX, FUND: e.quotes.quotes.FUND } };
  assert.equal(buildCurve({ ...e, quotes: sinNvda }), null);
  assert.equal(buildCurve({ ...e, quotes: { ...e.quotes, fx: {} } }), null);
  const sinPrev = { ...e.quotes, quotes: { ...e.quotes.quotes, GDX: q(76, null, sec(`${LUNES}T14:29:00Z`)) } };
  assert.equal(buildCurve({ ...e, quotes: sinPrev }), null);
  assert.equal(buildCurve({ ...e, quotes: null }), null);
  assert.equal(buildCurve({ ...e, bars: null }), null);
});

test("sin ninguna vela de hoy no hay curva (se queda lo del sync)", () => {
  const e = escenario({ bars: { GDX: [], NVDA: [], FUND: [] } });
  assert.equal(buildCurve(e), null);
});

test("el fin de semana (todo el precio es del viernes) la curva usa el viernes y su etiqueta es la del viernes", () => {
  const vie = (hh, mm) => sec(`2026-11-20T${hh}:${mm}:00Z`);
  const quotes = {
    quotes: {
      GDX: q(71.86, 75.66, vie("16", "30")),
      NVDA: q(125.53, 145.98, vie("21", "00"), "USD"),
    },
    fx: { USD: 1.1 },
    fetchedAt: vie("21", "00"),
  };
  const bars = {
    bars: { GDX: [[vie("08", "00"), 75], [vie("16", "25"), 71.86]], NVDA: [[vie("14", "30"), 140], [vie("20", "55"), 125.53]] },
    fetchedAt: 0,
  };
  const positions = [pos("GDX", 20), pos("NVDA", 10, "USD")];
  const curva = buildCurve({ positions, quotes, bars, cashEur: 0, totalEur: 5000 });
  assert.ok(curva.every((p) => p.date.startsWith("2026-11-20")));
  assert.match(fmtDate(curva.at(-1).date, MAD), /Fri,? 20 Nov · 22:00$/);
});

// ----------------------------------------------------- el punto en vivo

test("un valor de hoy sobre una serie que acaba el viernes se AÑADE, no pisa al viernes", () => {
  const viernes = [{ date: "2026-11-20T21:00:00+00:00", value: 24000 }];
  const tick = sec(`${LUNES}T14:45:00Z`);
  const out = withLiveInstant(viernes, 13500.40, tick);
  assert.equal(out.length, 2);
  assert.equal(out[0].value, 24000, "el viernes no se toca");
  assert.equal(out[1].date, isoOf(tick));
  assert.ok(out[1].date.startsWith(LUNES));
});

test("si el sync ya es mas reciente que el tick, se actualiza el ultimo punto", () => {
  const tick = sec(`${LUNES}T14:45:00Z`);
  const serie = [{ date: `${LUNES}T14:50:00+00:00`, value: 1 }];
  const out = withLiveInstant(serie, 2, tick);
  assert.equal(out.length, 1);
  assert.equal(out[0].date, serie[0].date);
  assert.equal(out[0].value, 2);
});

test("serie diaria: el lunes se añade como lunes; si el sync ya lo escribio, se actualiza", () => {
  const tick = sec(`${LUNES}T14:45:00Z`);
  const hastaViernes = [{ date: "2026-11-19", value: 10 }, { date: "2026-11-20", value: 11 }];
  const a = withLiveDay(hastaViernes, 12, tick);
  assert.deepEqual(a.map((p) => p.date), ["2026-11-19", "2026-11-20", LUNES]);
  assert.equal(a[1].value, 11, "el viernes no se toca");
  const b = withLiveDay([...hastaViernes, { date: LUNES, value: 11.5 }], 12, tick);
  assert.equal(b.length, 3);
  assert.equal(b[2].value, 12);
});

test("1W: lo guardado anterior a hoy + la curva de hoy, sin solaparse", () => {
  const e = escenario();
  const curva = buildCurve(e);
  const guardado = [
    { date: "2026-11-20T20:55:00+00:00", value: 1 },
    { date: "2026-11-20T21:00:00+00:00", value: 2 },
    { date: `${LUNES}T08:05:00+00:00`, value: 3 }, // un sync de esta manana: lo sustituye la curva
  ];
  const out = joinCurve(guardado, curva);
  assert.deepEqual(out.slice(0, 2).map((p) => p.value), [1, 2]);
  assert.equal(out[2].date, curva[0].date);
  assert.equal(out.length, 2 + curva.length);
});

// ------------------------------------------- inicio de rango sin zona horaria
//
// Un dia sin hora no tiene zona. `rangeStartISO` leia el dia como medianoche
// LOCAL y lo escribia en UTC: en Madrid 1W, 1M, 1Y y 5Y empezaban un dia antes que
// en Nueva York, y la ventana abria una sesion antes de la cuenta.
test("el inicio de cada rango es el mismo en cualquier zona horaria", async () => {
  const { rangeStartISO } = await import("./calc.ts");
  const p = [{ date: "2026-11-26", value: 1 }];
  const esperado = {
    "1W": "2026-11-19",
    "1M": "2026-10-26",
    "1Y": "2025-11-26",
    "5Y": "2021-11-26",
    YTD: "2026-01-01",
  };
  const antes = process.env.TZ;
  try {
    for (const tz of ["UTC", "Europe/Madrid", "America/New_York", "Asia/Tokyo", "Pacific/Kiritimati", "Pacific/Pago_Pago"]) {
      process.env.TZ = tz;
      for (const [r, dia] of Object.entries(esperado)) assert.equal(rangeStartISO(p, r), dia, `${r} en ${tz}`);
    }
  } finally {
    if (antes === undefined) delete process.env.TZ;
    else process.env.TZ = antes;
  }
});

// El 27/11/2026 el 1D daba un salto a las 10:00 de Madrid: el pre-market
// americano (04:00 en Nueva York) metia de golpe el hueco de la noche de AMZN,
// NVDA... El 1D dibuja solo la sesion regular.
test("velasRegulares deja fuera el pre-market y el after-hours, y los huecos", async () => {
  const { velasRegulares } = await import("./intraday.ts");
  const s = (hm) => Date.parse(`2026-11-27T${hm}:00Z`) / 1000;
  const res = {
    meta: { currentTradingPeriod: { regular: { start: s("14:30"), end: s("21:00") } } },
    timestamp: [s("09:00"), s("14:25"), s("14:30"), s("14:35"), s("14:40"), s("21:00")],
    indicators: { quote: [{ close: [248, 249, 248.57, null, 250, 251] }] },
  };
  assert.deepEqual(velasRegulares(res), [[s("14:30"), 248.57], [s("14:40"), 250]]);
  // Sin periodo regular, todas las que tienen cierre.
  assert.equal(velasRegulares({ ...res, meta: {} }).length, 5);
  assert.deepEqual(velasRegulares(null), []);
});
