"use client";

import { type CSSProperties, useEffect, useRef, useState } from "react";
import { type Point, eur, eurCorto } from "@/lib/calc";
import { arco, caida } from "@/lib/horizonte";
import { vibrar } from "@/lib/haptico";
import { RENTABILIDAD, aportacionInicial, duracionLarga, luces, mesAño, objetivos, paradas, rotulos, ultimoHito } from "@/lib/plan";

/**
 * Planning en la vista movil (decision 0013): la proxima parada en grande y todas las demas
 * como luces que salen del horizonte. Cuanto mas a la derecha, mas tarde se llega; cuanto mas
 * alta, mas dinero. Tocar o recorrer las luces enseña la fecha de cada una, y mover "Every
 * month" las acerca o las aleja.
 *
 * El valor de partida es el del KPI: aqui no se calcula nada de la cartera. La proyeccion
 * vive en `lib/plan.ts`, con pruebas.
 */

type Guardado = { objetivo?: number; alMes?: number };

function leer(clave: string): Guardado {
  try {
    const g = JSON.parse(window.localStorage.getItem(clave) ?? "{}") as Guardado | null;
    const num = (v: unknown, min: number, max: number) =>
      typeof v === "number" && v >= min && v <= max ? v : undefined;
    return { objetivo: num(g?.objetivo, 1, 1e9), alMes: num(g?.alMes, 0, 2000) };
  } catch {
    return {};
  }
}

/** El lienzo: 1000 de ancho. Donde cae el centro del horizonte (la luz mas alta mide 380). */
const Y0 = 480;
const CAJA = 620;

