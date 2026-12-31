import type { AvisoDelDia } from "@/lib/impuestos";
import { eur } from "@/lib/calc";

/** La unica tarjeta de "lo que toca hoy" en Home (`avisoDelDia`), o ninguna. */
export default function TarjetaDelDia({ aviso, nombre, onAbrir }: { aviso: AvisoDelDia; nombre: string; onAbrir: () => void }) {
  const { dias } = aviso;
  return (
    <button type="button" onClick={onAbrir} className="m-tarjeta m-enlace">
      <span className="m-dias" aria-label={dias === 0 ? "Today" : `${dias} ${dias === 1 ? "day" : "days"}`}>
        <b>{dias}</b>
        {dias === 1 ? "day" : "days"}
      </span>
      <span className="min-w-0 flex-1 text-left">
        {aviso.tipo === "impuestos" ? "Cut your tax this year" : `${nombre} pays you`}
        <small>
          {aviso.tipo === "impuestos" ? (
            <>
              Up to <b>{eur(aviso.ahorro, { decimals: 0 })}</b> less, before 31 December
            </>
          ) : aviso.eur !== null ? (
            <>
              About <b>{eur(aviso.eur)}</b>
            </>
          ) : (
            "Next dividend"
          )}
        </small>
      </span>
      <Flecha />
    </button>
  );
}

export function Flecha() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="flex-none text-text-dim">
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}
