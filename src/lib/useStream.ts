"use client";

import { useEffect, useState } from "react";
import { leerMensaje, STREAM_URL, type Tick } from "@/lib/stream";

/**
 * Cada cuanto se vuelcan los ticks a React. Llegan de uno en uno (~1 por segundo
 * y simbolo, con una docena de simbolos son ~12 por segundo) y repintar la
 * cartera entera por cada uno no aporta nada que el ojo vea: se acumulan y se
 * pinta una vez por segundo, todos a la vez. Es tambien lo que hace que el KPI,
 * la tabla y el grafico cambien en el mismo instante.
 */
const VOLCADO_MS = 1_000;
/** Reintentos tras una caida: 1 s, 2 s, 4 s... hasta 30 s. */
const REINTENTO_MIN_MS = 1_000;
const REINTENTO_MAX_MS = 30_000;
/**
 * Un socket abierto que no dice nada en este tiempo con la bolsa abierta esta
 * muerto aunque no lo sepa (el movil cambio de red, un proxy corto la conexion):
 * se cierra y se abre otro.
 */
const SILENCIO_MS = 60_000;

/**
 * El ultimo tick de cada simbolo, del streamer de Yahoo.
 *
 * Solo conecta mientras `activo` (alguna bolsa abierta) y la pestaña esta a la
 * vista; al ocultarla cierra el socket, como el sondeo deja de pedir. Nunca
 * lanza: si no conecta, devuelve un mapa vacio y la app sigue a 5 s.
 */
export function useStream(simbolos: string[], activo: boolean): ReadonlyMap<string, Tick> {
  const [ticks, setTicks] = useState<ReadonlyMap<string, Tick>>(() => new Map());
  // Clave estable: el array se compone en cada render y no debe reabrir el socket.
  const clave = simbolos.join(",");

  useEffect(() => {
    if (!activo || !clave || typeof WebSocket === "undefined") return;
    const lista = clave.split(",");
    let ws: WebSocket | null = null;
    let cerrado = false;
    let reintento = REINTENTO_MIN_MS;
    let timerReintento: number | undefined;
    let ultimoMensaje = 0;
    const pendientes = new Map<string, Tick>();

    const abrir = () => {
      if (cerrado || ws || document.visibilityState !== "visible") return;
      let s: WebSocket;
      try {
        s = new WebSocket(STREAM_URL);
      } catch {
        return programar();
      }
      ws = s;
      ultimoMensaje = Date.now();
      s.onopen = () => s.send(JSON.stringify({ subscribe: lista }));
      s.onmessage = (e) => {
        ultimoMensaje = Date.now();
        reintento = REINTENTO_MIN_MS;
        const t = leerMensaje(e.data);
        if (!t) return;
        const prev = pendientes.get(t.id);
        if (!prev || t.at >= prev.at) pendientes.set(t.id, t);
      };
      s.onclose = () => {
        if (ws === s) ws = null;
        programar();
      };
      s.onerror = () => s.close();
    };

    const programar = () => {
      if (cerrado) return;
      window.clearTimeout(timerReintento);
      timerReintento = window.setTimeout(abrir, reintento);
      reintento = Math.min(reintento * 2, REINTENTO_MAX_MS);
    };

    const cerrar = () => {
      const s = ws;
      ws = null;
      if (s) {
        s.onclose = null;
        s.close();
      }
    };

    const volcado = window.setInterval(() => {
      if (ws && Date.now() - ultimoMensaje > SILENCIO_MS) {
        cerrar();
        programar();
      }
      if (pendientes.size === 0) return;
      const lote = new Map(pendientes);
      pendientes.clear();
      setTicks((prev) => {
        const next = new Map(prev);
        for (const [id, t] of lote) {
          const p = next.get(id);
          if (!p || t.at >= p.at) next.set(id, t);
        }
        return next;
      });
    }, VOLCADO_MS);

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        reintento = REINTENTO_MIN_MS;
        abrir();
      } else {
        window.clearTimeout(timerReintento);
        cerrar();
      }
    };

    abrir();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cerrado = true;
      window.clearTimeout(timerReintento);
      window.clearInterval(volcado);
      document.removeEventListener("visibilitychange", onVisible);
      cerrar();
    };
  }, [clave, activo]);

  return ticks;
}
