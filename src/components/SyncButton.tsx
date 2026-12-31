"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { avisoMovimientosPendientes } from "@/lib/sync-aviso";

type State = "idle" | "starting" | "running" | "done" | "error";

/** Lo que otra parte de la pantalla necesita saber del sync (la fila de acciones en movil). */
export type EstadoSync = { estado: State; mensaje: string | null };

// The run itself takes well under a minute, so poll tight enough that the
// "Updated ✓" lands as soon as it finishes instead of up to 8s later.
const POLL_MS = 2500;
const TIMEOUT_MS = 6 * 60 * 1000; // give the CI run up to 6 min

// Opening the app — or bringing the installed PWA back to the foreground —
// starts a sync on its own once the data is older than this. iOS gives web
// apps no background scheduler at all, so on the phone "fresh when I open it"
// can only be driven by the app actually opening.
//
// The staleness guard is the whole point: without it every glance at the phone
// would fire a pipeline run, and SnapTrade throttles (429) well before that.
const AUTO_SYNC_AFTER_MS = 6 * 60 * 60 * 1000;

export default function SyncButton({
  lastSync,
  onEstado,
}: {
  lastSync: string | null;
  /** Pasar una funcion estable (un setState): se llama a cada cambio. */
  onEstado?: (e: EstadoSync) => void;
}) {
  const router = useRouter();
  const params = useSearchParams();
  // Coming back from the broker portal: pull the fresh data straight away
  // rather than making them press a second button.
  const justReconnected = params.get("reconnected") === "1";
  const [state, setState] = useState<State>("idle");
  const [msg, setMsg] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  // Kept in a ref, not state: the auto-trigger has to read the timestamp it
  // just wrote, without waiting for the server round-trip that would refresh
  // the prop. Seeded from the server-rendered value.
  const lastSyncAt = useRef<number | null>(lastSync ? Date.parse(lastSync) : null);
  const inFlight = useRef(false);

  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  useEffect(() => {
    onEstado?.({ estado: state, mensaje: msg });
  }, [onEstado, state, msg]);

  const stop = useCallback((next: State, message: string | null) => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    inFlight.current = false;
    setState(next);
    setMsg(message);
  }, []);

  const start = useCallback(async () => {
    // One run at a time — the auto-trigger and the button share this path.
    if (inFlight.current) return;
    inFlight.current = true;
    setState("starting");
    setMsg(null);

    const res = await fetch("/api/sync", { method: "POST" });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      stop("error", body.error ?? "Couldn't start sync");
      return;
    }
    const { dispatchedAt } = await res.json();
    setState("running");

    const sb = createClient();
    const startedPolling = Date.now();

    timer.current = setInterval(async () => {
      if (Date.now() - startedPolling > TIMEOUT_MS) {
        stop("error", "No response from the pipeline — check the workflow run");
        return;
      }
      const { data } = await sb
        .from("sync_runs")
        .select("status, started_at, finished_at, error_message")
        .gte("started_at", dispatchedAt)
        .order("started_at", { ascending: false })
        .limit(1);
      const run = data?.[0];
      if (!run) return; // run not registered yet
      if (run.status === "success") {
        lastSyncAt.current = Date.now();
        stop("done", null);
        router.refresh();
        setTimeout(() => setState("idle"), 3500);
      } else if (run.status === "error") {
        // Say what actually went wrong. The guards raise messages written to be
        // read; anything else falls back to the generic line.
        const raw = (run.error_message as string | null) ?? "";
        // Esperar a SnapTrade no es un error del boton. El estado permanente
        // lo lleva la cabecera (Dashboard); si el boton lo repitiera en rojo
        // habria dos mensajes para una sola cosa, y uno de ellos con pinta de
        // averia. Se refresca para que la cabecera lea este sync, y el boton
        // vuelve a su sitio.
        if (avisoMovimientosPendientes(raw)) {
          router.refresh();
          stop("idle", null);
          return;
        }
        stop(
          "error",
          /DESACTIVADA|disabled/i.test(raw)
            ? "DEGIRO disconnected — run tools/reconnect.py"
            : raw
              ? raw.replace(/^\w*(?:Error|Exception):\s*/, "").slice(0, 120)
              : "Sync failed",
        );
      }
    }, POLL_MS);
  }, [router, stop]);

  // Auto-sync on open / on returning to the foreground, when data is stale.
  useEffect(() => {
    function maybeAutoSync() {
      if (document.visibilityState !== "visible") return;
      if (inFlight.current) return;
      // Straight back from a reconnection: sync regardless of how recent the
      // last one was — the point of reconnecting is the data behind it.
      if (justReconnected) {
        window.history.replaceState(null, "", window.location.pathname);
        void start();
        return;
      }
      const at = lastSyncAt.current;
      if (at !== null && Date.now() - at < AUTO_SYNC_AFTER_MS) return;
      void start();
    }

    maybeAutoSync();
    document.addEventListener("visibilitychange", maybeAutoSync);
    return () => document.removeEventListener("visibilitychange", maybeAutoSync);
  }, [start, justReconnected]);

  // Otras partes de la app piden un sync (p. ej. "Add transaction" tras guardar):
  // se hace por aqui para que haya un solo camino, con su sondeo y su refresco.
  useEffect(() => {
    const pedir = () => void start();
    window.addEventListener("alpha:sync-now", pedir);
    return () => window.removeEventListener("alpha:sync-now", pedir);
  }, [start]);

  const busy = state === "starting" || state === "running";
  const label =
    state === "starting"
      ? "Starting…"
      : state === "running"
        ? "Syncing…"
        : state === "done"
          ? "Updated ✓"
          : "Sync now";

  return (
    <div className="flex items-center gap-2">
      {msg && (
        <span
          className="hidden text-[12px] sm:inline"
          style={{ color: state === "error" ? "var(--neg)" : "var(--text-dim)" }}
        >
          {msg}
        </span>
      )}
      <button
        onClick={start}
        disabled={busy}
        aria-label="Sync now"
        className="tap-44 inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[12px] font-600 transition-colors disabled:cursor-default"
        style={
          state === "done"
            ? { borderColor: "var(--pos)", color: "var(--pos)" }
            : { borderColor: "var(--border-strong)", color: "var(--text)" }
        }
      >
        <span
          className={busy ? "animate-spin" : ""}
          style={{ display: "inline-block", lineHeight: 1 }}
        >
          {busy ? "◐" : "↻"}
        </span>
        {/* icon-only on the smallest screens, label from sm up */}
        <span className={state === "idle" ? "hidden sm:inline" : "inline"}>{label}</span>
      </button>
    </div>
  );
}
