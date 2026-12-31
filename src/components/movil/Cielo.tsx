"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { crearCristal, type Pieza } from "@/components/movil/cristal";
import { escucharPaisaje, luzActual } from "@/lib/paisaje";

/**
 * El cielo de la vista movil: el planeta detras de toda la app y el cristal de sus botones
 * y tarjetas (decision 0013). Vive en el layout, asi que al abrir una ficha o cambiar de
 * cartera no se desmonta: la luz viaja de una pagina a la otra.
 *
 * El horizonte esta donde diga la pagina: un elemento con `data-horizonte="n"` lo pone `n`
 * milesimas del ancho de la pantalla por debajo de su borde de arriba (las unidades de
 * `lib/horizonte.ts`), y sube con ella al desplazarla. Sin ninguno
 * (Home) queda a media pantalla y se mueve mas despacio que el contenido.
 *
 * En escritorio no se monta nada.
 */

const MOVIL = "(max-width: 767.98px)";
/** Lo que es de cristal. Los `md:hidden` y lo que no se ve miden 0 y no cuentan. */
const BOTONES = ".m-acciones button > span, .m-rangos [role='tablist'] > span[aria-hidden], .m-metas > span[aria-hidden]";
const TARJETAS = ".m-tarjeta, .m-filas, .card";

function suscribir(f: () => void) {
  const m = window.matchMedia(MOVIL);
  m.addEventListener("change", f);
  return () => m.removeEventListener("change", f);
}
const esMovil = () => window.matchMedia(MOVIL).matches;

export default function Cielo() {
  const movil = useSyncExternalStore(suscribir, esMovil, () => false);
  return movil ? <Lienzo /> : null;
}

const visible = (e: Element) => (e as HTMLElement).offsetParent !== null;

function Lienzo() {
  const ref = useRef<HTMLCanvasElement>(null);
  const cristal = useRef<ReturnType<typeof crearCristal>>(null);
  const ruta = usePathname();

  useEffect(() => {
    const lienzo = ref.current;
    if (!lienzo) return;
    const html = document.documentElement;
    const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // El radio de cada pieza no cambia: se lee una vez.
    const radios = new WeakMap<Element, number>();
    const radio = (e: Element) => {
      let r = radios.get(e);
      if (r === undefined) radios.set(e, (r = parseFloat(getComputedStyle(e).borderTopLeftRadius) || 24));
      return r;
    };
    // Buscar las piezas cuesta mas que medirlas: cada cuarto de segundo basta.
    let lista: { e: Element; boton: boolean }[] = [];
    let ancla: HTMLElement | null = null;
    let buscado = -1e9;
    const buscar = () => {
      const t = performance.now();
      if (t - buscado < 250) return;
      buscado = t;
      lista = [
        ...[...document.querySelectorAll(BOTONES)].map((e) => ({ e, boton: true })),
        ...[...document.querySelectorAll(TARJETAS)].map((e) => ({ e, boton: false })),
      ];
      ancla = [...document.querySelectorAll<HTMLElement>("[data-horizonte]")].find(visible) ?? null;
    };

    const c = crearCristal(
      lienzo,
      {
        luz: luzActual,
        scroll: () => window.scrollY,
        horizonte: (alto) => {
          buscar();
          if (ancla?.isConnected && visible(ancla)) return ancla.getBoundingClientRect().top + (Number(ancla.dataset.horizonte) * lienzo.clientWidth) / 1000;
          return alto * 0.625 - window.scrollY * 0.42;
        },
        piezas: (alto) => {
          const out: Pieza[] = [];
          for (const { e, boton } of lista) {
            const b = e.getBoundingClientRect();
            if (!b.width || !b.height || b.bottom < -40 || b.top > alto + 40) continue;
            out.push({ x: b.left, y: b.top, w: b.width, h: b.height, radio: boton ? 999 : radio(e), boton, opacidad: 1 });
          }
          return out;
        },
      },
      quieto,
    );
    cristal.current = c;
    if (!c) {
      html.classList.add("sin-cristal");
      return () => html.classList.remove("sin-cristal");
    }
    html.classList.add("con-cristal");

    const alMover = () => c.despertar(140);
    const alAnimar = () => c.despertar(600);
    window.addEventListener("scroll", alMover, { passive: true });
    document.addEventListener("transitionrun", alAnimar);
    document.addEventListener("pointerdown", alAnimar, { passive: true });
    document.addEventListener("visibilitychange", alAnimar);
    // La pagina cambia de alto: ha entrado o salido algo.
    const ro = new ResizeObserver(alAnimar);
    ro.observe(document.body);
    const dejar = escucharPaisaje(() => {
      buscado = -1e9;
      c.saltar();
    });
    document.fonts?.ready.then(alAnimar).catch(() => {});
    c.despertar(900);
    return () => {
      dejar();
      ro.disconnect();
      window.removeEventListener("scroll", alMover);
      document.removeEventListener("transitionrun", alAnimar);
      document.removeEventListener("pointerdown", alAnimar);
      document.removeEventListener("visibilitychange", alAnimar);
      html.classList.remove("con-cristal");
      c.destruir();
      cristal.current = null;
    };
  }, []);

  useEffect(() => {
    cristal.current?.saltar();
  }, [ruta]);

  return <canvas ref={ref} className="m-cielo" aria-hidden />;
}
