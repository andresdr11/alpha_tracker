"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { Position } from "@/lib/data";
import { esIsin, nombreCorto } from "@/lib/calc";
import { hrefPosicion } from "@/lib/rutas";
import { LIENZO, VISTAS, agrupar, colocarBurbujas, repartoCartera, type Vista } from "@/lib/burbujas";
import { logoDe } from "@/components/Avatar";
import { MotorBurbujas, letra, type Datos } from "@/components/movil/motor-burbujas";

/**
 * Distribution en la vista movil: una burbuja por posicion (y el efectivo), con el
 * logo entero dentro y una cinta de cristal abajo con el peso. El area es el peso.
 *
 * Cinco vistas de lo mismo: por posicion, tipo, sector, divisa y pais. Al cambiar, las
 * burbujas se funden en una gota y se separan en los grupos nuevos; tocar un grupo lo
 * abre en grande, y dentro un toque en una burbuja lleva a su ficha. El movimiento es
 * de `motor-burbujas.ts` y los sitios, de `lib/burbujas.ts`.
 *
 * En Position se pueden mover: manteniendo el dedo un momento sobre una burbuja se coge
 * (como los iconos del iPhone), empuja a las demas y al soltarla todas vuelven solas a
 * su sitio. Sin mantener, el dedo desplaza la pagina y un toque abre la ficha.
 *
 * El servidor ya pinta cada burbuja donde va: las medidas son unidades del contenedor
 * (`cqw`), asi que no hace falta medir nada antes de pintar.
 */

/** La rampa de composicion: violetas, azules, turquesas y oro, nunca verde ni rojo. */
const RAMPA = ["#8b7cf6", "#60a5fa", "#2dd4bf", "#e5b769", "#818cf8", "#38bdf8", "#c4b5fd", "#22d3ee", "#f5b84a"];
const GRIS_CAJA = "#94a3b8";
/** El dibujo de la burbuja de Cash: billetes a pleno, como el logo de las demas. */
const LOGO_EFECTIVO = "/logos/efectivo.jpg";

/** Lo que tarda en cogerse una burbuja con el dedo. */
const MANTENER_MS = 260;
/** Lo que puede moverse el dedo antes de que cuente como desplazar la pagina. */
const TOLERANCIA_PX = 8;

const PIE: Record<Vista, string> = {
  position: "Press and hold a bubble to move it",
  type: "Tap a group to open it",
  sector: "Tap a group to open it",
  currency: "The currency you buy in. Funds in euros still hold assets in dollars.",
  country: "Companies by home country, funds by where they invest",
};

