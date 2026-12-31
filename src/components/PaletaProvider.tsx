"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import Avatar from "@/components/Avatar";
import LogoCuenta from "@/components/LogoCuenta";
import { ICONOS_SECCION, NOMBRES_SECCION, ORDEN_SECCION, type Seccion } from "@/components/Sidebar";
import { esIsin, nombreCorto } from "@/lib/calc";
import { agrupar, filtrar, type Buscable, type GrupoPaleta } from "@/lib/paleta";
import type { PaletaDatos } from "@/lib/paleta-datos";
import { hrefCartera, hrefPosicion, hrefSeccion } from "@/lib/rutas";

/**
 * La paleta de comandos (Ctrl+K / Cmd+K).
 *
 * Vive en el LAYOUT, no en una pagina: es lo mismo en todas (Overview, la ficha
 * de una posicion...) y el atajo funciona desde cualquiera. Lo que ofrece sale de
 * dos sitios:
 *
 *  - de la API (`/api/paleta`): las carteras y las posiciones. Una sola fuente, la
 *    misma en toda la app, porque la ficha de una posicion solo conoce la suya.
 *    Se precarga al abrir la pagina (pasado un segundo y medio, para no competir
 *    con el primer pintado), y asi al pulsar Ctrl+K ya esta.
 *  - de la pagina que este montada, que se REGISTRA (`usePaletaContexto`): las
 *    acciones que solo existen alli (Sync now en Overview) y como cambiar de
 *    seccion sin recargar. Sin registro, ir a una seccion es navegar a `/?section=`.
 *
 * Teclado: Ctrl/Cmd+K abre y cierra, flechas mueven, Enter ejecuta, Esc borra lo
 * escrito y, con la caja vacia, cierra. Es un atajo con modificador, asi que
 * funciona tambien con el foco en un campo (la guarda de INPUT es para los
 * atajos de una sola tecla).
 */

/** Una accion que una pagina ofrece mientras esta montada. */
export type AccionPaleta = {
  id: string;
  etiqueta: string;
  claves?: string;
  icono?: ReactNode;
  ejecutar: () => void;
};

export type RegistroPaleta = {
  /** Cambio de seccion sin navegar (solo donde las secciones son estado local). */
  seccion?: { actual: Seccion; ir: (s: Seccion) => void };
  /** Sin cartera todavia no hay secciones que recorrer. */
  ocultarSecciones?: boolean;
  acciones?: AccionPaleta[];
};

type Ctx = {
  abrir: () => void;
  registrar: (r: RegistroPaleta) => () => void;
};
const PaletaCtx = createContext<Ctx | null>(null);

/** Para el boton de la cabecera. `null` fuera del proveedor (nunca en la app). */
export function usePaleta(): Ctx | null {
  return useContext(PaletaCtx);
}

/** Registra lo que esta pagina ofrece a la paleta mientras este montada. */
export function usePaletaContexto(registro: RegistroPaleta | null): void {
  const ctx = useContext(PaletaCtx);
  useEffect(() => {
    if (!ctx || !registro) return;
    return ctx.registrar(registro);
  }, [ctx, registro]);
}

/** Pasado esto, al abrir se vuelve a pedir la lista (un sync trae posiciones nuevas). */
const ANTIGUEDAD_MS = 5 * 60_000;

