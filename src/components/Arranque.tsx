"use client";

import { useState } from "react";
import { useArranquePuesto } from "@/lib/arranque";
import { ALFA, NOMBRE } from "@/lib/marca";

/**
 * La pantalla de arranque de la vista movil: la alfa se dibuja en blanco sobre negro,
 * se rellena, sube el nombre y se funde con la cartera ya cargada.
 *
 * La entrada es CSS puro: empieza con el primer pintado, sin esperar al JavaScript.
 * Cuando se va lo decide `lib/arranque.ts`. Va fuera del Suspense de la pagina para que
 * la llegada de los datos no la corte a medias. El escritorio no la enseña.
 */
export default function Arranque() {
  const puesta = useArranquePuesto();
  // Al volver a Home dentro de la app, Next recupera la pagina con la que se abrio, con
  // el logo incluido: si ya se fue, no se monta ni un instante.
  const [ida, setIda] = useState(!puesta);
  if (ida) return null;
  return (
    <div
      role="status"
      aria-label="Loading Alpha Tracker"
      className={`m-arranque md:hidden${puesta ? "" : " m-arranque-sale"}`}
      onAnimationEnd={(e) => {
        if (e.animationName === "m-arranque-sale") setIda(true);
      }}
    >
      <div className="m-arranque-marca" aria-hidden>
        <svg viewBox={`-2 -2 ${ALFA.ancho + 4} ${ALFA.alto + 4}`} width={84}>
          <path d={ALFA.d} pathLength={1} className="m-arranque-trazo" />
          <path d={ALFA.d} className="m-arranque-relleno" />
        </svg>
        <svg
          viewBox={`0 0 ${NOMBRE.ancho} ${NOMBRE.alto}`}
          width={NOMBRE.ancho}
          className="m-arranque-nombre"
        >
          <path d={NOMBRE.d} />
        </svg>
      </div>
    </div>
  );
}