export default function PlanMovil({
  accountId,
  cartera,
  valor,
  media,
  serie,
  hoy,
}: {
  accountId: string;
  /** El nombre de la cartera si no son todas. */
  cartera: string | null;
  valor: number;
  media: number | null;
  serie: Point[];
  /** El ultimo dia de la serie: el mismo en el servidor y en el navegador. */
  hoy: string;
}) {
  const clave = `alpha-plan-${accountId}`;
  // Lo que se toca, y si no se ha tocado nada los valores por defecto. Se recuerda en
  // ESTE navegador: es un supuesto de quien mira, no un dato de la cartera.
  const [plan, setPlan] = useState<Guardado>({});
  const [elegida, setElegida] = useState<number | null>(null);
  const gesto = useRef<number | null>(null);
  useEffect(() => {
    const id = requestAnimationFrame(() => setPlan(leer(clave)));
    return () => cancelAnimationFrame(id);
  }, [clave]);
  const cambiar = (c: Guardado) => {
    const nuevo = { ...plan, ...c };
    setPlan(nuevo);
    try {
      window.localStorage.setItem(clave, JSON.stringify(nuevo));
    } catch {
      /* sin almacenamiento: dura lo que dure la pagina */
    }
  };

  const opciones = objetivos(valor);
  const objetivo =
    plan.objetivo !== undefined && opciones.includes(plan.objetivo)
      ? plan.objetivo
      : opciones.includes(250_000)
        ? 250_000
        : opciones[0];
  const alMes = plan.alMes ?? aportacionInicial(media);

  if (objetivo === undefined || valor <= 0)
    return <p className="m-plan-vacio">Your plan starts with your first deposit.</p>;

  // Sin `useMemo`: el compilador de React ya memoiza y uno a mano le hace saltarse el
  // componente entero (ver Planning.tsx).
  const lista = paradas(valor, alMes, RENTABILIDAD, objetivo);
  const hito = ultimoHito(serie, valor);
  const x0 = hito ? 159 : 87;
  const ls = luces(lista, x0);
  const pendientes = lista.filter((p) => !p.pasada);
  const verHito = hito !== null && elegida === hito.valor;
  const actual = pendientes.find((p) => p.valor === elegida) ?? pendientes[0];
  const conRotulo = rotulos(ls, actual.valor);
  const cuando = (mes: number | null) => (mes === null ? "60+ years" : mesAño(hoy, mes));
  const XHITO = 67;

  const cercana = (e: React.PointerEvent) => {
    const b = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - b.left) / b.width) * 1000;
    const todas = [...(hito ? [{ valor: hito.valor, x: XHITO }] : []), ...ls];
    return todas.reduce((a, l) => (Math.abs(l.x - x) < Math.abs(a.x - x) ? l : a)).valor;
  };
  const apuntar = (e: React.PointerEvent) => {
    const v = cercana(e);
    if (v === gesto.current) return;
    gesto.current = v;
    vibrar();
    setElegida(v);
  };

  const sujeto = verHito ? "You passed" : actual === pendientes[0] ? "Your next stop is" : "You reach";
  return (
    <section aria-label="Your plan" className="m-plan">
      <div className="m-heroe" aria-live="polite">
        <p className="m-heroe-nombre">
          {cartera ? `${cartera}: ${sujeto[0].toLowerCase()}${sujeto.slice(1)}` : sujeto}{" "}
          <b>{eurCorto(verHito ? hito.valor : actual.valor)}</b> in
        </p>
        <h2 className="m-heroe-cifra">{verHito ? mesAño(hito.fecha, 0) : cuando(actual.mes)}</h2>
        <p className="m-heroe-pie">
          {verHito
            ? "Done. That one is behind you."
            : actual.mes === null
              ? `At ${eur(alMes, { decimals: 0 })} a month, that takes more than 60 years.`
              : `${eur(actual.valor - valor, { decimals: 0 })} to go, about ${duracionLarga(actual.mes)}`}
        </p>
      </div>

      <div
        className="m-luces"
        data-horizonte={Y0}
        onPointerDown={(e) => {
          gesto.current = null;
          e.currentTarget.setPointerCapture(e.pointerId);
          apuntar(e);
        }}
        onPointerMove={(e) => gesto.current !== null && apuntar(e)}
        onPointerUp={() => (gesto.current = null)}
        onPointerCancel={() => (gesto.current = null)}
        role="img"
        aria-label={`The stops on the way to ${eurCorto(objetivo)}. Their dates are in the list below.`}
      >
        <svg viewBox={`0 0 1000 ${CAJA}`} aria-hidden>
          <path className="m-luces-hecho" d={arco(-10, x0, Y0)} />
        </svg>
        {hito && <i className="m-luces-hito" data-elegida={verHito || undefined} style={punto(XHITO)} />}
        <i className="m-luces-hoy" style={punto(x0)}>
          <span>Today</span>
        </i>
        {ls.map((l, i) => (
          <span
            key={l.valor}
            className="m-luz"
            data-meta={i === ls.length - 1 || undefined}
            data-elegida={(!verHito && l.valor === actual.valor) || undefined}
            style={{ ...punto(l.x), "--h": l.alto, "--k": i } as CSSProperties}
          >
            <u />
            <i />
            <b data-ver={conRotulo.has(l.valor) || undefined}>{eurCorto(l.valor)}</b>
          </span>
        ))}
      </div>

      <div className="m-paradas" role="group" aria-label="Stops">
        {pendientes.map((p) => (
          <button
            key={p.valor}
            type="button"
            aria-pressed={!verHito && p.valor === actual.valor}
            onClick={() => setElegida(p.valor === elegida ? null : p.valor)}
          >
            {eurCorto(p.valor)}
            <b>{cuando(p.mes)}</b>
          </button>
        ))}
      </div>

      <Metas opciones={opciones} valor={objetivo} cambiar={(o) => cambiar({ objetivo: o })} />

      <label className="m-plan-mes">
        <span>
          Every month <b>{eur(alMes, { decimals: 0 })}</b>
        </span>
        <input
          type="range"
          min={0}
          max={2000}
          step={50}
          value={alMes}
          style={{ "--q": `calc(${alMes / 20}% + ${((1 - alMes / 1000) * 22).toFixed(1)}px)` } as CSSProperties}
          onChange={(e) => cambiar({ alMes: Number(e.target.value) })}
        />
      </label>
      <p className="m-plan-nota">Assumes {RENTABILIDAD}% a year.</p>
    </section>
  );
}

/** Un punto del horizonte, en unidades del ancho de la pantalla. */
const punto = (x: number): CSSProperties => ({ left: `${x / 10}%`, top: `${(((Y0 + caida(x)) / CAJA) * 100).toFixed(3)}%` });

/** El objetivo, con la pildora de cristal que se desliza (la dibuja `Cielo`). */
function Metas({ opciones, valor, cambiar }: { opciones: number[]; valor: number; cambiar: (o: number) => void }) {
  return (
    <div className="m-metas" role="group" aria-label="Goal" style={{ "--n": opciones.length, "--i": opciones.indexOf(valor) } as CSSProperties}>
      <span aria-hidden />
      {opciones.map((o) => (
        <button key={o} type="button" aria-pressed={o === valor} onClick={() => cambiar(o)}>
          {eurCorto(o)}
        </button>
      ))}
    </div>
  );
}
