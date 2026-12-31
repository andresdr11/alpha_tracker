"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Position } from "@/lib/data";
import { eur } from "@/lib/calc";
import {
  OPERACIONES,
  type Operacion,
  hoyISO,
  isinDe,
  isinValido,
  parseNumero,
} from "@/lib/movimiento";

/**
 * "Add transaction": apuntar a mano un movimiento de una cuenta sin conexion.
 *
 * MyInvestor no tiene API, asi que lo que entra lo teclea una persona — desde el
 * movil, normalmente. El formulario solo RECOGE: lo deja en una cola y el sync lo
 * valida (fecha de valor liquidativo, caja contra el saldo de la app, precio en
 * Yahoo) con la misma logica que usa Claude Code en `importar.py`. Por eso un
 * movimiento puede salir rechazado minutos despues, con el motivo escrito aqui
 * abajo, y por eso el saldo de la app es opcional pero muy recomendable: es la
 * unica defensa contra un movimiento olvidado.
 *
 * Sale de una hoja que sube desde abajo en el movil y se centra en escritorio.
 */

type Item = {
  id: string;
  entry: { operacion: string; fecha: string; importe: number; nombre?: string; isin?: string };
  status: "pending" | "applied" | "rejected";
  reason: string | null;
  notice: string | null;
  created_at: string;
};

const NUEVO = "__nuevo__";

const ETIQUETA: Record<string, string> = Object.fromEntries(
  OPERACIONES.map((o) => [o.id, o.label]),
);

/** Los sync cercanos al guardar son los que traen la respuesta: se mira rapido. */
const POLL_MS = 5000;

