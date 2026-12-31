"use client";

import { type ReactNode, useEffect, useRef } from "react";

/** Marca con `data-pegada` una cabecera cuando la pagina ya ha pasado `desde` px por debajo. */
export function usePegada(desde: number) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const alMover = () => ref.current?.toggleAttribute("data-pegada", window.scrollY > desde);
    alMover();
    window.addEventListener("scroll", alMover, { passive: true });
    return () => window.removeEventListener("scroll", alMover);
  }, [desde]);
  return ref;
}

/**
 * La cabecera de la vista movil (decision 0013): la cuenta a la izquierda, las carteras a la
 * derecha y en medio el titulo. Se queda arriba al desplazar la pagina, y entonces el
 * titulo deja su sitio a la cifra que ya no se ve.
 */
export default function CabeceraMovil({
  izquierda,
  titulo,
  cifra,
  derecha,
}: {
  izquierda: ReactNode;
  titulo: ReactNode;
  /** Lo que se lee cuando la cifra grande ha quedado fuera. */
  cifra: string;
  derecha: ReactNode;
}) {
  const ref = usePegada(110);
  return (
    <div ref={ref} className="m-cabecera md:hidden">
      {izquierda}
      <div className="m-cabecera-centro">
        <div className="m-cabecera-titulo">{titulo}</div>
        <div className="m-cabecera-cifra m-vidrio" aria-hidden>
          {cifra}
        </div>
      </div>
      {derecha}
    </div>
  );
}
