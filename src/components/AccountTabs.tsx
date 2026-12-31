"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useOptimistic,
  useRef,
  useState,
  type CSSProperties,
  type TransitionStartFunction,
} from "react";
import { createPortal } from "react-dom";
import type { Account } from "@/lib/data";
import LogoCuenta, { marcaDe } from "@/components/LogoCuenta";

/**
 * Selector de cartera.
 *
 * Tercer nivel de alcance, y por eso necesita su propio tratamiento. La app ya
 * tenia dos y cada uno significa algo:
 *
 *   subrayado  navegacion principal (Overview / Performance / ...)
 *   pildora    interruptor LOCAL dentro de una tarjeta (Value/P&L, rangos)
 *
 * La cuenta esta por encima de las cuatro secciones —cambiarla las afecta a
 * todas— asi que ni una pildora deslizante (diria "esto solo afecta a esta
 * tarjeta") ni otro subrayado (competiria con la navegacion).
 *
 * Es UNA pildora con el logo de la entidad (tres logos solapados si es "All")
 * que al pulsarla despliega las demas cuentas HACIA LA DERECHA, en la misma
 * linea de la cabecera. Ni un menu hacia abajo —taparia el interruptor Value/P&L
 * y la cifra grande— ni nada que empuje: los chips se pintan sobre el hueco que
 * la cabecera ya tiene entre el selector y los controles de la derecha.
 *
 * Si ese hueco no basta (movil, ventana estrecha, sidebar plegado) se mide y se
 * cambia solo a un panel que sube desde abajo (`modo === "panel"`). El criterio
 * es el hueco real y no un breakpoint: lo que cabe depende de cuantas cuentas
 * hay y de como se llamen.
 *
 * Sin cifra debajo de cada nombre, y no es por sitio: el valor que tendria
 * que poner sale del ultimo sync, mientras el KPI de al lado va revalorado en
 * vivo. Serian 20 o 30 euros de diferencia entre dos numeros de la misma
 * pantalla que dicen ser lo mismo — el problema de los dos relojes otra vez,
 * en un sitio nuevo. El punto ambar si se queda: no es una cifra que pueda
 * contradecir a otra.
 *
 * La cuenta viaja en la URL (`?account=`) y no en un estado de React. Tres
 * razones: el servidor vuelve a renderizar con esa cartera y no hay un segundo
 * camino de datos en el cliente, la URL es compartible, y el boton de atras
 * hace lo que uno espera.
 *
 * Teclado: `A` abre y cierra, `1`..`9` eligen cuenta (en el orden del selector),
 * `Esc` cierra. Los chips NO enseñan el numero: 2, 3 y 4 junto a cada nombre
 * confundian (parecian un contador) y el atajo es para quien ya lo conoce.
 */

/** Los tres chips juntos caben o no: se mide, no se adivina. */
const SEPARACION = 8;

/** Nombre para la pildora y los chips: la entidad, no el nombre largo de SnapTrade. */
function corto(a: Account): string {
  if (marcaDe(a)?.id === "ibkr") return "IBKR";
  return a.display_name ?? a.account_id;
}

