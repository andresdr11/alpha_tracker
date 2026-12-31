"use client";

import { useState } from "react";

/**
 * Sends you to DEGIRO's login through SnapTrade's portal, and comes back to
 * the app with ?reconnected=1 so a sync can start on its own.
 *
 * Only worth showing when the positions have actually gone stale — a control
 * that is always there for a thing that is rarely needed is just clutter.
 */
export default function ReconnectButton({ compact = false }: { compact?: boolean }) {
  const [state, setState] = useState<"idle" | "opening" | "error">("idle");
  const [msg, setMsg] = useState<string | null>(null);

  async function go() {
    setState("opening");
    setMsg(null);
    try {
      const res = await fetch("/api/reconnect", { method: "POST" });
      const body = await res.json();
      if (!res.ok || !body.url) throw new Error(body.error ?? "Could not start reconnection");
      // Same tab: the portal redirects back here when it is done, and a popup
      // would be blocked on iOS anyway.
      window.location.href = body.url;
    } catch (e) {
      setState("error");
      setMsg(e instanceof Error ? e.message : "Could not start reconnection");
    }
  }

  return (
    <div className="flex items-center gap-2">
      {msg && (
        <span className="hidden text-[12px] sm:inline" style={{ color: "var(--neg)" }}>
          {msg}
        </span>
      )}
      <button
        onClick={go}
        disabled={state === "opening"}
        className={`tap-44 inline-flex h-9 items-center gap-1.5 rounded-lg border font-600 transition-colors disabled:cursor-default ${
          compact ? "px-2.5 text-[12px]" : "px-3 text-[12px]"
        }`}
        style={{ borderColor: "var(--alpha)", color: "var(--alpha)" }}
      >
        <span className={state === "opening" ? "animate-spin" : ""} style={{ lineHeight: 1 }}>
          {state === "opening" ? "◐" : "⇄"}
        </span>
        {state === "opening" ? "Opening…" : "Reconnect"}
      </button>
    </div>
  );
}
