"use client";

import { useEffect, useState } from "react";

/** Colores de composicion para quien no tiene logo o lo tiene en blanco y negro. */
const RAMPA = ["#8b7cf6", "#60a5fa", "#2dd4bf", "#e5b769", "#38bdf8", "#c4b5fd"];
const deReserva = (ticker: string) => RAMPA[[...ticker].reduce((a, c) => a + c.charCodeAt(0), 0) % RAMPA.length];

const hsl = (h: number, s: number, l: number) => {
  const f = (n: number) => {
    const k = (n + h * 12) % 12;
    return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return `#${[f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
};

/**
 * El color de una empresa, sacado de su logo: el tono que mas pesa entre los que tienen
 * color. Es la luz del cielo en su ficha. El logo viaja dentro de la pagina (data URI), asi
 * que se puede leer; si no se pudiera, un color de la rampa.
 */
async function leer(src: string): Promise<string | null> {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = src;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = c.height = 24;
  const cx = c.getContext("2d", { willReadFrequently: true });
  if (!cx) return null;
  cx.drawImage(img, 0, 0, 24, 24);
  const d = cx.getImageData(0, 0, 24, 24).data;
  const cubos = new Map<number, { peso: number; h: number; s: number }>();
  for (let i = 0; i < d.length; i += 4) {
    const [r, g, b, a] = [d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, d[i + 3] / 255];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const v = max - min;
    // Gris, casi negro o casi blanco: no es el color de nadie.
    if (a < 0.5 || v < 0.18 || max < 0.2) continue;
    const h = (((max === r ? (g - b) / v : max === g ? 2 + (b - r) / v : 4 + (r - g) / v) + 6) % 6) / 6;
    const k = Math.floor(h * 18);
    const q = cubos.get(k) ?? { peso: 0, h: 0, s: 0 };
    q.peso += v;
    q.h += h * v;
    q.s += (v / max) * v;
    cubos.set(k, q);
  }
  const mejor = [...cubos.values()].sort((x, y) => y.peso - x.peso)[0];
  if (!mejor || mejor.peso < 6) return null;
  return hsl(mejor.h / mejor.peso, Math.max(0.6, Math.min(0.95, mejor.s / mejor.peso)), 0.58);
}

const leidos = new Map<string, string>();

export function useColorLogo(ticker: string, src: string | null): string {
  const [color, setColor] = useState(() => leidos.get(ticker) ?? deReserva(ticker));
  useEffect(() => {
    if (!src || leidos.has(ticker)) return;
    let vivo = true;
    leer(src)
      .then((c) => {
        if (!c) return;
        leidos.set(ticker, c);
        if (vivo) setColor(c);
      })
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [ticker, src]);
  return color;
}
