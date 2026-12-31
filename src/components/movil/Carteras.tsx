"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { TransitionStartFunction } from "react";
import type { Account } from "@/lib/data";
import LogoCuenta, { marcaDe } from "@/components/LogoCuenta";
import HojaInferior from "@/components/movil/HojaInferior";
import ReconnectButton from "@/components/ReconnectButton";
import { eur } from "@/lib/calc";
import { hrefCartera } from "@/lib/rutas";

/**
 * El selector de cartera de la vista movil: una pildora en la cabecera y una hoja
 * con las carteras. La cuenta sigue viajando en la URL (`?account=`), como en
 * escritorio (`AccountTabs`), y el cambio va en la misma transicion de React.
 */

export function nombre(a: Account | undefined): string {
  if (!a) return "";
  if (marcaDe(a)?.id === "ibkr") return "IBKR";
  return a.display_name ?? a.account_id;
}

function Logos({ cuenta, reales, size }: { cuenta: Account; reales: Account[]; size: number }) {
  if (!cuenta.is_aggregate) return <LogoCuenta cuenta={cuenta} size={size} />;
  return (
    <span className="inline-flex items-center">
      {reales.map((r, k) => (
        <span
          key={r.account_id}
          className="relative block shrink-0"
          style={{ width: k === reales.length - 1 ? size : size * 0.62, height: size, zIndex: k }}
        >
          <span className="absolute left-0 top-0 block rounded-full" style={{ boxShadow: "0 0 0 2px var(--surface)" }}>
            <LogoCuenta cuenta={r} size={size} />
          </span>
        </span>
      ))}
    </span>
  );
}

export function PildoraCartera({
  accounts,
  activeId,
  abierta,
  onAbrir,
}: {
  accounts: Account[];
  activeId: string;
  abierta: boolean;
  onAbrir: () => void;
}) {
  const actual = accounts.find((a) => a.account_id === activeId) ?? accounts[0];
  if (!actual) return null;
  return (
    <button
      type="button"
      onClick={onAbrir}
      aria-haspopup="dialog"
      aria-expanded={abierta}
      aria-label={`Portfolio: ${nombre(actual)}. Change portfolio`}
      className="m-pildora m-vidrio"
    >
      <Logos cuenta={actual} reales={accounts.filter((a) => !a.is_aggregate)} size={24} />
      {actual.stale_reason && <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: "var(--alpha)" }} />}
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0 text-text-dim">
        <path d="M3.5 6l4.5 4.5L12.5 6" />
      </svg>
    </button>
  );
}

export function HojaCarteras({
  accounts,
  activeId,
  abierta,
  onCerrar,
  startTransition,
  valorEur,
}: {
  accounts: Account[];
  activeId: string;
  abierta: boolean;
  onCerrar: () => void;
  startTransition: TransitionStartFunction;
  /** El valor de la cartera que se mira, en vivo: el mismo de la cifra grande. */
  valorEur: number | null;
}) {
  const router = useRouter();
  const reales = accounts.filter((a) => !a.is_aggregate);
  return (
    <HojaInferior abierta={abierta} onCerrar={onCerrar} titulo="Portfolios">
      {accounts.map((a) => {
        const activa = a.account_id === activeId;
        const href = hrefCartera(a.account_id);
        return (
          <Link
            key={a.account_id}
            href={href}
            prefetch
            scroll={false}
            aria-current={activa ? "true" : undefined}
            onClick={(e) => {
              e.preventDefault();
              onCerrar();
              if (!activa) startTransition(() => router.push(href, { scroll: false }));
            }}
            className="m-fila"
          >
            <Logos cuenta={a} reales={reales} size={36} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[16px] font-600 text-text">{nombre(a)}</span>
              <span className="block text-[13px]" style={{ color: a.stale_reason ? "var(--alpha)" : "var(--text-dim)" }}>
                {a.is_aggregate ? `${reales.length} accounts` : a.stale_reason ? "Disconnected" : "Up to date"}
              </span>
            </span>
            {a.total_value_eur !== null && <span className="shrink-0 text-[16px] font-600 text-text tnum">{eur(activa && valorEur !== null ? valorEur : a.total_value_eur)}</span>}
            {activa && (
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="var(--accent)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M4.5 10.5l3.8 3.8L15.5 6.5" />
              </svg>
            )}
          </Link>
        );
      })}
      {accounts.some((a) => a.stale_reason) && (
        <div className="m-reconectar">
          <ReconnectButton />
        </div>
      )}
    </HojaInferior>
  );
}