export default function BurbujasMovil({
  positions,
  logos,
  cashEur,
  accountId,
}: {
  positions: Position[];
  logos: Record<string, string | null>;
  cashEur: number | null;
  accountId: string;
}) {
  const porciones = useMemo(() => repartoCartera(positions, cashEur), [positions, cashEur]);
  const claves = porciones.map((p) => p.clave).join("|");
  const datos = useMemo<Datos>(
    () => ({
      pesos: porciones.map((p) => p.peso),
      grupos: {
        type: agrupar(porciones, positions, "type"),
        sector: agrupar(porciones, positions, "sector"),
        currency: agrupar(porciones, positions, "currency"),
        country: agrupar(porciones, positions, "country"),
      },
      colores: porciones.map((p, i) => (p.clave === "Cash" ? GRIS_CAJA : RAMPA[i % RAMPA.length])),
    }),
    [porciones, positions],
  );
  // Los precios en vivo mueven los pesos cada segundo: el motor solo se entera si algo
  // cambia a la decima (o de grupo).
  const firma = JSON.stringify([datos.pesos.map((p) => p.toFixed(1)), datos.grupos]).replace(/(\d+\.\d)\d+/g, "$1");
  // El sitio de salida, el que pinta el servidor. Luego manda el motor, asi que no se
  // rehace con cada precio: React no debe pisarle el estilo a mitad de un movimiento.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const salida = useMemo(() => colocarBurbujas(datos.pesos), [claves]);

  const [vista, setVista] = useState<Vista>("position");
  const [abierto, setAbierto] = useState<string | null>(null);
  const lienzo = useRef<HTMLDivElement>(null);
  const cristal = useRef<HTMLCanvasElement>(null);
  const etiquetas = useRef<HTMLDivElement>(null);
  const els = useRef<(HTMLElement | null)[]>([]);
  const motor = useRef<MotorBurbujas | null>(null);
  const ahora = useRef({ datos, vista });
  useEffect(() => {
    ahora.current = { datos, vista };
  });

  useEffect(() => {
    motor.current?.actualizar(ahora.current.datos);
  }, [firma]);
  useEffect(() => {
    motor.current?.ver(vista);
  }, [vista]);

  // El motor y los gestos: una vez por conjunto de burbujas.
  useEffect(() => {
    if (!lienzo.current || !cristal.current || !etiquetas.current) return;
    const W = LIENZO.W;
    const m = new MotorBurbujas(
      { lienzo: lienzo.current, cristal: cristal.current, etiquetas: etiquetas.current, alAbrir: setAbierto },
      els.current,
      ahora.current.datos,
    );
    motor.current = m;
    m.ver(ahora.current.vista);

    const quitar: (() => void)[] = [];
    els.current.forEach((el, i) => {
      if (!el) return;
      let toque: { x: number; y: number; id: number; timer: number | null } | null = null;
      let agarre: { dx: number; dy: number } | null = null;
      let suprimirClic = false;

      const aLienzo = (cx: number, cy: number) => {
        const caja = lienzo.current!.getBoundingClientRect();
        const k = W / caja.width;
        return { x: (cx - caja.left) * k, y: (cy - caja.top) * k };
      };
      // Donde se pulso con el raton: si se suelta sin moverse, es un clic.
      let inicioRaton: { x: number; y: number } | null = null;
      const coger = (cx: number, cy: number, id: number) => {
        const p = aLienzo(cx, cy);
        const e = m.coger(i);
        if (!e) return;
        agarre = { dx: p.x - e.x, dy: p.y - e.y };
        // Con el dedo, cogerla ya cuenta como gesto: al soltar no abre la ficha.
        suprimirClic = !inicioRaton;
        el.classList.add("m-burbuja-cogida");
        try {
          el.setPointerCapture(id);
        } catch {
          /* el puntero ya no existe */
        }
      };
      const soltar = () => {
        if (toque?.timer) clearTimeout(toque.timer);
        toque = null;
        if (!agarre) return;
        agarre = null;
        m.soltar(i);
        el.classList.remove("m-burbuja-cogida");
      };

      const abajo = (e: PointerEvent) => {
        suprimirClic = false;
        inicioRaton = null;
        if (e.pointerType === "mouse") {
          if (e.button !== 0) return;
          e.preventDefault();
          inicioRaton = { x: e.clientX, y: e.clientY };
          coger(e.clientX, e.clientY, e.pointerId);
          return;
        }
        const id = e.pointerId;
        const x = e.clientX;
        const y = e.clientY;
        toque = { x, y, id, timer: window.setTimeout(() => toque && coger(toque.x, toque.y, id), MANTENER_MS) };
      };
      const mueve = (e: PointerEvent) => {
        if (agarre) {
          const p = aLienzo(e.clientX, e.clientY);
          m.mover(i, p.x - agarre.dx, p.y - agarre.dy);
          if (inicioRaton && Math.hypot(e.clientX - inicioRaton.x, e.clientY - inicioRaton.y) > 4) suprimirClic = true;
          return;
        }
        if (toque && Math.hypot(e.clientX - toque.x, e.clientY - toque.y) > TOLERANCIA_PX) {
          // Se mueve antes de tiempo: es desplazar la pagina, no coger.
          if (toque.timer) clearTimeout(toque.timer);
          toque = null;
        } else if (toque) {
          toque.x = e.clientX;
          toque.y = e.clientY;
        }
      };
      // Con la burbuja cogida, el dedo no desplaza la pagina. Tiene que ser un
      // listener de touchmove no pasivo: es lo unico que iOS respeta.
      const tocaMueve = (e: TouchEvent) => {
        if (agarre) e.preventDefault();
      };
      // Tras llevarla, el clic de soltar no abre la ficha; con el raton, un clic
      // sin mover si la abre.
      const clic = (e: MouseEvent) => {
        if (suprimirClic) {
          e.preventDefault();
          e.stopPropagation();
        }
        suprimirClic = false;
      };
      const menu = (e: Event) => e.preventDefault();

      el.addEventListener("pointerdown", abajo);
      el.addEventListener("pointermove", mueve);
      el.addEventListener("pointerup", soltar);
      el.addEventListener("pointercancel", soltar);
      el.addEventListener("touchmove", tocaMueve, { passive: false });
      el.addEventListener("click", clic, true);
      el.addEventListener("contextmenu", menu);
      quitar.push(() => {
        if (toque?.timer) clearTimeout(toque.timer);
        el.removeEventListener("pointerdown", abajo);
        el.removeEventListener("pointermove", mueve);
        el.removeEventListener("pointerup", soltar);
        el.removeEventListener("pointercancel", soltar);
        el.removeEventListener("touchmove", tocaMueve);
        el.removeEventListener("click", clic, true);
        el.removeEventListener("contextmenu", menu);
      });
    });
    return () => {
      motor.current = null;
      quitar.forEach((f) => f());
      m.destruir();
    };
  }, [claves]);

  if (porciones.length === 0) return null;

  return (
    <section aria-label="Distribution" className="m-burbujas">
      <div className="flex items-baseline justify-between pr-2">
        <h2 className="m-seccion">Distribution</h2>
        <span className="text-[13px] text-text-muted">% of portfolio</span>
      </div>
      <Vistas value={vista} onChange={setVista} />
      <div
        ref={lienzo}
        className="m-burbujas-lienzo"
        data-vista={vista}
        style={{ aspectRatio: `${LIENZO.W} / ${LIENZO.H}` }}
      >
        <canvas ref={cristal} className="m-burbujas-cristal" aria-hidden />
        <div ref={etiquetas} className="m-burbujas-etiquetas" />
        {porciones.map((p, i) => {
          const s = salida[i];
          if (!s) return null;
          const pos = positions.find((x) => x.ticker === p.clave);
          const caja = p.clave === "Cash";
          const logo = caja ? LOGO_EFECTIVO : logoDe(logos[p.clave] ?? null, pos?.description);
          const etiqueta = caja ? "Cash" : esIsin(p.clave) ? nombreCorto(pos?.description) || p.clave : p.clave;
          const nombre = caja ? "Cash" : nombreCorto(pos?.description) || p.clave;
          // Las pequeñas (`-mini`) solo dicen el peso: el ticker no cabe.
          const clase = `m-burbuja m-burbuja-lab${s.r < 113 ? " m-burbuja-mini" : ""}`;
          const estilo = {
            width: `${(s.r / 5).toFixed(3)}cqw`,
            transform: `translate(${((s.x - s.r) / 10).toFixed(3)}cqw, ${((s.y - s.r) / 10).toFixed(3)}cqw)`,
            "--c": datos.colores[i],
            "--fs": letra(s.r),
          } as React.CSSProperties;
          const interior = (
            <>
              {logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logo} alt="" draggable={false} className="m-burbuja-logo" />
              ) : (
                <span className="m-burbuja-vacia">
                  <span>{etiqueta}</span>
                </span>
              )}
              <span className="m-burbuja-cinta">
                {logo && <small>{etiqueta}</small>}
                {p.peso.toFixed(1)}%
              </span>
            </>
          );
          const etiquetaAccesible = `${nombre}, ${p.peso.toFixed(1)}% of portfolio`;
          return caja ? (
            <div
              key={p.clave}
              ref={(el) => {
                els.current[i] = el;
              }}
              role="img"
              aria-label={etiquetaAccesible}
              className={clase}
              style={estilo}
            >
              {interior}
            </div>
          ) : (
            <Link
              key={p.clave}
              ref={(el) => {
                els.current[i] = el;
              }}
              href={hrefPosicion(p.clave, accountId)}
              aria-label={etiquetaAccesible}
              draggable={false}
              className={clase}
              style={estilo}
            >
              {interior}
            </Link>
          );
        })}
      </div>
      <p className="m-burbujas-pie" aria-live="polite">
        {abierto === null
          ? PIE[vista]
          : abierto === "Cash"
            ? "Tap it again to go back"
            : "Tap a bubble to see the position, or the circle to go back"}
      </p>
    </section>
  );
}

