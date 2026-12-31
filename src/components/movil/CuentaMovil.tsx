"use client";

import { type ReactNode } from "react";
import HojaInferior from "@/components/movil/HojaInferior";

/** La hoja de la cuenta (vista movil): lo mismo que el menu de escritorio, con el modo privado. */
export default function CuentaMovil({
  abierta,
  onCerrar,
  email,
  sync,
  privado,
  onPrivado,
  children,
}: {
  abierta: boolean;
  onCerrar: () => void;
  email: string | null;
  sync: string | null;
  privado: boolean;
  onPrivado: () => void;
  children: ReactNode;
}) {
  return (
    <HojaInferior abierta={abierta} onCerrar={onCerrar} titulo="Account">
      <p className="m-hoja-sub truncate">
        {email ?? ""}
        {sync && <span className="block">{sync}</span>}
      </p>
      <button type="button" role="switch" aria-checked={privado} onClick={onPrivado} className="m-avi-fila">
        Hide amounts
        <span className="m-avi-inter" aria-hidden />
      </button>
      <div className="m-cuenta">{children}</div>
    </HojaInferior>
  );
}