export default function PaletaProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const enLogin = pathname.startsWith("/login");
  const [abierta, setAbierta] = useState(false);
  const [datos, setDatos] = useState<PaletaDatos | null>(null);
  const [fallo, setFallo] = useState(false);
  const cargadoEn = useRef(0);
  const enVuelo = useRef(false);
  const registro = useRef<RegistroPaleta | null>(null);
  const previo = useRef<HTMLElement | null>(null);

  const cargar = useCallback(async () => {
    if (enVuelo.current) return;
    enVuelo.current = true;
    try {
      const r = await fetch("/api/paleta");
      if (!r.ok) throw new Error(String(r.status));
      setDatos((await r.json()) as PaletaDatos);
      setFallo(false);
      cargadoEn.current = Date.now();
    } catch {
      setFallo(true);
    } finally {
      enVuelo.current = false;
    }
  }, []);

  // Precarga, y limpieza al llegar al login: si en la misma pestaña entra OTRA
  // persona, no puede ver las posiciones de la anterior en su paleta. El borrado
  // va en diferido (un setState sincrono dentro de un efecto dispara un render
  // en cascada y React 19 lo desaconseja).
  useEffect(() => {
    if (enLogin) {
      const t = setTimeout(() => {
        setDatos(null);
        setFallo(false);
        cargadoEn.current = 0;
      }, 0);
      return () => clearTimeout(t);
    }
    if (Date.now() - cargadoEn.current < ANTIGUEDAD_MS) return;
    const t = setTimeout(() => void cargar(), 1500);
    return () => clearTimeout(t);
  }, [enLogin, cargar]);

  const abrir = useCallback(() => {
    if (enLogin) return;
    previo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setAbierta(true);
    if (Date.now() - cargadoEn.current > ANTIGUEDAD_MS) void cargar();
  }, [enLogin, cargar]);

  const cerrar = useCallback(() => {
    setAbierta(false);
    // El foco vuelve a donde estaba (el boton, el campo...), como en cualquier dialogo.
    const p = previo.current;
    previo.current = null;
    if (p?.isConnected) requestAnimationFrame(() => p.focus({ preventScroll: true }));
  }, []);

  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key?.toLowerCase() !== "k" || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      e.preventDefault();
      if (abierta) cerrar();
      else abrir();
    };
    document.addEventListener("keydown", alTeclear);
    return () => document.removeEventListener("keydown", alTeclear);
  }, [abierta, abrir, cerrar]);

  const registrar = useCallback((r: RegistroPaleta) => {
    registro.current = r;
    return () => {
      if (registro.current === r) registro.current = null;
    };
  }, []);
  const ctx = useMemo(() => ({ abrir, registrar }), [abrir, registrar]);
  const leerRegistro = useCallback(() => registro.current, []);

  return (
    <PaletaCtx.Provider value={ctx}>
      {children}
      {abierta && !enLogin && (
        <Paleta datos={datos} fallo={fallo} leerRegistro={leerRegistro} cerrar={cerrar} />
      )}
    </PaletaCtx.Provider>
  );
}

// ---------------------------------------------------------------------------

type Fila = Buscable & {
  id: string;
  icono: ReactNode;
  detalle?: string;
  /** La que ya estas mirando: la seccion o la cartera actual. */
  actual?: boolean;
  /**
   * Ancho de la columna del icono si no son los 24px de siempre. Las carteras
   * llevan mas: "All accounts" son tres logos solapados, y en 24px tapaban el
   * principio del nombre. Con ancho propio, el icono va a la izquierda y todas
   * las filas del grupo alinean su nombre en la misma columna.
   */
  anchoIcono?: number;
  ejecutar: () => void;
};

/** Visible de cada logo del trio solapado ("All accounts") y ancho del ultimo, entero. */
const SOLAPE = 10;
const LOGO = 22;
const ANCHO_CARTERA = SOLAPE * 2 + LOGO;

const ORDEN_GRUPOS: GrupoPaleta[] = ["go", "acciones", "cuentas", "posiciones"];
const TITULO_GRUPO: Record<GrupoPaleta, string> = {
  go: "Go to",
  acciones: "Actions",
  cuentas: "Portfolios",
  posiciones: "Positions",
};

/** La cartera con la que se abrio la pagina: la de `?account=`, o la agregada. */
function cuentaDeLaUrl(): string {
  return new URLSearchParams(window.location.search).get("account") ?? "ALL";
}

