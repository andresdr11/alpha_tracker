"use client";

import { useEffect, useState } from "react";

/**
 * Pide `url` cada `cadaMs` mientras `activo`, y devuelve la ultima respuesta buena.
 *
 * Se para con la pestaña oculta (y pide en cuanto vuelve a verse), igual que
 * `useLiveQuotes`, y si una peticion falla conserva la anterior: mejor un dato de
 * hace un minuto que un hueco. Un 204 significa "no hay nada que dar" y tampoco
 * borra lo que habia.
 */
export function useSondeo<T>(url: string, activo: boolean, cadaMs: number): T | null {
  const [payload, setPayload] = useState<T | null>(null);

  useEffect(() => {
    if (!activo) return;
    let cancelled = false;
    let timer: number | undefined;

    async function run() {
      if (cancelled) return;
      if (document.visibilityState === "visible") {
        try {
          const r = await fetch(url, { cache: "no-store" });
          if (r.ok && r.status !== 204) {
            const next = (await r.json()) as T;
            if (!cancelled) setPayload(next);
          }
        } catch {
          /* se conserva la anterior */
        }
      }
      if (!cancelled) timer = window.setTimeout(run, cadaMs);
    }

    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      window.clearTimeout(timer);
      void run();
    };

    void run();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [url, activo, cadaMs]);

  return payload;
}
