"use client";

import { useEffect, type ReactNode } from "react";
import BarraMovil from "@/components/movil/BarraMovil";
import { CLAVE_SIDEBAR } from "@/lib/sidebar-script";
import { SECCIONES } from "@/lib/rutas";

/**
 * Navegacion principal a la izquierda, como getquin: con la ventana de un portatil
 * las pestañas de arriba y la franja de KPIs se comian la primera pantalla y el
 * grafico salia cortado. A la izquierda la navegacion no gasta altura.
 *
 * - Desplegada (iconos + nombres) o plegada (solo iconos). Se recuerda en ESTE
 *   navegador (localStorage, es una preferencia de vista, no un dato).
 * - En movil pasa a una barra fija abajo (`BarraMovil`): a la izquierda no cabe.
 */

export type Seccion = (typeof SECCIONES)[number];

const NOMBRES: Record<Seccion, string> = {
  overview: "Overview",
  performance: "Performance",
  income: "Income",
  planning: "Planning",
};
const ORDEN: readonly Seccion[] = SECCIONES;

/* Iconos de Lucide (ISC), copiados como SVG. */
function Icono({ children, size = 20 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}
const ICONOS: Record<Seccion, ReactNode> = {
  overview: (
    <Icono>
      <rect x="3" y="3" width="7" height="9" rx="1" />
      <rect x="14" y="3" width="7" height="5" rx="1" />
      <rect x="14" y="12" width="7" height="9" rx="1" />
      <rect x="3" y="16" width="7" height="5" rx="1" />
    </Icono>
  ),
  performance: (
    <Icono>
      <polyline points="22 7 13.5 15.5 8.5 10.5 2 17" />
      <polyline points="16 7 22 7 22 13" />
    </Icono>
  ),
  income: (
    <Icono>
      <rect x="2" y="6" width="20" height="12" rx="2" />
      <circle cx="12" cy="12" r="2" />
      <path d="M6 12h.01M18 12h.01" />
    </Icono>
  ),
  planning: (
    <Icono>
      <circle cx="12" cy="12" r="10" />
      <circle cx="12" cy="12" r="6" />
      <circle cx="12" cy="12" r="2" />
    </Icono>
  ),
};

// ---- plegado / desplegado
//
// El ANCHO del menu lo decide CSS (globals.css, `--sb-w`), no JavaScript. Antes lo
// decidia un estado de React que el servidor no podia conocer (ni la preferencia ni
// el ancho de la ventana), asi que SIEMPRE pintaba el menu desplegado (220px) y el
// navegador lo plegaba al hidratar: en cada recarga, todo el contenido salia
// apretado a la derecha y saltaba 148px hacia la izquierda. Ahora:
//
//  - va PLEGADO por defecto, tambien por debajo de 1280px: ya en el primer pintado;
//  - solo se despliega si el usuario lo despliega: llega en
//    `<html data-sidebar="desplegada">`, puesto por un script del `<head>` antes de
//    pintar (`SCRIPT_SIDEBAR`), y solo cuenta a partir de 1280px;
//  - la transicion de ancho solo se activa tras el primer pintado (`sb-listo`).

const ANCHO_DESPLEGABLE = "(min-width: 1280px)";

function fijarDesplegada(v: boolean) {
  document.documentElement.dataset.sidebar = v ? "desplegada" : "plegada";
  try {
    window.localStorage.setItem(CLAVE_SIDEBAR, v ? "1" : "0");
  } catch {
    /* sin almacenamiento: dura lo que dure la pagina */
  }
}

export default function Sidebar({
  seccion,
  onSeccion,
}: {
  seccion: Seccion;
  onSeccion: (s: Seccion) => void;
}) {
  // Activa la animacion de ancho DESPUES del primer pintado, para que abrir la pagina
  // no anime nada.
  useEffect(() => {
    const id = requestAnimationFrame(() =>
      requestAnimationFrame(() => document.documentElement.classList.add("sb-listo")),
    );
    return () => cancelAnimationFrame(id);
  }, []);

  return (
    <>
      {/* Escritorio: columna fija a la izquierda. */}
      <aside className="sb-aside sticky top-[var(--tira-h,0px)] hidden h-[calc(100dvh-var(--tira-h,0px))] shrink-0 flex-col border-r border-border px-3 pb-4 pt-6 md:flex">
        {/* Como getquin: desplegado, el boton de plegar va a la derecha del
            nombre; plegado, el propio logo despliega. */}
        <div className="mb-8 flex h-8 items-center gap-2.5 overflow-hidden px-1.5">
          <button
            type="button"
            onClick={() => {
              // Despliega si esta plegado y la ventana lo permite: por debajo de 1280px
              // el menu va siempre plegado y no hay nada que desplegar.
              if (
                document.documentElement.dataset.sidebar !== "desplegada" &&
                window.matchMedia(ANCHO_DESPLEGABLE).matches
              )
                fijarDesplegada(true);
            }}
            aria-label="Alpha Tracker"
            className="sb-logo grid h-8 w-8 shrink-0 place-items-center rounded-lg font-display text-[15px] font-700"
            style={{ background: "var(--alpha-dim)", color: "var(--alpha)" }}
          >
            α
          </button>
          <span className="sb-etq whitespace-nowrap font-display text-[17px] font-600 tracking-tight text-text">
            Alpha Tracker
          </span>
          <button
            type="button"
            onClick={() => fijarDesplegada(false)}
            title="Collapse menu"
            aria-label="Collapse menu"
            className="sb-etq ml-auto grid h-8 w-8 shrink-0 place-items-center rounded-lg text-text-dim transition-colors hover:text-text"
          >
            <Icono size={18}>
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <path d="M9 3v18" />
              <path d="m16 15-3-3 3-3" />
            </Icono>
          </button>
        </div>

        <nav className="flex flex-col gap-1">
          {ORDEN.map((s) => {
            const activa = s === seccion;
            return (
              <button
                key={s}
                onClick={() => onSeccion(s)}
                title={NOMBRES[s]}
                aria-current={activa ? "page" : undefined}
                className="flex h-11 items-center gap-3 overflow-hidden rounded-[var(--radius-sm)] px-3 text-[14px] font-600 transition-colors hover:text-text"
                style={{
                  background: activa ? "rgba(255,255,255,0.06)" : undefined,
                  color: activa ? "var(--text)" : "var(--text-dim)",
                }}
              >
                <span className="shrink-0" style={{ color: activa ? "var(--alpha)" : undefined }}>
                  {ICONOS[s]}
                </span>
                <span className="sb-etq whitespace-nowrap">{NOMBRES[s]}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      <BarraMovil seccion={seccion} onSeccion={onSeccion} />
    </>
  );
}

export { NOMBRES as NOMBRES_SECCION, ICONOS as ICONOS_SECCION, ORDEN as ORDEN_SECCION };
