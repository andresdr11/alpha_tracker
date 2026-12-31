"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { cambioPct, itemAbierto, TIRA, type DefTira, type ItemTira, type TiraPayload } from "@/lib/tira";
import { nivel, signedPct } from "@/lib/calc";

/**
 * La tira de indices pegada al techo, negra, que corre de derecha a izquierda
 * mientras la bolsa esta abierta (ver `lib/tira.ts`).
 *
 * Ocupa `--tira-h` (globals.css, `.pagina-tira`): la pagina la reserva con un
 * `padding-top` y la tira, `fixed`, lo rellena. Esa variable es una propiedad
 * registrada, asi que al abrir o cerrar la bolsa la pagina baja o sube con una
 * transicion y no a golpe. Cerrada no se dibuja nada: la ausencia es el mensaje.
 *
 * La marquesina son CUATRO copias de la lista y se desplaza la mitad (dos copias):
 * el bucle no tiene salto y, aun con seis indices, llena una pantalla de 2.500 px.
 * Las copias van `aria-hidden`: un lector de pantalla lee la lista una vez.
 */

/** Clases y atributo que reservan el sitio de la tira en la raiz de la pagina. */
export function reservaTira(abierta: boolean, extra = "") {
  return {
    className: `pagina-tira${extra ? ` ${extra}` : ""}`,
    "data-tira": abierta ? "abierta" : "cerrada",
  };
}

/**
 * En movil la tira se aparta al bajar por la pagina y vuelve al subir o al llegar
 * arriba, como las barras de Safari: deja sitio a lo que se lee sin perder el dato.
 * Escritorio no la esconde nunca.
 */
function useOcultaAlBajar(): boolean {
  const [oculta, setOculta] = useState(false);
  useEffect(() => {
    const movil = window.matchMedia("(max-width: 767.98px)");
    let antes = window.scrollY;
    const alMover = () => {
      const y = window.scrollY;
      const dy = y - antes;
      if (Math.abs(dy) < 6) return;
      antes = y;
      setOculta(movil.matches && y > 32 && dy > 0);
    };
    window.addEventListener("scroll", alMover, { passive: true });
    return () => window.removeEventListener("scroll", alMover);
  }, []);
  return oculta;
}

/** Cuantas veces se repite la lista; se desplaza la mitad. */
const COPIAS = 4;

/** Una cifra que acusa el golpe cuando cambia: el mismo latido que `Ticking`, sin parsear texto. */
function Nivel({ valor, dec }: { valor: number; dec: number }) {
  const prev = useRef(valor);
  const [dir, setDir] = useState<"up" | "down" | null>(null);
  useEffect(() => {
    if (prev.current === valor) return;
    const sube = valor > prev.current;
    prev.current = valor;
    setDir(sube ? "up" : "down");
    const t = window.setTimeout(() => setDir(null), 700);
    return () => window.clearTimeout(t);
  }, [valor]);
  return <span className={`tick${dir ? ` tick--${dir}` : ""}`}>{nivel(valor, dec)}</span>;
}

function Fila({ def, it, abierto }: { def: DefTira; it: ItemTira; abierto: boolean }) {
  const pct = cambioPct(it);
  // Un cambio de cero no es ni subida ni bajada: ni color ni flecha.
  const dir = Math.abs(pct) < 0.005 ? 0 : pct > 0 ? 1 : -1;
  const color = dir > 0 ? "var(--pos)" : dir < 0 ? "var(--neg)" : "var(--text-muted)";
  return (
    <span className={`tira-item${abierto ? "" : " tira-item--cerrado"}`}>
      <span className="tira-nombre">{def.nombre}</span>
      <span className="tira-nivel">
        <Nivel valor={it.price} dec={def.dec} />
      </span>
      <span className="tira-cambio" style={{ color }}>
        {dir !== 0 && <span aria-hidden>{dir > 0 ? "▲" : "▼"}</span>}
        {signedPct(pct)}
      </span>
    </span>
  );
}

export default function TiraMercado({
  tira,
  abierta,
  ahora,
}: {
  tira: TiraPayload | null;
  abierta: boolean;
  ahora: number;
}) {
  const oculta = useOcultaAlBajar();
  if (!tira) return null;
  const filas = TIRA.filter((d) => tira.items[d.sim]);
  if (filas.length === 0) return null;

  return (
    <div
      className="tira"
      data-oculta={oculta || undefined}
      role="region"
      aria-label="Live market indices"
      // Cerrada, la tira mide 0 y no debe ser alcanzable ni leible.
      aria-hidden={!abierta}
      inert={!abierta}
    >
      <span className="tira-live">
        <span className="dot-live h-1.5 w-1.5 rounded-full" style={{ background: "var(--pos)" }} />
        Live
      </span>
      <div className="tira-ventana">
        <div className="tira-pista" style={{ "--n": filas.length } as CSSProperties}>
          {Array.from({ length: COPIAS }, (_, c) => (
            <div key={c} className="tira-grupo" aria-hidden={c > 0 ? true : undefined}>
              {filas.map((d) => (
                <Fila key={d.sim} def={d} it={tira.items[d.sim]} abierto={itemAbierto(d, tira, ahora)} />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
