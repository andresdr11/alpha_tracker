"use client";

import { usePaleta } from "@/components/PaletaProvider";
import { useMontado } from "@/lib/useMontado";

/**
 * El boton que abre la paleta de comandos. Esta en la cabecera de TODAS las
 * paginas (Overview, la ficha de una posicion), con el mismo aspecto: concorde
 * con el buscador de Positions (misma altura, radio, borde y fondo) para que no
 * parezca otra familia de controles. En movil, solo la lupa.
 *
 * El atajo se enseña segun la plataforma, pero solo con la pagina montada: el
 * servidor no sabe en que sistema esta quien mira, y pintar uno y luego otro
 * seria un salto en cada carga.
 */
export default function BotonPaleta({ className = "" }: { className?: string }) {
  const paleta = usePaleta();
  const montado = useMontado();
  if (!paleta) return null;
  const mac = montado && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);
  return (
    <button
      type="button"
      onClick={paleta.abrir}
      aria-label="Search"
      aria-keyshortcuts="Control+K Meta+K"
      title={`Search (${mac ? "⌘K" : "Ctrl K"})`}
      className={`pal-btn tap-44 ${className}`}
    >
      <svg
        className="pal-btn-lupa"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        aria-hidden
      >
        <circle cx="7" cy="7" r="4.5" />
        <path d="M10.5 10.5L14 14" />
      </svg>
      <span className="pal-btn-texto">Search</span>
      <kbd className="pal-kbd pal-btn-atajo">{mac ? "⌘K" : "Ctrl K"}</kbd>
    </button>
  );
}
