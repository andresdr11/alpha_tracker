"use client";

import { useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { debeRefrescar, distanciaTirada, esTirada } from "@/lib/tirar";

/**
 * Tirar hacia abajo para refrescar (solo movil). iOS no da este gesto a una app
 * instalada, asi que se hace aqui.
 *
 * Solo pide datos y precios (`router.refresh()`). NUNCA lanza el pipeline: eso es
 * de `SyncButton` y su guarda de 6 horas (decision 0003).
 */
export default function TirarParaRefrescar() {
  const router = useRouter();
  const [refrescando, empezar] = useTransition();
  const caja = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let inicio: { x: number; y: number } | null = null;
    let distancia = 0;

    const pintar = (d: number) => {
      const c = caja.current;
      if (!c) return;
      c.style.transform = d ? `translate(-50%, ${d}px) rotate(${d * 4}deg)` : "";
      c.style.opacity = d ? String(Math.min(1, d / 48)) : "";
    };
    const empieza = (e: TouchEvent) => {
      inicio = null;
      distancia = 0;
      if (e.touches.length !== 1 || window.scrollY > 0) return;
      if (!window.matchMedia("(max-width: 767.98px)").matches) return;
      // Ni dentro de una hoja ni sobre el grafico, que tiene su propio gesto.
      if ((e.target as Element).closest('[role="dialog"], .m-hoja, .m-grafico')) return;
      inicio = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    };
    const mueve = (e: TouchEvent) => {
      if (!inicio) return;
      const dx = e.touches[0].clientX - inicio.x;
      const dy = e.touches[0].clientY - inicio.y;
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (!distancia && !esTirada(dx, dy)) {
        inicio = null;
        return;
      }
      distancia = distanciaTirada(dy);
      pintar(distancia);
    };
    const suelta = (e: TouchEvent) => {
      if (inicio && e.type !== "touchcancel" && debeRefrescar(distancia)) {
        empezar(() => router.refresh());
      }
      inicio = null;
      distancia = 0;
      pintar(0);
    };

    window.addEventListener("touchstart", empieza, { passive: true });
    window.addEventListener("touchmove", mueve, { passive: true });
    window.addEventListener("touchend", suelta);
    window.addEventListener("touchcancel", suelta);
    return () => {
      window.removeEventListener("touchstart", empieza);
      window.removeEventListener("touchmove", mueve);
      window.removeEventListener("touchend", suelta);
      window.removeEventListener("touchcancel", suelta);
    };
  }, [router]);

  return (
    <>
      <div ref={caja} aria-hidden className="m-tirar md:hidden" data-refrescando={refrescando || undefined}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 12a9 9 0 1 1-2.8-6.5M21 4v5h-5" />
        </svg>
      </div>
      <span role="status" className="sr-only">
        {refrescando ? "Refreshing" : ""}
      </span>
    </>
  );
}
