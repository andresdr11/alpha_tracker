/**
 * Este movil y los avisos: permiso, service worker y suscripcion. Solo navegador.
 *
 * En iPhone los avisos web existen SOLO con la app añadida a la pantalla de inicio (iOS
 * 16.4 o posterior). En una pestaña de Safari `PushManager` no esta, y no hay nada que
 * pedir: se dice como conseguirlo.
 */
export type EstadoDispositivo = "sin-soporte" | "bloqueado" | "apagado" | "encendido";

const hayAvisos = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

const zona = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Una peticion a las rutas de avisos. Lanza con la frase que da el servidor. */
export async function pedir<T>(ruta: string, metodo = "GET", cuerpo?: unknown): Promise<T> {
  const r = await fetch(`/api/avisos${ruta}`, {
    method: metodo,
    headers: cuerpo === undefined ? undefined : { "Content-Type": "application/json" },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j?.error ?? "That did not work. Try again.");
  return j as T;
}

async function suscripcion(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration("/");
  return (await reg?.pushManager.getSubscription()) ?? null;
}

export async function estadoDispositivo(): Promise<EstadoDispositivo> {
  if (!hayAvisos()) return "sin-soporte";
  if (Notification.permission === "denied") return "bloqueado";
  return Notification.permission === "granted" && (await suscripcion()) ? "encendido" : "apagado";
}

const bytes = (b64: string) => {
  const s = atob(b64.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

/**
 * Enciende los avisos aqui. El permiso se pide LO PRIMERO: iOS solo lo enseña si sale
 * directamente del toque, y con una espera delante lo ignora en silencio.
 */
export async function encender(clave: string): Promise<EstadoDispositivo> {
  const permiso = await Notification.requestPermission();
  if (permiso !== "granted") return permiso === "denied" ? "bloqueado" : "apagado";
  await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  const reg = await navigator.serviceWorker.ready;
  const s =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(clave) }));
  await pedir("/dispositivo", "POST", { suscripcion: s.toJSON(), tz: zona() });
  return "encendido";
}

export async function apagar(): Promise<EstadoDispositivo> {
  const s = await suscripcion();
  if (s) {
    await pedir("/dispositivo", "DELETE", { endpoint: s.endpoint });
    await s.unsubscribe();
  }
  return "apagado";
}

/**
 * Al abrir la app: iOS puede cambiar la direccion de un dispositivo sin decirlo, y el
 * servidor borra las que dejan de valer. Se vuelve a dar de alta la de ahora, en
 * silencio y como mucho una vez al dia.
 */
export async function renovar(): Promise<void> {
  try {
    const LLAVE = "alpha-avisos-alta";
    if ((await estadoDispositivo()) !== "encendido") return;
    const s = await suscripcion();
    const marca = `${new Date().toISOString().slice(0, 10)} ${s?.endpoint}`;
    if (!s || localStorage.getItem(LLAVE) === marca) return;
    await pedir("/dispositivo", "POST", { suscripcion: s.toJSON(), tz: zona() });
    localStorage.setItem(LLAVE, marca);
  } catch {
    /* la proxima vez que se abra */
  }
}

export const guardar = <T>(ajustes: T) => pedir("", "PUT", { ajustes, tz: zona() });