export default function AccountTabs({
  accounts,
  activeId,
  startTransition,
  className = "mb-4",
}: {
  /** Margen/colocacion del bloque (en la cabecera va sin margen). */
  className?: string;
  accounts: Account[];
  activeId: string;
  /**
   * La transicion de React que envuelve el cambio de cartera. La crea Dashboard
   * (que es quien atenua el contenido mientras llega la nueva) y la pasa aqui:
   * `isPending` y `startTransition` tienen que ser del mismo `useTransition`.
   */
  startTransition: TransitionStartFunction;
}) {
  const router = useRouter();
  const params = useSearchParams();
  // La cuenta se marca AL INSTANTE, sin esperar al servidor: el dato nuevo tarda
  // lo que tarde, pero el clic se ve respondido en el mismo fotograma. Si la
  // navegacion falla, vuelve sola a la anterior.
  const [seleccionada, setSeleccionada] = useOptimistic(activeId);
  const [abierto, setAbierto] = useState(false);
  const [modo, setModo] = useState<"chips" | "panel">("chips");
  // Sobre que cuenta estan construidos los chips. Va DETRAS de `seleccionada`:
  // si se reconstruyeran al elegir, durante el medio segundo en que se pliegan
  // se verian cambiar (la elegida desaparece, la anterior aparece).
  const [base, setBase] = useState(activeId);

  const raiz = useRef<HTMLDivElement>(null);
  const pildora = useRef<HTMLButtonElement>(null);
  const interior = useRef<HTMLSpanElement>(null);
  const chips = useRef<HTMLDivElement>(null);
  const ancho = useRef<HTMLDivElement>(null);

  // Con una sola cartera esto no es un selector, es ruido.
  const sinSelector = accounts.length <= 2;
  const reales = accounts.filter((a) => !a.is_aggregate);
  const actual = accounts.find((a) => a.account_id === seleccionada) ?? accounts[0];
  const esTodas = !!actual?.is_aggregate;

  const href = useCallback(
    (id: string) => {
      const q = new URLSearchParams(params.toString());
      if (id === "ALL") q.delete("account");
      else q.set("account", id);
      const s = q.toString();
      return s ? `/?${s}` : "/";
    },
    [params],
  );

  // Devuelve el foco a la pildora. Con raton o atajo sin aro (si no, el marcador
  // ambar se queda pegado); con teclado (Enter en un chip) con aro, para no
  // perder al usuario.
  // Con raton o atajo NO se toca el foco: la pildora no lo tenia, y enfocarla por
  // programa hacia que Chrome pintara el aro ambar y se quedara (con el `1`,
  // ademas, la navegacion lo volvia a poner aunque se marcara `sin-aro`).
  const devolverFoco = useCallback((conAro: boolean) => {
    const p = pildora.current;
    if (!p) return;
    if (!conAro) {
      if (document.activeElement instanceof HTMLElement && p.parentElement?.parentElement?.contains(document.activeElement)) {
        document.activeElement.blur();
      }
      return;
    }
    delete p.dataset.sinAro;
    p.focus({ preventScroll: true });
  }, []);

  const elegir = useCallback(
    (id: string, conAro = false) => {
      setAbierto(false);
      if (id === seleccionada) return;
      startTransition(() => {
        setSeleccionada(id);
        router.push(href(id), { scroll: false });
      });
      devolverFoco(conAro);
    },
    [seleccionada, startTransition, setSeleccionada, router, href, devolverFoco],
  );

  // Los chips se reconstruyen cuando ya estan plegados.
  useEffect(() => {
    if (seleccionada === base) return;
    const t = setTimeout(() => setBase(seleccionada), 260);
    return () => clearTimeout(t);
  }, [seleccionada, base]);

  // La pildora sigue el ancho de su contenido MIENTRAS este se anima (los logos
  // se pliegan en uno y el nombre cambia). Se escribe directo en el DOM: un
  // estado de React serian sesenta renders por segundo para mover un ancho.
  useEffect(() => {
    const p = pildora.current;
    const i = interior.current;
    if (!p || !i) return;
    const ajusta = () => {
      p.style.width = `${i.offsetWidth + 20 + 2}px`;
    };
    ajusta();
    const ro = new ResizeObserver(ajusta);
    ro.observe(i);
    return () => ro.disconnect();
  }, [sinSelector]);

  // Chips o panel: lo que cabe en el hueco de la cabecera.
  useEffect(() => {
    const r = raiz.current;
    const c = chips.current;
    const a = ancho.current;
    if (!r || !c || !a) return;
    const mide = () => {
      setModo(r.clientWidth >= a.offsetWidth + SEPARACION + c.offsetWidth ? "chips" : "panel");
    };
    mide();
    const ro = new ResizeObserver(mide);
    ro.observe(r);
    ro.observe(c);
    ro.observe(a);
    return () => ro.disconnect();
  }, [base, sinSelector]);

  // Teclado y clic fuera.
  useEffect(() => {
    if (sinSelector) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
      if (e.key === "Escape") {
        if (abierto) {
          setAbierto(false);
          devolverFoco(true);
        }
        return;
      }
      if (e.key === "a" || e.key === "A") {
        e.preventDefault();
        setAbierto((v) => !v);
        return;
      }
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= accounts.length) {
        e.preventDefault();
        elegir(accounts[n - 1].account_id);
      }
    };
    const alPulsar = (e: PointerEvent) => {
      if (!abierto || modo !== "chips") return;
      if (raiz.current && !raiz.current.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener("keydown", alTeclear);
    document.addEventListener("pointerdown", alPulsar);
    return () => {
      document.removeEventListener("keydown", alTeclear);
      document.removeEventListener("pointerdown", alPulsar);
    };
  }, [sinSelector, abierto, modo, accounts, elegir, devolverFoco]);

  if (sinSelector) return null;

  // "Add transaction" ya no vive aqui: va en la cabecera de Positions (Dashboard).

  const enChips = modo === "chips";
  const otras = accounts.filter((a) => a.account_id !== base);

  return (
    <div
      ref={raiz}
      className={`cta flex min-w-0 items-center gap-2 [overflow-x:clip] ${className}`}
      data-abierto={abierto && enChips ? "true" : "false"}
    >
      <div ref={ancho} className="flex shrink-0 items-stretch gap-2">
        <button
          ref={pildora}
          type="button"
          aria-haspopup="menu"
          aria-expanded={abierto}
          aria-label={`Cartera: ${actual?.display_name ?? ""}. Pulsa A para cambiar`}
          title={actual?.stale_reason ?? undefined}
          onClick={() => setAbierto((v) => !v)}
          onBlur={(e) => delete e.currentTarget.dataset.sinAro}
          className="cta-pildora flex h-11 shrink-0 items-center overflow-hidden rounded-[12px] border border-border-strong bg-surface pl-2 pr-3"
        >
          <span ref={interior} className="inline-flex items-center gap-2.5 whitespace-nowrap">
            <span className="inline-flex items-center">
              {reales.map((a, i) => {
                const es = a.account_id === seleccionada;
                const ultimo = i === reales.length - 1;
                // "All": los logos solapados (17px de cada uno, el ultimo entero).
                // Una cuenta: ese ocupa 26px y los demas se pliegan a 0.
                const w = esTodas ? (ultimo ? 26 : 17) : es ? 26 : 0;
                return (
                  <span
                    key={a.account_id}
                    className="cta-logo relative block h-[26px] shrink-0"
                    style={{ width: w, opacity: esTodas || es ? 1 : 0, zIndex: i }}
                  >
                    <span
                      className="cta-logo-in absolute left-0 top-0 block rounded-full"
                      style={{
                        transform: esTodas || es ? "none" : "scale(.5)",
                        boxShadow: "0 0 0 2px var(--surface)",
                      }}
                    >
                      <LogoCuenta cuenta={a} size={26} />
                    </span>
                  </span>
                );
              })}
            </span>
            {/* Ambar si esa cartera esta desconectada. El punto va POR cuenta
                y no en la cabecera porque la frescura dejo de ser global en
                cuanto hubo dos brokers: DEGIRO lleva dias caida mientras
                IBKR esta al dia, y un solo indicador no puede decir eso. */}
            {actual?.stale_reason && (
              <span className="-mr-1 h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: "var(--alpha)" }} />
            )}
            <span key={actual?.account_id} className="cta-nombre text-[13px] font-600 text-text">
              {actual ? corto(actual) : ""}
            </span>
            <svg
              className="cta-chev h-3.5 w-3.5 shrink-0 text-text-dim"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d="M3.5 6l4.5 4.5L12.5 6" />
            </svg>
          </span>
        </button>
      </div>

      {/* Los chips: enlaces de verdad, no botones. `prefetch` precarga la pagina
          COMPLETA de cada cartera en cuanto esta pantalla se ve (solo en
          produccion), y el cambio sale de la cache del navegador, sin viaje al
          servidor. El clic normal lo gestiona `elegir` para marcar la cuenta al
          instante; con Ctrl/Cmd/Mayus o boton central se abre como cualquier
          enlace. Siempre montados (aunque plegados o en modo panel) para poder
          MEDIR cuanto ocupan; en modo panel `invisible` los quita de la vista y
          del orden de tabulador, y el contenedor recorta lo que desborde. */}
      <div
        ref={chips}
        id="cta-chips"
        role="menu"
        aria-label="Cartera"
        className={`cta-chips flex shrink-0 gap-1.5 ${enChips ? "" : "invisible"}`}
      >
        {otras.map((a, i) => (
          <Link
            key={a.account_id}
            href={href(a.account_id)}
            prefetch
            scroll={false}
            role="menuitemradio"
            aria-checked={false}
            tabIndex={abierto && enChips ? 0 : -1}
            title={a.stale_reason ?? undefined}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              elegir(a.account_id, e.detail === 0);
            }}
            className="cta-chip flex h-11 items-center gap-[9px] whitespace-nowrap rounded-[12px] border border-border bg-surface pl-2 pr-3 text-[13px] font-500 text-text-muted"
            style={{ "--i": i } as CSSProperties}
          >
            {a.is_aggregate ? (
              <span className="inline-flex items-center">
                {reales.map((r, k) => (
                  <span
                    key={r.account_id}
                    className="relative block h-[26px] shrink-0"
                    style={{ width: k === reales.length - 1 ? 26 : 17, zIndex: k }}
                  >
                    <span className="absolute left-0 top-0 block rounded-full" style={{ boxShadow: "0 0 0 2px var(--surface)" }}>
                      <LogoCuenta cuenta={r} size={26} />
                    </span>
                  </span>
                ))}
              </span>
            ) : (
              <LogoCuenta cuenta={a} size={26} />
            )}
            {a.stale_reason && (
              <span className="-mr-1 h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: "var(--alpha)" }} />
            )}
            <span>{corto(a)}</span>
          </Link>
        ))}
      </div>

      {/* Panel desde abajo cuando los chips no caben. En un portal: `fixed` dentro
          de la cabecera dependeria de que ningun ancestro tenga transformaciones. */}
      {!enChips && typeof document !== "undefined" &&
        createPortal(
          <PanelCuentas
            abierto={abierto}
            accounts={accounts}
            reales={reales}
            seleccionada={seleccionada}
            href={href}
            onElegir={elegir}
            onCerrar={() => {
              setAbierto(false);
              devolverFoco(false);
            }}
          />,
          document.body,
        )}
    </div>
  );
}

