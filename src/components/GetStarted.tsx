"use client";

import { startTransition, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/**
 * Lo primero que ve alguien que todavia no tiene cartera.
 *
 * Antes veia el dashboard entero a base de ceros y guiones, porque `summary`
 * llega `null` y todo lo lee con `?.`. No se rompia: se veia roto, que es
 * peor — un cero es un dato, y ahi no habia ninguno.
 *
 * Son TRES estados y no uno, porque "no has conectado nada", "lo estamos
 * trayendo" y "ha fallado" piden tres cosas distintas de quien mira. Es la
 * misma distincion que `SinDatoPorCuenta`: no hay dato no es lo mismo que
 * cero.
 */
export type PrimerPaso = "sin-broker" | "sincronizando" | "fallo";

/**
 * El primer sync, visto desde aqui. `trayendo`: lanzado, se espera. `a-mano`: esta copia
 * no tiene el boton "Sync now" montado (GITHUB_TOKEN es opcional), asi que hay que decir
 * donde se lanza. `tarda`: nadie ha contestado en el tiempo de sobra.
 */
type Primero = "no" | "trayendo" | "a-mano" | "tarda";

const SONDEO_MS = 4000;
const TOPE_MS = 10 * 60 * 1000;

const ESPERA: Record<Exclude<Primero, "no" | "trayendo">, { title: string; body: string }> = {
  "a-mano": {
    title: "Broker connected. One step left",
    body:
      "Start the first sync on GitHub: open your repository, then Actions, " +
      "Daily Portfolio Sync, Run workflow. This page updates by itself when it finishes.",
  },
  tarda: {
    title: "This is taking longer than usual",
    body:
      "The sync has not answered yet. Open the Actions tab of your repository on GitHub " +
      "to see what it is doing, then reload this page.",
  },
};

const TEXTOS: Record<PrimerPaso, { title: string; body: string; cta: string | null }> = {
  "sin-broker": {
    title: "Connect your broker",
    body:
      "Alpha Tracker reads your positions and movements straight from your broker. " +
      "Nothing is typed in by hand, and nothing is traded on your behalf — it only reads.",
    cta: "Connect broker",
  },
  sincronizando: {
    title: "Bringing in your portfolio",
    body:
      "We are downloading your movements and rebuilding the history behind them. " +
      "It takes about a minute the first time, and you can leave this page.",
    cta: null,
  },
  fallo: {
    title: "That sync did not finish",
    body:
      "Your broker connection may need renewing, or the data provider may have been " +
      "briefly unavailable. Trying again is safe: nothing is written until it succeeds.",
    cta: "Try again",
  },
};

export default function GetStarted({
  estado,
  mensajeFallo,
  recienConectado = false,
}: {
  estado: PrimerPaso;
  mensajeFallo?: string | null;
  /** Viene del portal del broker; lo decide el servidor al leer la URL. */
  recienConectado?: boolean;
}) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [primero, setPrimero] = useState<Primero>(recienConectado ? "trayendo" : "no");
  const reloj = useRef<ReturnType<typeof setInterval> | null>(null);

  const parar = useCallback(() => {
    if (reloj.current) clearInterval(reloj.current);
    reloj.current = null;
  }, []);
  useEffect(() => parar, [parar]);

  // La fila de sync_runs no nace al lanzarlo: la escribe el propio sync casi al
  // final. Recargar a los pocos segundos volvia a enseñar "Connect your broker" a
  // quien acababa de conectarlo, asi que se espera aqui a que haya resultado.
  const traer = useCallback(async () => {
    parar();
    setError(null);
    setPrimero("trayendo");
    let desde = new Date().toISOString();
    let limite = Date.now() + TOPE_MS;
    try {
      const res = await fetch("/api/sync", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as {
        dispatchedAt?: string;
        error?: string;
        code?: string;
      };
      if (res.ok) {
        desde = data.dispatchedAt ?? desde;
      } else if (data.code === "sin-configurar") {
        setPrimero("a-mano");
        limite = Infinity;
      } else {
        throw new Error(data.error ?? "Something went wrong");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      setPrimero("no");
      return;
    }
    const sb = createClient();
    reloj.current = setInterval(async () => {
      if (Date.now() > limite) {
        parar();
        setPrimero("tarda");
        return;
      }
      const { data } = await sb
        .from("sync_runs")
        .select("status")
        .gte("started_at", desde)
        .in("status", ["success", "error"])
        .limit(1);
      if (!data?.length || !reloj.current) return;
      parar();
      // Con datos, la pagina deja de montar este componente; con fallo, trae el motivo.
      // En la misma transicion: si no, se veia un momento "Connect your broker".
      startTransition(() => {
        router.refresh();
        setPrimero("no");
      });
    }, SONDEO_MS);
  }, [parar, router]);

  // De vuelta del portal del broker se dispara su primer sync, una sola vez.
  const lanzado = useRef(false);
  useEffect(() => {
    if (!recienConectado || lanzado.current) return;
    lanzado.current = true;
    window.history.replaceState(null, "", window.location.pathname);
    void traer();
  }, [recienConectado, traer]);

  async function conectar() {
    if (estado === "fallo") return void traer();
    setOcupado(true);
    setError(null);
    try {
      const res = await fetch("/api/connect", { method: "POST" });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) throw new Error(data.error ?? "Something went wrong");
      window.location.href = data.url;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      setOcupado(false);
    }
  }

  const t =
    primero === "trayendo"
      ? TEXTOS.sincronizando
      : primero === "no"
        ? TEXTOS[estado]
        : { ...ESPERA[primero], cta: null };
  const enReposo = primero === "no";
  const trabajando = ocupado || primero === "trayendo" || (enReposo && estado === "sincronizando");

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-10">
      <div className="card flex w-full max-w-lg flex-col items-center gap-4 px-6 py-12 text-center sm:px-10">
        {trabajando ? (
          <div
            aria-hidden
            className="h-8 w-8 animate-spin rounded-full border-2 border-border-strong border-t-alpha motion-reduce:animate-none"
          />
        ) : null}

        <h2 className="font-display text-xl font-600 text-text">
          {t.title}
        </h2>

        <p className="max-w-sm text-[13px] leading-relaxed text-text-muted">
          {t.body}
        </p>

        {enReposo && estado === "fallo" && mensajeFallo ? (
          <p className="max-w-sm break-words text-[12px] leading-relaxed text-text-dim">
            {mensajeFallo}
          </p>
        ) : null}

        {t.cta ? (
          <button
            type="button"
            onClick={conectar}
            disabled={ocupado}
            className="mt-2 rounded-md bg-alpha px-5 py-2.5 font-display text-[13px] font-600 text-bg transition-opacity duration-[120ms] ease-[var(--ease-work)] hover:opacity-90 disabled:opacity-50"
          >
            {ocupado ? "Opening…" : t.cta}
          </button>
        ) : null}

        {error ? (
          <p className="max-w-sm text-[12px] leading-relaxed text-neg">{error}</p>
        ) : null}

        {enReposo && estado === "sin-broker" ? (
          <p className="mt-2 max-w-sm text-[12px] leading-relaxed text-text-dim">
            Your broker login happens on your broker&apos;s own site. Alpha Tracker
            never sees your password.
          </p>
        ) : null}
      </div>
    </div>
  );
}