function Paleta({
  datos,
  fallo,
  leerRegistro,
  cerrar,
}: {
  datos: PaletaDatos | null;
  fallo: boolean;
  leerRegistro: () => RegistroPaleta | null;
  cerrar: () => void;
}) {
  const router = useRouter();
  // Se lee una vez, al montarse (el dialogo se monta al abrir): lo que la pagina
  // ofrecia en ese momento.
  const [registro] = useState(leerRegistro);
  const [cuentaActual] = useState(cuentaDeLaUrl);
  const [consulta, setConsulta] = useState("");
  const [activo, setActivo] = useState(0);
  const entrada = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLDivElement>(null);

  const filas = useMemo(() => {
    const out: Fila[] = [];
    if (!registro?.ocultarSecciones) {
      for (const s of ORDEN_SECCION) {
        out.push({
          id: `go-${s}`,
          grupo: "go",
          etiqueta: NOMBRES_SECCION[s],
          icono: ICONOS_SECCION[s],
          actual: registro?.seccion?.actual === s,
          ejecutar: () =>
            registro?.seccion
              ? registro.seccion.ir(s)
              : router.push(hrefSeccion(s, cuentaActual), { scroll: false }),
        });
      }
    }
    for (const a of registro?.acciones ?? []) {
      out.push({
        id: `ac-${a.id}`,
        grupo: "acciones",
        etiqueta: a.etiqueta,
        claves: a.claves,
        icono: a.icono ?? null,
        ejecutar: a.ejecutar,
      });
    }
    if (datos) {
      const reales = datos.cuentas.filter((c) => !c.is_aggregate);
      // Con una sola cartera no hay nada que elegir (mismo criterio que el selector).
      if (datos.cuentas.length > 2) {
        for (const c of datos.cuentas) {
          out.push({
            id: `cu-${c.account_id}`,
            grupo: "cuentas",
            etiqueta: c.display_name ?? c.account_id,
            claves: "portfolio account cartera",
            icono: c.is_aggregate ? (
              <span className="inline-flex items-center">
                {reales.map((r, k) => (
                  <span
                    key={r.account_id}
                    className="relative block shrink-0"
                    style={{ height: LOGO, width: k === reales.length - 1 ? LOGO : SOLAPE, zIndex: k }}
                  >
                    <span className="absolute left-0 top-0 block rounded-full" style={{ boxShadow: "0 0 0 2px var(--surface)" }}>
                      <LogoCuenta cuenta={r} size={LOGO} />
                    </span>
                  </span>
                ))}
              </span>
            ) : (
              <LogoCuenta cuenta={c} size={LOGO} />
            ),
            anchoIcono: ANCHO_CARTERA,
            actual: c.account_id === cuentaActual,
            ejecutar: () => router.push(hrefCartera(c.account_id), { scroll: false }),
          });
        }
      }
      for (const p of datos.posiciones) {
        const nombre = nombreCorto(p.descripcion) || p.ticker;
        out.push({
          id: `po-${p.ticker}`,
          grupo: "posiciones",
          etiqueta: nombre,
          claves: `${p.ticker} ${p.descripcion ?? ""}`,
          icono: <Avatar ticker={p.ticker} logo={p.logo} nombre={p.descripcion} size={24} />,
          // Un fondo se identifica por el ISIN, que no es un ticker que enseñar.
          detalle: [esIsin(p.ticker) ? null : p.ticker, p.tipo === "fund" ? "Fund" : null]
            .filter(Boolean)
            .join(" · "),
          ejecutar: () => router.push(hrefPosicion(p.ticker, cuentaActual)),
        });
      }
    }
    return out;
  }, [registro, datos, cuentaActual, router]);

  const hayConsulta = consulta.trim().length > 0;
  const grupos = useMemo(
    () => agrupar(filtrar(filas, consulta), ORDEN_GRUPOS, hayConsulta),
    [filas, consulta, hayConsulta],
  );
  const plano = useMemo(() => grupos.flatMap((g) => g.items), [grupos]);
  const idx = Math.min(activo, Math.max(0, plano.length - 1));

  useEffect(() => entrada.current?.focus(), []);

  // La sombra de abajo avisa de que hay mas filas, y se va al llegar al final.
  // Se escribe en el DOM y no en un estado: es puro aspecto.
  const medir = useCallback(() => {
    const l = lista.current;
    if (l) l.dataset.mas = l.scrollTop + l.clientHeight < l.scrollHeight - 4 ? "true" : "false";
  }, []);
  useEffect(medir, [medir, plano.length]);

  const ejecutar = (f: Fila) => {
    cerrar();
    f.ejecutar();
  };

  const mover = (delta: number) => {
    if (plano.length === 0) return;
    const sig = (idx + delta + plano.length) % plano.length;
    setActivo(sig);
    requestAnimationFrame(() => {
      if (sig === 0) lista.current?.scrollTo({ top: 0 });
      document.getElementById(`pal-op-${sig}`)?.scrollIntoView({ block: "nearest" });
    });
  };

  const alTeclear = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      mover(1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      mover(-1);
    } else if (e.key === "Enter") {
      // Con una composicion (IME) a medias, Enter la confirma: no es ejecutar.
      if (e.nativeEvent.isComposing) return;
      e.preventDefault();
      const f = plano[idx]?.item;
      if (f) ejecutar(f);
    } else if (e.key === "Escape") {
      e.preventDefault();
      // Pulsar lo mismo dos veces lo suelta: la primera borra, la segunda cierra.
      if (consulta) {
        setConsulta("");
        setActivo(0);
      } else cerrar();
    } else if (e.key === "Tab") {
      // Nada mas que enfocar: el foco se queda en la caja.
      e.preventDefault();
    }
  };

  let n = 0;
  return (
    <div
      className="pal-velo fixed inset-0 z-[80] flex items-start justify-center px-4 pt-[12dvh]"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) cerrar();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        // Que pinchar en el hueco del dialogo no le quite el foco a la caja.
        onMouseDown={(e) => e.preventDefault()}
        className="menu-in flex max-h-[min(70dvh,560px)] w-full max-w-[600px] flex-col overflow-hidden rounded-[var(--radius)] border border-border-strong bg-surface"
        style={{ boxShadow: "0 24px 64px rgba(0,0,0,0.5), 0 0 40px var(--glow)" }}
      >
        <div className="pal-cabecera flex h-[54px] shrink-0 items-center gap-3 border-b border-border px-4">
          <svg
            className="pal-lupa h-4 w-4 shrink-0"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            aria-hidden
          >
            <circle cx="7" cy="7" r="4.5" />
            <path d="M10.5 10.5L14 14" />
          </svg>
          <input
            ref={entrada}
            value={consulta}
            onChange={(e) => {
              setConsulta(e.target.value);
              setActivo(0);
            }}
            onKeyDown={alTeclear}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="pal-lista"
            aria-autocomplete="list"
            aria-activedescendant={plano.length ? `pal-op-${idx}` : undefined}
            aria-label="Search positions, portfolios and sections"
            placeholder="Search positions, portfolios, sections…"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            className="pal-entrada min-w-0 flex-1 bg-transparent text-[15px] text-text placeholder:text-text-dim"
          />
          <button
            type="button"
            onClick={cerrar}
            aria-label="Close"
            className="pal-kbd cursor-pointer"
          >
            esc
          </button>
        </div>

        <div
          ref={lista}
          id="pal-lista"
          role="listbox"
          aria-label="Results"
          onScroll={medir}
          className="pal-lista scroll-sutil min-h-0 flex-1 overflow-y-auto overscroll-contain p-2"
        >
          {grupos.map((g) => (
            <div key={g.grupo} role="presentation">
              <div className="px-2.5 pb-1 pt-3 text-[11px] font-600 uppercase tracking-[0.1em] text-text-dim first:pt-1.5">
                {TITULO_GRUPO[g.grupo]}
              </div>
              {g.items.map((r) => {
                const i = n++;
                const f = r.item;
                const on = i === idx;
                return (
                  <div
                    key={f.id}
                    id={`pal-op-${i}`}
                    role="option"
                    aria-selected={on}
                    data-activo={on ? "true" : "false"}
                    onMouseMove={() => !on && setActivo(i)}
                    onClick={() => ejecutar(f)}
                    className="pal-op flex h-11 cursor-pointer items-center gap-3 rounded-[var(--radius-sm)] px-2.5"
                  >
                    <span
                      className={`flex h-6 shrink-0 items-center text-text-dim [&>svg]:h-[18px] [&>svg]:w-[18px] ${
                        f.anchoIcono ? "justify-start" : "justify-center"
                      }`}
                      style={{ width: f.anchoIcono ?? 24 }}
                    >
                      {f.icono}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[14px] text-text">
                      <Resaltada texto={f.etiqueta} rangos={r.rangos} />
                    </span>
                    {f.detalle && (
                      <span className="shrink-0 text-[11px] text-text-dim tnum">{f.detalle}</span>
                    )}
                    {f.actual && (
                      <svg
                        className="h-[16px] w-[16px] shrink-0"
                        style={{ color: "var(--alpha)" }}
                        viewBox="0 0 20 20"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-label="Current"
                      >
                        <path d="M4.5 10.5l3.8 3.8L15.5 6.5" />
                      </svg>
                    )}
                  </div>
                );
              })}
            </div>
          ))}

          {plano.length === 0 && (
            <p className="px-2.5 py-8 text-center text-[13px] text-text-dim">
              {hayConsulta ? (
                <>
                  No results for <span className="text-text-muted">“{consulta.trim()}”</span>
                  <span className="mt-1 block text-[12px]">Try a ticker, a fund name or a section</span>
                </>
              ) : fallo ? (
                "Couldn’t load your positions — the rest still works"
              ) : (
                "Loading…"
              )}
            </p>
          )}
          {/* Las posiciones llegan de la API: mientras no han llegado (o si falla),
              se dice, en vez de dejar creer que no hay ninguna. */}
          {plano.length > 0 && !datos && (
            <p className="px-2.5 py-3 text-[12px] text-text-dim">
              {fallo ? "Couldn’t load your positions" : "Loading positions…"}
            </p>
          )}
        </div>

        <div className="pal-pie shrink-0 items-center gap-4 border-t border-border px-4 py-2.5 text-[11px] text-text-dim">
          <span className="inline-flex items-center gap-1.5">
            <kbd className="pal-kbd">↑</kbd>
            <kbd className="pal-kbd">↓</kbd>
            navigate
          </span>
          <span className="inline-flex items-center gap-1.5">
            <kbd className="pal-kbd">↵</kbd>
            open
          </span>
          <span className="inline-flex items-center gap-1.5">
            <kbd className="pal-kbd">esc</kbd>
            close
          </span>
        </div>
        <div className="sr-only" role="status" aria-live="polite">
          {plano.length} results
        </div>
      </div>
    </div>
  );
}

/** La etiqueta con lo que coincide con lo escrito en claro y el resto atenuado. */
function Resaltada({ texto, rangos }: { texto: string; rangos: [number, number][] }) {
  if (rangos.length === 0) return <>{texto}</>;
  const partes: ReactNode[] = [];
  let i = 0;
  rangos.forEach(([a, b], k) => {
    if (a > i) {
      partes.push(
        <span key={`t${k}`} className="text-text-muted">
          {texto.slice(i, a)}
        </span>,
      );
    }
    partes.push(
      <span key={`m${k}`} className="font-600 text-text">
        {texto.slice(a, b)}
      </span>,
    );
    i = b;
  });
  if (i < texto.length) {
    partes.push(
      <span key="fin" className="text-text-muted">
        {texto.slice(i)}
      </span>,
    );
  }
  return <>{partes}</>;
}