function PanelCuentas({
  abierto,
  accounts,
  reales,
  seleccionada,
  href,
  onElegir,
  onCerrar,
}: {
  abierto: boolean;
  accounts: Account[];
  reales: Account[];
  seleccionada: string;
  href: (id: string) => string;
  onElegir: (id: string, conAro?: boolean) => void;
  onCerrar: () => void;
}) {
  const marcada = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (abierto) marcada.current?.focus({ preventScroll: true });
  }, [abierto]);

  return (
    <div data-abierto={abierto ? "true" : "false"} className="cta-panel" aria-hidden={!abierto}>
      <div className="cta-velo fixed inset-0 z-[70]" onClick={onCerrar} />
      <div
        role="menu"
        aria-label="Cartera"
        className="cta-hoja fixed inset-x-0 bottom-0 z-[71] mx-auto w-full max-w-[480px] rounded-t-[20px] border border-b-0 border-border-strong bg-surface px-4 pt-2.5"
        style={{ paddingBottom: "calc(20px + env(safe-area-inset-bottom, 0px))" }}
      >
        <div className="mx-auto mb-3.5 h-1 w-[38px] rounded-full" style={{ background: "var(--border-strong)" }} />
        <h2 className="mb-2 px-1 font-display text-[12px] font-500 uppercase tracking-[0.08em] text-text-dim">
          Cartera
        </h2>
        {accounts.map((a) => {
          const activa = a.account_id === seleccionada;
          return (
            <Link
              key={a.account_id}
              ref={activa ? marcada : undefined}
              href={href(a.account_id)}
              prefetch
              scroll={false}
              role="menuitemradio"
              aria-checked={activa}
              tabIndex={abierto ? 0 : -1}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                onElegir(a.account_id, e.detail === 0);
              }}
              className="cta-fila flex h-[60px] items-center gap-3.5 rounded-[12px] px-2.5 text-text"
              style={{ background: activa ? "var(--surface-2)" : undefined }}
            >
              {a.is_aggregate ? (
                <span className="inline-flex items-center">
                  {reales.map((r, k) => (
                    <span
                      key={r.account_id}
                      className="relative block h-9 shrink-0"
                      style={{ width: k === reales.length - 1 ? 36 : 24, zIndex: k }}
                    >
                      <span className="absolute left-0 top-0 block rounded-full" style={{ boxShadow: "0 0 0 2px var(--surface)" }}>
                        <LogoCuenta cuenta={r} size={36} />
                      </span>
                    </span>
                  ))}
                </span>
              ) : (
                <LogoCuenta cuenta={a} size={36} />
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-500">{a.display_name ?? a.account_id}</span>
                <span
                  className="mt-0.5 flex items-center gap-1.5 text-[12px]"
                  style={{ color: a.stale_reason ? "var(--alpha)" : "var(--text-dim)" }}
                >
                  {a.stale_reason && <span className="h-1.5 w-1.5 rounded-full" style={{ background: "var(--alpha)" }} />}
                  {a.is_aggregate
                    ? `${reales.length} cuentas`
                    : a.stale_reason
                      ? "Sin conexión"
                      : "Al día"}
                </span>
              </span>
              <svg
                className="cta-tick h-[18px] w-[18px] shrink-0"
                style={{ color: "var(--alpha)", opacity: activa ? 1 : 0, transform: activa ? "none" : "scale(.6)" }}
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                <path d="M4.5 10.5l3.8 3.8L15.5 6.5" />
              </svg>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
