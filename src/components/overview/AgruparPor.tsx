"use client";

import { useLayoutEffect, useRef, useState } from "react";

/**
 * "Group by" de Distribution: tres iconos en una pildora; el activo se abre y
 * dice su nombre, los otros lo dicen al pasar el raton.
 *
 * Con las tres palabras (Position / Sector / Type) no cabia junto a las
 * pestañas Distribution / News y salia cortado. Es un interruptor LOCAL de la
 * tarjeta, asi que lleva la pildora deslizante y su rebote (`--ease-snap`), el
 * unico sitio donde se usa.
 */
export type Agrupacion = "position" | "sector" | "type";

const OPCIONES: { id: Agrupacion; nombre: string; icono: React.ReactNode }[] = [
  {
    id: "position",
    nombre: "Position",
    icono: <path d="M3 4h10M3 8h7M3 12h4" />,
  },
  {
    id: "sector",
    nombre: "Sector",
    icono: (
      <>
        <path d="M8 2.5v5.5h5.5A5.5 5.5 0 1 1 8 2.5z" />
        <path d="M10 1.8a4.6 4.6 0 0 1 4.2 4.2H10z" />
      </>
    ),
  },
  {
    id: "type",
    nombre: "Type",
    icono: (
      <>
        <rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1.2" />
        <rect x="9" y="2.5" width="4.5" height="4.5" rx="1.2" />
        <rect x="2.5" y="9" width="4.5" height="4.5" rx="1.2" />
        <rect x="9" y="9" width="4.5" height="4.5" rx="1.2" />
      </>
    ),
  },
];

export default function AgruparPor({
  value,
  onChange,
}: {
  value: Agrupacion;
  onChange: (v: Agrupacion) => void;
}) {
  const caja = useRef<HTMLDivElement>(null);
  const marca = useRef<HTMLSpanElement>(null);
  const [listo, setListo] = useState(false);

  // La pildora sigue al boton activo MIENTRAS este se abre (su nombre aparece con
  // una transicion de ancho): se mide en cada cambio de tamaño, directo al DOM.
  useLayoutEffect(() => {
    const c = caja.current;
    const m = marca.current;
    if (!c || !m) return;
    const mueve = () => {
      const a = c.querySelector<HTMLElement>('[aria-checked="true"]');
      if (!a) return;
      m.style.width = `${a.offsetWidth}px`;
      m.style.transform = `translateX(${a.offsetLeft - 3}px)`;
    };
    mueve();
    const ro = new ResizeObserver(mueve);
    c.querySelectorAll("button").forEach((b) => ro.observe(b));
    // Sin transicion en el primer pintado: la pildora ya esta en su sitio.
    const t = requestAnimationFrame(() => setListo(true));
    return () => {
      ro.disconnect();
      cancelAnimationFrame(t);
    };
  }, [value]);

  return (
    <div ref={caja} className="agr" role="radiogroup" aria-label="Group by" data-listo={listo ? "true" : "false"}>
      <span ref={marca} className="agr-marca" aria-hidden />
      {OPCIONES.map((o) => {
        const activo = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={activo}
            aria-label={o.nombre}
            onClick={() => onChange(o.id)}
            onKeyDown={(e) => {
              if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
              e.preventDefault();
              const i = OPCIONES.findIndex((x) => x.id === value);
              const n = OPCIONES[(i + (e.key === "ArrowRight" ? 1 : OPCIONES.length - 1)) % OPCIONES.length];
              onChange(n.id);
              requestAnimationFrame(() =>
                caja.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus(),
              );
            }}
            tabIndex={activo ? 0 : -1}
            className="agr-op"
          >
            <svg
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              {o.icono}
            </svg>
            <span className="agr-nombre">{o.nombre}</span>
            {!activo && (
              <span className="agr-tip" aria-hidden>
                {o.nombre}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
