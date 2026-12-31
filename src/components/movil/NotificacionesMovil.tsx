"use client";

import Link from "next/link";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import HojaInferior from "@/components/movil/HojaInferior";
import { UMBRALES, type Ajustes } from "@/lib/avisos";
import { apagar, encender, estadoDispositivo, guardar, pedir, type EstadoDispositivo } from "@/lib/avisos-dispositivo";
import { fmtDate, taparEuros } from "@/lib/calc";

type Reciente = { id: number; titulo: string; cuerpo: string; url: string; created_at: string };
type Panel = { clave: string; ajustes: Ajustes; recientes: Reciente[] };

const FILAS: { id: Exclude<keyof Ajustes, "umbral" | "importes">; texto: string }[] = [
  { id: "cierre", texto: "Market close" },
  { id: "movimientos", texto: "Big moves" },
  { id: "hitos", texto: "Milestones" },
  { id: "dividendos", texto: "Dividends" },
  { id: "sync", texto: "Sync failures" },
];

function Interruptor({ texto, si, onClick, disabled }: { texto: ReactNode; si: boolean; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={si} disabled={disabled} onClick={onClick} className="m-avi-fila">
      {texto}
      <span className="m-avi-inter" aria-hidden />
    </button>
  );
}

/** Los avisos del movil: que se avisa y los ultimos que han llegado. Una sola hoja. */
export default function NotificacionesMovil({ abierta, onCerrar }: { abierta: boolean; onCerrar: () => void }) {
  return (
    <HojaInferior abierta={abierta} onCerrar={onCerrar} titulo="Notifications">
      <Contenido onCerrar={onCerrar} />
    </HojaInferior>
  );
}

/** Se monta al abrir la hoja: cada vez lee el estado de ahora. */
function Contenido({ onCerrar }: { onCerrar: () => void }) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const [movil, setMovil] = useState<EstadoDispositivo | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    Promise.all([pedir<Panel>(""), estadoDispositivo()])
      .then(([p, e]) => {
        if (!vivo) return;
        setPanel(p);
        setMovil(e);
      })
      .catch((e: Error) => vivo && setMensaje(e.message));
    return () => {
      vivo = false;
    };
  }, []);

  async function hacer(f: () => Promise<string | null>) {
    setOcupado(true);
    setMensaje(null);
    try {
      setMensaje(await f());
    } catch (e) {
      setMensaje((e as Error).message);
    }
    setOcupado(false);
  }

  if (!panel || !movil) {
    return (
      <p role="status" className="m-avi-nota" style={{ minHeight: 120 }}>
        {mensaje ?? "Loading"}
      </p>
    );
  }

  const { ajustes, recientes, clave } = panel;
  const encendido = movil === "encendido";
  const cambiar = (parte: Partial<Ajustes>) => {
    const nuevos = { ...ajustes, ...parte };
    setPanel({ ...panel, ajustes: nuevos });
    setMensaje(null);
    guardar(nuevos).catch((e: Error) => {
      // No se ha guardado: el interruptor vuelve a decir la verdad.
      setPanel((p) => (p ? { ...p, ajustes } : p));
      setMensaje(e.message);
    });
  };

  return (
    <>
      {movil === "sin-soporte" ? (
        <p className="m-avi-nota">
          Add Alpha to your Home Screen to get notifications: in Safari, tap Share, then Add to Home Screen.
        </p>
      ) : movil === "bloqueado" ? (
        <p className="m-avi-nota">Blocked on this iPhone. Allow them in Settings, Notifications, Alpha.</p>
      ) : (
        <Interruptor
          texto="Allow on this iPhone"
          si={encendido}
          disabled={ocupado}
          onClick={() =>
            hacer(async () => {
              setMovil(await (encendido ? apagar() : encender(clave)));
              return null;
            })
          }
        />
      )}

      {encendido && (
        <>
          <div className="m-avi">
            {FILAS.map((f) => (
              <Fragment key={f.id}>
                <Interruptor texto={f.texto} si={ajustes[f.id]} onClick={() => cambiar({ [f.id]: !ajustes[f.id] })} />
                {f.id === "movimientos" && ajustes.movimientos && (
                  <div className="m-avi-fila">
                    From
                    <span className="m-avi-umbral" role="group" aria-label="Alert me from">
                      {UMBRALES.map((u) => (
                        <button key={u} type="button" aria-pressed={ajustes.umbral === u} onClick={() => cambiar({ umbral: u })}>
                          {u}%
                        </button>
                      ))}
                    </span>
                  </div>
                )}
              </Fragment>
            ))}
          </div>
          <div className="m-avi">
            <Interruptor texto="Show amounts in euros" si={ajustes.importes} onClick={() => cambiar({ importes: !ajustes.importes })} />
            <button
              type="button"
              className="m-avi-fila"
              disabled={ocupado}
              onClick={() =>
                hacer(async () => {
                  await pedir("/prueba", "POST", {});
                  return "Test sent.";
                })
              }
            >
              Send a test
            </button>
          </div>
          <p className="m-avi-nota">Two big-move alerts a day at most. Nothing from 23:00 to 08:00.</p>
        </>
      )}

      <p role="status" className="m-avi-nota empty:hidden" style={{ color: "var(--text)" }}>
        {mensaje}
      </p>

      {recientes.length > 0 && (
        <section style={{ marginTop: 26 }}>
          <h3 className="m-avi-tit">Recent</h3>
          <div className="m-avi" style={{ marginTop: 0 }}>
            {recientes.map((r) => {
              const texto = (
                <>
                  <span>{taparEuros(r.titulo)}</span>
                  <span>{fmtDate(r.created_at)}</span>
                  <span>{taparEuros(r.cuerpo)}</span>
                </>
              );
              // El Dashboard solo lee `?section=` y `?ver=` al cargar: ya montado, un Link no lo cambia.
              return r.url.includes("?") ? (
                <a key={r.id} href={r.url} className="m-avi-rec">
                  {texto}
                </a>
              ) : (
                <Link key={r.id} href={r.url} onClick={onCerrar} className="m-avi-rec">
                  {texto}
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}
