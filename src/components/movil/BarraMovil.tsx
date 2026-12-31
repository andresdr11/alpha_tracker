"use client";

import { type CSSProperties, type ReactNode, useEffect, useRef } from "react";
import type { Seccion } from "@/components/Sidebar";
import { vibrar } from "@/lib/haptico";

/**
 * La barra de abajo (decision 0013): tres secciones con su nombre y una lente de cristal
 * que marca la activa. Se toca o se arrastra: con el dedo encima la lente lo sigue y al
 * soltar abre la seccion donde queda. Al bajar por la pagina encoge y al subir vuelve.
 *
 * El arrastre y el encoger escriben en el DOM: con estado de React serian sesenta
 * pintados por segundo para mover una pieza.
 */
const SECCIONES: { id: Seccion; nombre: string; icono: ReactNode }[] = [
  { id: "overview", nombre: "Home", icono: <path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z" /> },
  { id: "performance", nombre: "Performance", icono: <path d="M4 16l5-5 4 3 7-8M15 6h5v5" /> },
  { id: "planning", nombre: "Planning", icono: <path d="M5 21V4M5 5h12l-2.5 4L17 13H5" /> },
];

export default function BarraMovil({ seccion, onSeccion }: { seccion: Seccion; onSeccion: (s: Seccion) => void }) {
  const barra = useRef<HTMLElement>(null);
  const lente = useRef<HTMLSpanElement>(null);
  const gesto = useRef<{ x: number; mueve: boolean; en: number } | null>(null);
  const i = Math.max(0, SECCIONES.findIndex((s) => s.id === seccion));

  useEffect(() => {
    let antes = window.scrollY;
    const alMover = () => {
      const y = window.scrollY;
      const dy = y - antes;
      if (Math.abs(dy) < 6 && y > 40) return;
      antes = y;
      barra.current?.toggleAttribute("data-encogida", y > 60 && dy > 0);
    };
    window.addEventListener("scroll", alMover, { passive: true });
    return () => window.removeEventListener("scroll", alMover);
  }, []);

  const ancho = () => (barra.current!.clientWidth - 10) / SECCIONES.length;
  const mover = (e: React.PointerEvent) => {
    const g = gesto.current;
    if (!g || !barra.current || !lente.current) return;
    if (!g.mueve && Math.abs(e.clientX - g.x) < 8) return;
    if (!g.mueve) {
      g.mueve = true;
      barra.current.setPointerCapture(e.pointerId);
    }
    const w = ancho();
    const x = Math.max(0, Math.min((SECCIONES.length - 1) * w, e.clientX - barra.current.getBoundingClientRect().left - 5 - w / 2));
    lente.current.style.transition = "none";
    lente.current.style.transform = `translateX(${x}px) scale(1.12, 1.1)`;
    const en = Math.round(x / w);
    if (en !== g.en) {
      g.en = en;
      vibrar();
    }
  };
  const soltar = (e: React.PointerEvent) => {
    const g = gesto.current;
    gesto.current = null;
    if (!g?.mueve || !lente.current) return;
    lente.current.style.transition = "";
    lente.current.style.transform = "";
    if (e.type === "pointerup") onSeccion(SECCIONES[g.en].id);
  };

  return (
    <nav
      ref={barra}
      aria-label="Sections"
      className="m-barra m-vidrio md:hidden"
      style={{ "--i": i } as CSSProperties}
      onPointerDown={(e) => (gesto.current = { x: e.clientX, mueve: false, en: i })}
      onPointerMove={mover}
      onPointerUp={soltar}
      onPointerCancel={soltar}
    >
      <span ref={lente} className="m-barra-lente" aria-hidden />
      {SECCIONES.map((s) => (
        <button
          key={s.id}
          type="button"
          onClick={() => {
            // Tocar la que ya esta abierta sube arriba, como en cualquier app de iOS.
            if (s.id !== seccion) onSeccion(s.id);
            else {
              const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
              window.scrollTo({ top: 0, behavior: quieto ? "auto" : "smooth" });
            }
          }}
          aria-current={s.id === seccion ? "page" : undefined}
          className="m-barra-boton"
        >
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            {s.icono}
          </svg>
          {s.nombre}
        </button>
      ))}
    </nav>
  );
}
