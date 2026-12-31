// Pruebas de la seleccion de noticias. Sin red.
import test from "node:test";
import assert from "node:assert/strict";

import { claveDeNombre, elegirNoticias, haceCuanto, SIMBOLO_VALIDO } from "./noticias.ts";

const n = (uuid, at, related = [], extra = {}) => ({
  uuid,
  title: `Titular ${uuid}`,
  publisher: "Reuters",
  link: `https://finance.yahoo.com/news/${uuid}.html`,
  providerPublishTime: at,
  type: "STORY",
  relatedTickers: related,
  ...extra,
});

test("las mas recientes primero, sin repetidas entre busquedas", () => {
  const out = elegirNoticias([
    { simbolo: "AMZN", news: [n("a", 100, ["AMZN"]), n("b", 300, ["AMZN", "NVDA"])] },
    { simbolo: "NVDA", news: [n("b", 300, ["AMZN", "NVDA"]), n("c", 200, ["NVDA"])] },
  ]);
  assert.deepEqual(out.map((x) => x.id), ["b", "c", "a"]);
});

test("se atribuye a la posicion de mas peso que cita", () => {
  const out = elegirNoticias([
    { simbolo: "AMZN", news: [] },
    { simbolo: "NVDA", news: [n("b", 300, ["NVDA", "AMZN"])] },
  ]);
  assert.equal(out[0].simbolo, "AMZN");
});

test("descarta lo que no cita ninguna de tus posiciones", () => {
  const out = elegirNoticias([{ simbolo: "AMZN", news: [n("x", 100, ["CEG", "VST"]), n("y", 90, [])] }]);
  assert.deepEqual(out.map((x) => [x.id, x.simbolo]), [["y", "AMZN"]]);
});

test("como mucho dos por posicion y cinco en total", () => {
  const muchas = Array.from({ length: 6 }, (_, i) => n(`a${i}`, 1000 - i, ["AMZN"]));
  const otras = Array.from({ length: 6 }, (_, i) => n(`b${i}`, 500 - i, ["NVDA"]));
  const mas = Array.from({ length: 6 }, (_, i) => n(`c${i}`, 400 - i, ["HOOD"]));
  const out = elegirNoticias([
    { simbolo: "AMZN", news: muchas },
    { simbolo: "NVDA", news: otras },
    { simbolo: "HOOD", news: mas },
  ]);
  assert.deepEqual(out.map((x) => x.id), ["a0", "a1", "b0", "b1", "c0"]);
});

test("ignora lo que no es una noticia o viene incompleto o sin https", () => {
  const out = elegirNoticias([
    {
      simbolo: "AMZN",
      news: [
        n("v", 100, ["AMZN"], { type: "VIDEO" }),
        n("t", 100, ["AMZN"], { title: "" }),
        n("j", 100, ["AMZN"], { link: "javascript:alert(1)" }),
        n("ok", 100, ["AMZN"]),
      ],
    },
  ]);
  assert.deepEqual(out.map((x) => x.id), ["ok"]);
});

test("hora relativa y simbolos validos", () => {
  assert.equal(haceCuanto(0, 30), "1m ago");
  assert.equal(haceCuanto(0, 7200), "2h ago");
  assert.equal(haceCuanto(0, 3 * 86_400), "3d ago");
  for (const s of ["AMZN", "GDX.AS", "EURUSD=X", "^GSPC", "0P0001XYZ.F"]) assert.ok(SIMBOLO_VALIDO.test(s), s);
  for (const s of ["", "AMZN&x=1", "a b", "<script>"]) assert.ok(!SIMBOLO_VALIDO.test(s), s);
});

test("la palabra del nombre que se busca en el titular", () => {
  assert.equal(claveDeNombre("Amazon.com Inc."), "Amazon");
  assert.equal(claveDeNombre("NVIDIA Corporation"), "NVIDIA");
  assert.equal(claveDeNombre("Robinhood Markets Inc. Class A Common Stock"), "Robinhood");
  assert.equal(claveDeNombre("The Walt Disney Company"), null);
  assert.equal(claveDeNombre(""), null);
  assert.equal(claveDeNombre(null), null);
});

test("primero las que nombran tu empresa en el titular; las de pasada solo rellenan", () => {
  const out = elegirNoticias(
    [
      {
        simbolo: "AMZN",
        clave: "Amazon",
        news: [
          n("pasada", 900, ["CEG", "AMZN"], { title: "The Nuclear Stock AI Investors Loved Is Down 33%" }),
          n("directa", 100, ["AMZN"], { title: "Amazon expands AI data centers" }),
        ],
      },
      { simbolo: "NVDA", clave: "NVIDIA", news: [n("nv", 200, ["NVDA"], { title: "Nvidia earnings beat" })] },
    ],
    2,
  );
  assert.deepEqual(out.map((x) => x.id), ["nv", "directa"]);
  const relleno = elegirNoticias([{ simbolo: "AMZN", clave: "Amazon", news: [n("pasada", 900, ["AMZN"], { title: "Big tech week" })] }]);
  assert.deepEqual(relleno.map((x) => x.id), ["pasada"]);
});

test("se atribuye a la posicion que nombra el titular aunque se buscara otra", () => {
  const out = elegirNoticias([
    { simbolo: "AMZN", clave: "Amazon", news: [n("x", 100, ["AMZN", "HOOD"], { title: "Robinhood stock jumps" })] },
    { simbolo: "HOOD", clave: "Robinhood", news: [] },
  ]);
  assert.equal(out[0].simbolo, "HOOD");
});

test("el ticker en el titular cuenta tal cual, y uno de dos letras no", () => {
  const out = elegirNoticias([
    { simbolo: "GE", clave: null, news: [n("ge", 100, ["GE"], { title: "GE is up" })] },
    { simbolo: "HOOD", clave: null, news: [n("hood", 50, ["HOOD"], { title: "HOOD: what to know" })] },
  ], 1);
  assert.deepEqual(out.map((x) => x.id), ["hood"]);
});
