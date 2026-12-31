"use client";

import type { ReactNode } from "react";
import type { EstadoSync } from "@/components/SyncButton";

/**
 * La fila de acciones de Home en movil. Alpha Tracker no opera: donde una app de
 * broker pone comprar y vender van las cuatro cosas que aqui si se hacen.
 */

function Icono({ children, gira = false }: { children: ReactNode; gira?: boolean }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={gira ? "animate-spin" : undefined}
      aria-hidden
    >
      {children}
    </svg>
  );
}

export default function AccionesRapidas({
  onAnadir,
  onCarteras,
  onIndice,
  sync,
  puedeSincronizar,
}: {
  onAnadir: () => void;
  onCarteras: (() => void) | null;
  onIndice: () => void;
  sync: EstadoSync;
  puedeSincronizar: boolean;
}) {
  const ocupado = sync.estado === "starting" || sync.estado === "running";
  return (
    <div>
      <div className="m-acciones">
        <button type="button" onClick={onAnadir} aria-label="Add transaction" aria-haspopup="dialog">
          <span>
            <Icono>
              <path d="M12 5v14M5 12h14" strokeWidth="2.4" />
            </Icono>
          </span>
          Add
        </button>
        <button type="button" onClick={onCarteras ?? undefined} disabled={!onCarteras} aria-haspopup="dialog">
          <span>
            <Icono>
              <rect x="5" y="4" width="14" height="16" rx="3" />
              <path d="M9 9h6M9 13h6M9 17h4" />
            </Icono>
          </span>
          Portfolios
        </button>
        <button type="button" onClick={onIndice} aria-haspopup="dialog">
          <span>
            <Icono>
              <path d="M5 17L11 11L15 15L19 7" />
              <path d="M14 7h5v5" />
            </Icono>
          </span>
          vs Index
        </button>
        <button
          type="button"
          // El mismo camino que el boton de escritorio: SyncButton escucha este evento.
          onClick={() => window.dispatchEvent(new Event("alpha:sync-now"))}
          disabled={ocupado || !puedeSincronizar}
        >
          <span>
            <Icono gira={ocupado}>
              <path d="M20 12a8 8 0 1 1-2.3-5.6" />
              <path d="M20 4v4h-4" />
            </Icono>
          </span>
          {ocupado ? "Syncing" : sync.estado === "done" ? "Updated" : "Sync"}
        </button>
      </div>
      <p
        role="status"
        className="mt-1 text-center text-[13px] empty:hidden"
        style={{ color: sync.estado === "error" ? "var(--neg)" : "var(--text-dim)" }}
      >
        {sync.mensaje}
      </p>
    </div>
  );
}
