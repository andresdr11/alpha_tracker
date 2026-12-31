"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import ReportIssue from "@/components/ReportIssue";
import CuentaMovil from "@/components/movil/CuentaMovil";
import NotificacionesMovil from "@/components/movil/NotificacionesMovil";

export default function AccountMenu({
  seccion,
  accountId,
  lastSync,
  movil = null,
}: {
  /** En la vista movil: el boton de la cabecera y su hoja, con lo que solo hay alli. */
  movil?: { sync: string | null; privado: boolean; onPrivado: () => void } | null;
  /** Lo que estaba mirando quien avisa. Va con el aviso, no lo escribe nadie. */
  seccion: string;
  accountId: string;
  lastSync: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [avisos, setAvisos] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const [showPw, setShowPw] = useState(false);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [status, setStatus] = useState<{ kind: "ok" | "err"; msg: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    createClient()
      .auth.getUser()
      .then(({ data }) => setEmail(data.user?.email ?? null));
  }, []);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
        setShowPw(false);
      }
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  async function signOut() {
    await createClient().auth.signOut();
    router.push("/login");
    router.refresh();
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setStatus(null);
    if (pw.length < 8) {
      setStatus({ kind: "err", msg: "Use at least 8 characters" });
      return;
    }
    if (pw !== pw2) {
      setStatus({ kind: "err", msg: "Passwords don't match" });
      return;
    }
    setSaving(true);
    const { error } = await createClient().auth.updateUser({ password: pw });
    setSaving(false);
    if (error) {
      setStatus({ kind: "err", msg: error.message });
      return;
    }
    setStatus({ kind: "ok", msg: "Password updated" });
    setPw("");
    setPw2("");
    setTimeout(() => {
      setShowPw(false);
      setStatus(null);
    }, 1400);
  }

  const initial = (email?.[0] ?? "α").toUpperCase();

  // Las mismas opciones en las dos vistas: en escritorio en un menu, en movil en una hoja.
  const opciones = (
    <>
          {!showPw ? (
            <button
              onClick={() => {
                setShowPw(true);
                setStatus(null);
              }}
              className="w-full rounded-md px-3 py-2 text-left text-[13px] font-500 text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
            >
              Change password
            </button>
          ) : (
            <form onSubmit={changePassword} className="flex flex-col gap-2 px-3 py-2">
              <input
                type="password"
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                placeholder="New password"
                autoComplete="new-password"
                className="rounded-lg border border-border bg-bg/40 px-2.5 py-2 text-[13px] text-text placeholder:text-text-dim focus:border-border-strong focus:outline-none"
              />
              <input
                type="password"
                value={pw2}
                onChange={(e) => setPw2(e.target.value)}
                placeholder="Confirm password"
                autoComplete="new-password"
                className="rounded-lg border border-border bg-bg/40 px-2.5 py-2 text-[13px] text-text placeholder:text-text-dim focus:border-border-strong focus:outline-none"
              />
              {status && (
                <span
                  className="text-[12px]"
                  role="status"
                  style={{ color: status.kind === "ok" ? "var(--pos)" : "var(--neg)" }}
                >
                  {status.msg}
                </span>
              )}
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 rounded-lg py-1.5 text-[13px] font-600 disabled:opacity-60"
                  style={{ background: "var(--alpha)", color: "var(--sobre-alpha, #0a0d16)" }}
                >
                  {saving ? "Saving…" : "Save"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowPw(false);
                    setStatus(null);
                  }}
                  className="rounded-lg border border-border px-3 py-1.5 text-[13px] font-600 text-text-dim"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          <div className="my-1 h-px bg-border" />
          <ReportIssue
            seccion={seccion}
            accountId={accountId}
            lastSync={lastSync}
            onDone={() => setOpen(false)}
          />
          <div className="my-1 h-px bg-border" />
          <button
            onClick={signOut}
            className="w-full rounded-md px-3 py-2 text-left text-[13px] font-500 text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
          >
            Sign out
          </button>
    </>
  );

  if (movil) {
    return (
      <>
        <button type="button" onClick={() => setOpen(true)} aria-label="Account" aria-haspopup="dialog" className="m-redondo m-vidrio">
          {initial}
        </button>
        <CuentaMovil
          abierta={open}
          onCerrar={() => {
            setOpen(false);
            setShowPw(false);
          }}
          email={email}
          sync={movil.sync}
          privado={movil.privado}
          onPrivado={movil.onPrivado}
        >
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setAvisos(true);
            }}
            aria-haspopup="dialog"
          >
            Notifications
          </button>
          {opciones}
        </CuentaMovil>
        <NotificacionesMovil abierta={avisos} onCerrar={() => setAvisos(false)} />
      </>
    );
  }

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label="Account"
        className="tap-44 grid h-9 w-9 place-items-center rounded-full border border-border-strong font-600 text-text transition-colors hover:bg-surface-2"
      >
        {initial}
      </button>

      {open && (
        <div className="absolute right-0 top-11 z-20 w-64 rounded-[var(--radius-sm)] border border-border-strong bg-surface p-1.5 shadow-xl">
          <div className="px-3 py-2">
            <div className="text-[11px] uppercase tracking-[0.1em] text-text-dim">Signed in as</div>
            <div className="mt-0.5 truncate text-[13px] font-500 text-text">{email ?? "—"}</div>
          </div>
          <div className="my-1 h-px bg-border" />
          {opciones}
        </div>
      )}
    </div>
  );
}
