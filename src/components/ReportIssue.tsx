"use client";

import { useState } from "react";

/**
 * "Esto no me cuadra", con el contexto puesto por la app.
 *
 * Quien encuentra una cifra rara escribe "el total esta mal" y se queda tan
 * ancho — y sin saber que cuenta miraba, en que seccion y cuando fue el
 * ultimo sync, ese aviso no se puede reproducir. Los tres los rellena la
 * propia app, asi que llegan siempre.
 *
 * Vive en el menu de la cuenta y no como boton flotante: un producto que
 * pide fallos en cada pantalla parece que espera tenerlos.
 */
export default function ReportIssue({
  seccion,
  accountId,
  lastSync,
  onDone,
}: {
  seccion: string;
  accountId: string;
  lastSync: string | null;
  onDone?: () => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [estado, setEstado] = useState<string | null>(null);

  async function enviar(ev: React.FormEvent) {
    ev.preventDefault();
    if (!mensaje.trim()) return;
    setEnviando(true);
    setEstado(null);
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mensaje,
          seccion,
          accountId,
          lastSync,
          viewport: `${window.innerWidth}x${window.innerHeight}`,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not send that");
      setMensaje("");
      setEstado("Sent. Thank you — this is genuinely useful.");
      setTimeout(() => {
        setAbierto(false);
        setEstado(null);
        onDone?.();
      }, 2200);
    } catch (e) {
      setEstado(e instanceof Error ? e.message : "Could not send that");
    } finally {
      setEnviando(false);
    }
  }

  if (!abierto) {
    return (
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className="w-full rounded-md px-3 py-2 text-left text-[13px] font-500 text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
      >
        Something looks wrong
      </button>
    );
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-2 px-3 py-2">
      <label htmlFor="ri-msg" className="text-[11px] font-600 uppercase tracking-[0.1em] text-text-dim">
        What doesn&apos;t add up?
      </label>
      <textarea
        id="ri-msg"
        autoFocus
        value={mensaje}
        onChange={(e) => setMensaje(e.target.value)}
        rows={3}
        maxLength={2000}
        placeholder="The total under Performance doesn't match the one on Overview…"
        className="w-full rounded-lg border border-border bg-bg/40 px-2.5 py-2 text-[13px] text-text placeholder:text-text-dim focus:border-transparent focus:outline focus:outline-2 focus:outline-alpha"
      />
      <p className="text-[11px] leading-relaxed text-text-dim">
        Sent with the account and section you were looking at, and the time of
        your last sync — so it can be reproduced.
      </p>
      {estado && <p className="text-[12px] text-alpha">{estado}</p>}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={enviando || !mensaje.trim()}
          className="flex-1 rounded-lg py-1.5 font-display text-[13px] font-600 disabled:opacity-60"
          style={{ background: "var(--alpha)", color: "var(--sobre-alpha, #0a0d16)" }}
        >
          {enviando ? "Sending…" : "Send"}
        </button>
        <button
          type="button"
          onClick={() => {
            setAbierto(false);
            setEstado(null);
          }}
          className="rounded-lg border border-border px-3 py-1.5 text-[13px] font-600 text-text-dim"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
