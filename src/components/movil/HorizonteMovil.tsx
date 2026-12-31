"use client";

import { type CSSProperties, useRef, useState } from "react";
import { signedEur } from "@/lib/calc";
import { arco, repartir, tramoEn } from "@/lib/horizonte";
import { vibrar } from "@/lib/haptico";
import { Centimos, useRodar } from "@/components/movil/Cifra";
import { type ParteAtribucion, redondo } from "@/components/movil/PodioMovil";

/**
 * El beneficio total en Performance (decision 0013): el borde del planeta ES el beneficio,
 * partido en lo que aun no se ha vendido, lo vendido, los dividendos y las comisiones. Al
 * tocar o recorrer el arco el numero pasa a ser el de ese tramo.
 *
 * Los tramos son composicion y no llevan verde ni rojo; el total si, que es rendimiento.
 * SOLO PINTA: el total y las partes son los de `ReturnAttribution`, los mismos del podio.
 */
const EXPLICA = ["not sold yet", "already sold", "paid to you", "paid to brokers"];
/** A que altura del lienzo (1000 de ancho) cae el centro del horizonte. */
const Y0 = 67;

export default function HorizonteMovil({ total, partes }: { total: number; partes: ParteAtribucion[] }) {
  const [elegido, setElegido] = useState<number | null>(null);
  const gesto = useRef<{ antes: number | null; ultimo: number | null; movido: boolean } | null>(null);
  const tramos = repartir(partes.map((p) => p.value));
  const varios = tramos.length > 1;
  const sel = varios && elegido !== null && tramos.some((t) => t.i === elegido) ? elegido : null;
  const valor = useRodar(sel === null ? total : partes[sel].value, String(sel));

  const en = (e: React.PointerEvent) => {
    const b = e.currentTarget.getBoundingClientRect();
    return tramoEn(tramos, ((e.clientX - b.left) / b.width) * 1000);
  };
  const bajar = (e: React.PointerEvent) => {
    if (!varios) return;
    const i = en(e);
    gesto.current = { antes: sel, ultimo: i, movido: false };
    if (i !== sel) vibrar();
    setElegido(i);
  };
  const mover = (e: React.PointerEvent) => {
    const g = gesto.current;
    if (!g) return;
    const i = en(e);
    if (i === g.ultimo) return;
    g.ultimo = i;
    g.movido = true;
    vibrar();
    setElegido(i);
  };
  const soltar = () => {
    const g = gesto.current;
    gesto.current = null;
    // Tocar otra vez el mismo tramo vuelve al total.
    if (g && !g.movido && g.antes === g.ultimo) setElegido(null);
  };

  if (tramos.length === 0) return null;
  return (
    <section aria-label="Total profit" className="m-horizonte">
      <div className="m-arco" data-horizonte={Y0} onPointerDown={bajar} onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar}>
        <svg viewBox="0 0 1000 190" aria-hidden>
          {tramos.map((t, k) => (
            <g
              key={partes[t.i].label}
              data-parte={t.i}
              data-estado={sel === null ? undefined : sel === t.i ? "si" : "no"}
              style={{ "--k": k } as CSSProperties}
            >
              <path className="m-arco-tubo" pathLength={1} d={arco(t.x1, t.x2, Y0)} />
              <path className="m-arco-brillo" pathLength={1} d={arco(t.x1, t.x2, Y0, 7)} />
            </g>
          ))}
        </svg>
      </div>
      <p className="m-arco-cifra" style={sel === null ? { color: total >= 0 ? "var(--pos)" : "var(--neg)" } : undefined}>
        <Centimos texto={signedEur(valor)} />
      </p>
      <p className="m-arco-nombre" aria-live="polite">
        {sel === null ? "Total profit" : `${partes[sel].label}, ${EXPLICA[sel]}`}
      </p>
      {varios && (
        <div className="m-arco-partes" data-elegida={sel !== null || undefined}>
          {tramos.map((t) => (
            <button key={partes[t.i].label} type="button" data-parte={t.i} aria-pressed={sel === t.i} onClick={() => setElegido(sel === t.i ? null : t.i)}>
              <i aria-hidden />
              {partes[t.i].label}
              <b>{redondo(partes[t.i].value)}</b>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