/** El interruptor de las cinco vistas, con la pildora que se desliza. */
function Vistas({ value, onChange }: { value: Vista; onChange: (v: Vista) => void }) {
  const caja = useRef<HTMLDivElement>(null);
  const marca = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const c = caja.current;
    const m = marca.current;
    if (!c || !m) return;
    const mide = () => {
      const a = c.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (!a?.offsetWidth) return;
      m.style.width = `${a.offsetWidth}px`;
      m.style.transform = `translateX(${a.offsetLeft}px)`;
      c.dataset.listo ??= "ya";
    };
    mide();
    const ro = new ResizeObserver(mide);
    ro.observe(c);
    // Sin transicion la primera vez: la pildora ya esta en su sitio.
    const t = requestAnimationFrame(() => {
      if (c.dataset.listo) c.dataset.listo = "si";
    });
    return () => {
      ro.disconnect();
      cancelAnimationFrame(t);
    };
  }, [value]);

  return (
    <div ref={caja} className="m-seg m-vistas" role="group" aria-label="Group by">
      <span ref={marca} className="m-vistas-marca" aria-hidden />
      {VISTAS.map((v) => (
        <button key={v.id} type="button" aria-pressed={v.id === value} onClick={() => onChange(v.id)}>
          {v.nombre}
        </button>
      ))}
    </div>
  );
}