export default function AddTransaction({
  accountId,
  positions,
}: {
  accountId: string;
  /** Las posiciones de ESTA cuenta, para ofrecer los fondos que ya se tienen. */
  positions: Position[];
}) {
  const [abierto, setAbierto] = useState(false);
  const uid = useId();
  const primero = useRef<HTMLSelectElement>(null);

  const fondos = positions
    .map((p) => ({ isin: isinDe(p.instrument_id), p }))
    .filter((x): x is { isin: string; p: Position } => x.isin !== null);

  const [op, setOp] = useState<Operacion>("compra");
  const [fecha, setFecha] = useState(hoyISO());
  const [fondo, setFondo] = useState<string>(fondos[0]?.isin ?? NUEVO);
  const [isinNuevo, setIsinNuevo] = useState("");
  const [nombreNuevo, setNombreNuevo] = useState("");
  const [unidades, setUnidades] = useState("");
  const [importe, setImporte] = useState("");
  const [saldo, setSaldo] = useState("");
  // El id nace con el formulario y se renueva al guardar: un doble toque manda
  // el mismo y el servidor lo reconoce como la misma entrada.
  const [idEntrada, setIdEntrada] = useState(() => crypto.randomUUID());
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guardado, setGuardado] = useState(false);
  const [items, setItems] = useState<Item[]>([]);

  const def = OPERACIONES.find((o) => o.id === op)!;
  const nUnidades = parseNumero(unidades);
  const nImporte = parseNumero(importe);
  const nSaldo = parseNumero(saldo);
  const fondoNuevo = fondo === NUEVO || fondos.length === 0;

  const cargar = useCallback(async () => {
    try {
      const r = await fetch(`/api/importar?accountId=${encodeURIComponent(accountId)}`);
      if (r.ok) setItems(((await r.json()) as { items: Item[] }).items);
    } catch {
      /* sin red no hay lista; el formulario sigue sirviendo */
    }
  }, [accountId]);

  // Al abrir (en el onClick del boton) se lee lo ultimo que se apunto; mientras
  // haya algo pendiente se vuelve a mirar: la respuesta (aplicado o rechazado)
  // llega con el sync.
  const pendientes = items.filter((i) => i.status === "pending").length;
  const hayPendientes = pendientes > 0;
  // El boton dice como acabo lo ultimo que se apunto sin tener que abrirlo: en
  // cola (ambar, latiendo) o rechazado (rojo; el motivo esta dentro). Lo
  // aplicado no se anuncia: ya se ve en la tabla.
  const ultimo = items.reduce<Item | null>(
    (m, i) => (!m || i.created_at > m.created_at ? i : m),
    null,
  );
  const estado: "pendiente" | "rechazado" | null = hayPendientes
    ? "pendiente"
    : ultimo?.status === "rejected"
      ? "rechazado"
      : null;

  // Se lee al montar (para el estado del boton) y, mientras haya algo en cola, se
  // vuelve a mirar: la respuesta (aplicado o rechazado) llega con el sync. Con el
  // formulario abierto a menudo; cerrado, sin prisa.
  useEffect(() => {
    let vivo = true;
    fetch(`/api/importar?accountId=${encodeURIComponent(accountId)}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ items: Item[] }>) : null))
      .then((d) => {
        if (vivo && d) setItems(d.items);
      })
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [accountId]);
  useEffect(() => {
    if (!hayPendientes) return;
    const t = setInterval(() => void cargar(), abierto ? POLL_MS : POLL_MS * 3);
    return () => clearInterval(t);
  }, [abierto, hayPendientes, cargar]);

  // La accion "Add" de Home en movil abre este mismo formulario.
  useEffect(() => {
    const abrir = () => {
      setGuardado(false);
      setError(null);
      void cargar();
      setAbierto(true);
    };
    window.addEventListener("alpha:add-transaction", abrir);
    return () => window.removeEventListener("alpha:add-transaction", abrir);
  }, [cargar]);

  useEffect(() => {
    if (!abierto) return;
    primero.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAbierto(false);
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [abierto]);

  const isin = fondoNuevo ? isinNuevo.trim().toUpperCase() : fondo;
  const faltan: string[] = [];
  if (!fecha) faltan.push("date");
  if (nImporte === null || nImporte <= 0) faltan.push("amount");
  if (def.fondo) {
    if (!isinValido(isin)) faltan.push("fund ISIN");
    if (nUnidades === null || nUnidades <= 0) faltan.push("units");
  }

  async function guardar(ev: React.FormEvent) {
    ev.preventDefault();
    if (faltan.length || enviando) return;
    setEnviando(true);
    setError(null);
    const conocido = fondos.find((f) => f.isin === isin);
    const entry: Record<string, string | number> = {
      operacion: op,
      fecha,
      importe: nImporte!,
      moneda: "EUR",
    };
    if (def.fondo) {
      entry.isin = isin;
      entry.unidades = nUnidades!;
      const nombre = conocido?.p.description ?? nombreNuevo.trim();
      if (nombre) entry.nombre = nombre;
      if (conocido) entry.ticker = conocido.p.ticker;
    }
    if (nSaldo !== null) entry.saldo = nSaldo;

    try {
      const res = await fetch("/api/importar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: idEntrada, accountId, entry }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not save that");
      setGuardado(true);
      setIdEntrada(crypto.randomUUID());
      setUnidades("");
      setImporte("");
      setSaldo("");
      void cargar();
      // El sync es lo que valida y calcula: se lanza solo, como al volver de
      // reconectar un broker, en vez de pedir un segundo gesto.
      window.dispatchEvent(new Event("alpha:sync-now"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save that");
    } finally {
      setEnviando(false);
    }
  }

  const campo =
    "w-full rounded-lg border border-border bg-bg/40 px-3 py-2.5 text-[14px] text-text placeholder:text-text-dim focus:border-transparent focus:outline focus:outline-2 focus:outline-alpha";
  const etiqueta = "text-[11px] font-600 uppercase tracking-[0.1em] text-text-dim";

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setGuardado(false);
          setError(null);
          void cargar();
          setAbierto(true);
        }}
        aria-haspopup="dialog"
        aria-label={
          estado === "pendiente"
            ? `Add transaction. ${pendientes} pending`
            : estado === "rechazado"
              ? "Add transaction. Last one was rejected"
              : "Add transaction"
        }
        title={estado === "rechazado" ? (ultimo?.reason ?? "Rejected") : undefined}
        data-estado={estado ?? undefined}
        className="add-tx"
      >
        <span className="add-tx-plus" aria-hidden>
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
            <path d="M8 3.5v9M3.5 8h9" />
          </svg>
        </span>
        <span className="add-tx-texto whitespace-nowrap">Add transaction</span>
        {estado && (
          <span className="add-tx-estado" aria-hidden>
            <span className="add-tx-punto" />
            <span className="add-tx-texto">
              {estado === "pendiente" ? `${pendientes} pending` : "Rejected"}
            </span>
          </span>
        )}
      </button>

      {abierto && createPortal(
        <div
          className="add-velo fixed inset-0 z-50 flex items-end justify-center bg-black/55 sm:items-center"
          onMouseDown={(e) => e.target === e.currentTarget && setAbierto(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${uid}-t`}
            className="add-caja menu-in max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl border p-5 sm:rounded-2xl"
            style={{ background: "var(--surface)", borderColor: "var(--border-strong)" }}
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 id={`${uid}-t`} className="font-display text-[17px] font-600 text-text">
                  Add transaction
                </h2>
                <p className="mt-1 text-[12px] leading-relaxed text-text-dim">
                  What you type is checked at the next sync and rejected if it
                  does not add up — with the reason shown below.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAbierto(false)}
                aria-label="Close"
                className="tap-44 -mr-2 -mt-1 rounded-md px-2 py-1 text-[18px] leading-none text-text-dim hover:text-text"
              >
                ×
              </button>
            </div>

            <form onSubmit={guardar} className="flex flex-col gap-3.5">
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${uid}-op`} className={etiqueta}>Type</label>
                <select
                  id={`${uid}-op`}
                  ref={primero}
                  value={op}
                  onChange={(e) => setOp(e.target.value as Operacion)}
                  className={campo}
                >
                  {OPERACIONES.map((o) => (
                    <option key={o.id} value={o.id}>{o.label}</option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${uid}-fecha`} className={etiqueta}>Date</label>
                <input
                  id={`${uid}-fecha`}
                  type="date"
                  value={fecha}
                  max={hoyISO()}
                  onChange={(e) => setFecha(e.target.value)}
                  className={campo}
                />
                {def.fondo && (
                  <p className="text-[11px] leading-relaxed text-text-dim">
                    For a fund, the <b className="font-600 text-text-muted">valuation date</b>:
                    the business day after the order, not the day you placed it.
                  </p>
                )}
              </div>

              {def.fondo && (
                <>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`${uid}-fondo`} className={etiqueta}>Fund</label>
                    <select
                      id={`${uid}-fondo`}
                      value={fondoNuevo ? NUEVO : fondo}
                      onChange={(e) => setFondo(e.target.value)}
                      className={campo}
                    >
                      {fondos.map((f) => (
                        <option key={f.isin} value={f.isin}>
                          {f.p.description ?? f.p.ticker}
                        </option>
                      ))}
                      <option value={NUEVO}>Another fund…</option>
                    </select>
                  </div>
                  {fondoNuevo && (
                    <div className="grid grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1.5">
                        <label htmlFor={`${uid}-isin`} className={etiqueta}>ISIN</label>
                        <input
                          id={`${uid}-isin`}
                          value={isinNuevo}
                          onChange={(e) => setIsinNuevo(e.target.value)}
                          autoCapitalize="characters"
                          autoComplete="off"
                          spellCheck={false}
                          maxLength={12}
                          placeholder="ES0165265002"
                          className={campo}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <label htmlFor={`${uid}-nombre`} className={etiqueta}>Name</label>
                        <input
                          id={`${uid}-nombre`}
                          value={nombreNuevo}
                          onChange={(e) => setNombreNuevo(e.target.value)}
                          maxLength={80}
                          placeholder="As in the app"
                          className={campo}
                        />
                      </div>
                    </div>
                  )}
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`${uid}-uds`} className={etiqueta}>Units</label>
                    <input
                      id={`${uid}-uds`}
                      value={unidades}
                      onChange={(e) => setUnidades(e.target.value)}
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="18,4567"
                      className={campo}
                    />
                    {unidades && (
                      <p className="text-[11px] text-text-dim">
                        {nUnidades === null
                          ? "Not a number I can read."
                          : `Read as ${nUnidades.toLocaleString("en-IE", { maximumFractionDigits: 2 })} units`}
                      </p>
                    )}
                  </div>
                </>
              )}

              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${uid}-imp`} className={etiqueta}>Amount (EUR)</label>
                <input
                  id={`${uid}-imp`}
                  value={importe}
                  onChange={(e) => setImporte(e.target.value)}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="1.500,00"
                  className={campo}
                />
                <p className="text-[11px] text-text-dim">
                  {importe
                    ? nImporte === null
                      ? "Not a number I can read."
                      : `Read as ${eur(nImporte)} — always positive; the type sets the sign.`
                    : "Always positive; the type sets the sign."}
                </p>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${uid}-saldo`} className={etiqueta}>
                  Cash balance in the app <span className="normal-case tracking-normal">(recommended)</span>
                </label>
                <input
                  id={`${uid}-saldo`}
                  value={saldo}
                  onChange={(e) => setSaldo(e.target.value)}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="500,00"
                  className={campo}
                />
                <p className="text-[11px] leading-relaxed text-text-dim">
                  What MyInvestor shows as available cash <i>after</i> this
                  movement. Nothing else checks the cash: with it, a forgotten
                  movement is caught instead of silently skewing your numbers.
                </p>
              </div>

              {error && (
                <p className="text-[12px]" style={{ color: "var(--neg)" }}>{error}</p>
              )}
              {guardado && !error && (
                <p className="text-[12px]" style={{ color: "var(--alpha)" }}>
                  Saved. A sync is starting to check it.
                </p>
              )}

              <button
                type="submit"
                disabled={enviando || faltan.length > 0}
                className="rounded-lg py-2.5 font-display text-[14px] font-600 transition-opacity disabled:opacity-50"
                style={{ background: "var(--alpha)", color: "var(--sobre-alpha, #0a0d16)" }}
              >
                {enviando ? "Saving…" : "Save"}
              </button>
              {faltan.length > 0 && (
                <p className="-mt-1 text-[11px] text-text-dim">Still needed: {faltan.join(", ")}.</p>
              )}
            </form>

            {items.length > 0 && (
              <div className="mt-5 border-t border-border pt-4">
                <h3 className={`${etiqueta} mb-2`}>Recent</h3>
                <ul className="flex flex-col gap-2.5">
                  {items.map((i) => (
                    <li key={i.id} className="text-[12px] leading-snug">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-text">
                          {ETIQUETA[i.entry.operacion] ?? i.entry.operacion} · {eur(i.entry.importe)}
                          {i.entry.nombre ? ` · ${i.entry.nombre}` : ""}
                        </span>
                        <span
                          className="shrink-0 font-600"
                          style={{
                            color:
                              i.status === "rejected"
                                ? "var(--neg)"
                                : i.status === "pending"
                                  ? "var(--alpha)"
                                  : "var(--text-dim)",
                          }}
                        >
                          {i.status === "pending"
                            ? "Waiting for sync"
                            : i.status === "applied"
                              ? "Added"
                              : "Rejected"}
                        </span>
                      </div>
                      <div className="text-text-dim">{i.entry.fecha}</div>
                      {i.status === "rejected" && i.reason && (
                        <p className="mt-0.5" style={{ color: "var(--neg)" }}>{i.reason}</p>
                      )}
                      {i.status === "applied" && i.notice && (
                        <p className="mt-0.5 text-text-dim">{i.notice}</p>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
