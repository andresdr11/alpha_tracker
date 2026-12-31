"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { debeCerrarHoja } from "@/lib/hoja";

/** Lo que dura la salida (--dur-pill en movil.css); despues se desmonta. */
const SALIDA_MS = 240;

const ENFOCABLES =
  'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * Hoja que sube desde abajo (vista movil).
 *
 * Dialogo modal: atrapa el foco, Escape y el velo la cierran, se arrastra hacia
 * abajo desde la cabecera, su scroll no arrastra la pagina y respeta la zona del
 * indicador de inicio. El arrastre escribe en el DOM: un estado de React serian
 * sesenta renders por segundo para mover una caja.
 */
export default function HojaInferior({
  abierta,
  onCerrar,
  titulo,
  alta = false,
  children,
}: {
  abierta: boolean;
  onCerrar: () => void;
  titulo: string;
  /** Ocupa casi toda la pantalla desde el principio (Activity: una lista larga que se filtra). */
  alta?: boolean;
  children: ReactNode;
}) {
  const [montada, setMontada] = useState(abierta);
  // Abrir se ve en el mismo render; cerrar espera a que acabe la salida.
  if (abierta && !montada) setMontada(true);

  useEffect(() => {
    if (abierta || !montada) return;
    const t = setTimeout(() => setMontada(false), SALIDA_MS);
    return () => clearTimeout(t);
  }, [abierta, montada]);

  if (!montada || typeof document === "undefined") return null;
  return createPortal(
    <Caja abierta={abierta} onCerrar={onCerrar} titulo={titulo} alta={alta}>
      {children}
    </Caja>,
    document.body,
  );
}

function Caja({
  abierta,
  onCerrar,
  titulo,
  alta,
  children,
}: {
  abierta: boolean;
  onCerrar: () => void;
  titulo: string;
  alta: boolean;
  children: ReactNode;
}) {
  const caja = useRef<HTMLDivElement>(null);
  const arrastre = useRef<{ y: number; t: number } | null>(null);
  const id = useId();
  const cerrar = useRef(onCerrar);
  useEffect(() => {
    cerrar.current = onCerrar;
  }, [onCerrar]);

  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    const html = document.documentElement;
    const desbordaba = html.style.overflow;
    html.style.overflow = "hidden";
    caja.current?.focus({ preventScroll: true });

    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        cerrar.current();
        return;
      }
      if (e.key !== "Tab" || !caja.current) return;
      const dentro = [...caja.current.querySelectorAll<HTMLElement>(ENFOCABLES)];
      if (!dentro.length) return;
      const primero = dentro[0];
      const ultimo = dentro[dentro.length - 1];
      const actual = document.activeElement;
      if (e.shiftKey && (actual === primero || actual === caja.current)) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && actual === ultimo) {
        e.preventDefault();
        primero.focus();
      }
    };
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("keydown", tecla);
      html.style.overflow = desbordaba;
      antes?.focus?.({ preventScroll: true });
    };
  }, []);

  function bajar(e: React.PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest("button")) return;
    arrastre.current = { y: e.clientY, t: e.timeStamp };
    e.currentTarget.setPointerCapture(e.pointerId);
    if (caja.current) caja.current.style.transition = "none";
  }

  function mover(e: React.PointerEvent<HTMLDivElement>) {
    if (!arrastre.current || !caja.current) return;
    caja.current.style.transform = `translateY(${Math.max(0, e.clientY - arrastre.current.y)}px)`;
  }

  function soltar(e: React.PointerEvent<HTMLDivElement>) {
    const a = arrastre.current;
    const c = caja.current;
    arrastre.current = null;
    if (!a || !c) return;
    c.style.transition = "";
    if (e.type !== "pointercancel" && debeCerrarHoja(e.clientY - a.y, e.timeStamp - a.t, c.offsetHeight)) {
      onCerrar();
      return;
    }
    c.style.transform = "";
  }

  return (
    <div className="m-hoja md:hidden" data-cerrando={abierta ? undefined : "true"}>
      <div className="m-hoja-velo" onClick={onCerrar} />
      <div
        ref={caja}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        className="m-hoja-caja"
        data-alta={alta || undefined}
      >
        <div
          className="m-hoja-cabeza"
          onPointerDown={bajar}
          onPointerMove={mover}
          onPointerUp={soltar}
          onPointerCancel={soltar}
        >
          <span className="m-hoja-asa" aria-hidden />
          <div className="flex items-center justify-between gap-3">
            <h2 id={id} className="font-display text-[20px] font-700 text-text">
              {titulo}
            </h2>
            <button type="button" onClick={onCerrar} aria-label="Close" className="m-boton-redondo">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                <path d="M4 4l8 8M12 4l-8 8" />
              </svg>
            </button>
          </div>
        </div>
        <div className="m-hoja-cuerpo">{children}</div>
      </div>
    </div>
  );
}
