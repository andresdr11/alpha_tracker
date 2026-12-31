"use client";

import { useSyncExternalStore } from "react";
import { COOKIE_PRIVADO } from "@/lib/modo";

/**
 * La preferencia del modo privado en el navegador. Se lee de la cookie y no de la
 * prop del servidor: una pagina precargada antes de tocar el ojo traeria la vieja.
 */
const oyentes = new Set<() => void>();

const leer = () => document.cookie.split("; ").includes(`${COOKIE_PRIVADO}=1`);

function suscribir(avisar: () => void) {
  oyentes.add(avisar);
  return () => {
    oyentes.delete(avisar);
  };
}

export function guardarPrivado(valor: boolean): void {
  document.cookie = `${COOKIE_PRIVADO}=${valor ? "1" : "0"}; path=/; max-age=31536000; samesite=lax`;
  oyentes.forEach((avisar) => avisar());
}

export function usePrivado(inicial: boolean): boolean {
  return useSyncExternalStore(suscribir, leer, () => inicial);
}
