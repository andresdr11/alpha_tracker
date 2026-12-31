import { generateVAPIDKeys, sendNotification } from "web-push";
import { createAdminClient } from "@/lib/supabase/admin";
import { AJUSTES_INICIALES, avisosDeAhora, enHorario, limpiarAjustes, type Ajustes, type Aviso, type Mercado, type TipoAviso } from "@/lib/avisos";
import { cotizacionesOficiales } from "@/lib/quotes-server";
import { cambioDelDia, revalue } from "@/lib/market";
import { eurSinTapar, nombreCorto, signedPct } from "@/lib/calc";
import { avisoMovimientosPendientes, textoAviso } from "@/lib/sync-aviso";
import type { Position } from "@/lib/data";

/**
 * Los avisos del movil, del lado del servidor: claves, dispositivos, envio y la vuelta
 * del vigilante. Que se avisa y con que palabras lo decide `avisos.ts`.
 *
 * Las cuatro tablas (migracion 0018) solo las toca `service_role`: las direcciones de
 * los dispositivos y la clave de firma son credenciales, como `broker_connections`.
 */

type Admin = ReturnType<typeof createAdminClient>;

/** La migracion 0018 no esta aplicada: no es una averia, falta un paso. */
export class SinMontar extends Error {}

function exigir(error: { code?: string; message: string } | null) {
  if (!error) return;
  if (error.code === "42P01" || error.code === "PGRST205") throw new SinMontar(error.message);
  throw new Error(error.message);
}

/**
 * Quien firma los avisos ante Apple (el `subject` de VAPID): la direccion de ESTA app.
 * `AVISOS_CONTACTO` manda; si no, Vercel da el dominio de produccion del proyecto
 * (`VERCEL_PROJECT_PRODUCTION_URL`, sin esquema). Escribirlo a mano haria que la copia
 * de otra persona se identificara con la direccion de quien la escribio.
 */
function contacto(): string {
  const explicito = process.env.AVISOS_CONTACTO?.trim();
  if (explicito) return explicito;
  const dominio = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return dominio ? `https://${dominio}` : "https://localhost";
}

/**
 * La clave con la que Apple reconoce a este servidor. Se crea sola la primera vez y vive
 * en la base de datos: cambiarla deja sin avisos a todos los dispositivos. El update solo
 * escribe si sigue vacia, asi que dos primeras veces a la vez acaban con la misma.
 */
async function claves(admin: Admin): Promise<{ publica: string; privada: string }> {
  const leer = async () => {
    const { data, error } = await admin.from("avisos_config").select("vapid_public, vapid_private").eq("id", 1).maybeSingle();
    exigir(error);
    if (!data) throw new SinMontar("avisos_config vacia");
    return data as { vapid_public: string | null; vapid_private: string | null };
  };
  let c = await leer();
  if (!c.vapid_public || !c.vapid_private) {
    const k = generateVAPIDKeys();
    const { error } = await admin
      .from("avisos_config")
      .update({ vapid_public: k.publicKey, vapid_private: k.privateKey })
      .eq("id", 1)
      .is("vapid_public", null);
    exigir(error);
    c = await leer();
  }
  return { publica: c.vapid_public as string, privada: c.vapid_private as string };
}

export async function secretoVigilante(): Promise<string | null> {
  const { data, error } = await createAdminClient().from("avisos_config").select("secreto").eq("id", 1).maybeSingle();
  exigir(error);
  return (data?.secreto as string | undefined) ?? null;
}

type FilaAjustes = Partial<Ajustes> & { tz?: string; created_at?: string };

async function leerAjustes(admin: Admin, userId: string): Promise<{ ajustes: Ajustes; tz: string; desde: string }> {
  const { data, error } = await admin.from("aviso_ajustes").select("*").eq("user_id", userId).maybeSingle();
  exigir(error);
  const f = (data ?? {}) as FilaAjustes;
  return {
    ajustes: data ? limpiarAjustes(f) : AJUSTES_INICIALES,
    tz: f.tz ?? "Europe/Madrid",
    desde: (f.created_at ?? new Date().toISOString()).slice(0, 10),
  };
}

export type AvisoGuardado = { id: number; tipo: TipoAviso; titulo: string; cuerpo: string; url: string; created_at: string };

export async function panel(userId: string): Promise<{ clave: string; ajustes: Ajustes; recientes: AvisoGuardado[] }> {
  const admin = createAdminClient();
  const [{ publica }, { ajustes }, rec] = await Promise.all([
    claves(admin),
    leerAjustes(admin, userId),
    admin
      .from("avisos")
      .select("id, tipo, titulo, cuerpo, url, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);
  exigir(rec.error);
  return { clave: publica, ajustes, recientes: (rec.data as AvisoGuardado[]) ?? [] };
}

export function zonaValida(tz: unknown): string | null {
  if (typeof tz !== "string") return null;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: tz });
    return tz;
  } catch {
    return null;
  }
}

export async function guardarAjustes(userId: string, ajustes: Ajustes, tz: string | null): Promise<void> {
  const { error } = await createAdminClient()
    .from("aviso_ajustes")
    .upsert({ user_id: userId, ...ajustes, ...(tz ? { tz } : {}) }, { onConflict: "user_id" });
  exigir(error);
}

export type Dispositivo = { endpoint: string; p256dh: string; auth: string };

/** Solo servicios de avisos conocidos: el servidor hace un POST a esta direccion. */
const SERVICIOS = [/\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];

export function dispositivoValido(x: unknown): Dispositivo | null {
  const s = x as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  if (typeof s?.endpoint !== "string" || typeof s.keys?.p256dh !== "string" || typeof s.keys.auth !== "string") return null;
  try {
    const u = new URL(s.endpoint);
    if (u.protocol !== "https:" || u.port || !SERVICIOS.some((r) => r.test(u.hostname))) return null;
  } catch {
    return null;
  }
  if (s.endpoint.length > 2000 || s.keys.p256dh.length > 200 || s.keys.auth.length > 100) return null;
  return { endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth };
}

export async function altaDispositivo(userId: string, d: Dispositivo, tz: string | null): Promise<void> {
  const admin = createAdminClient();
  const alta = await admin.from("aviso_dispositivos").upsert({ ...d, user_id: userId }, { onConflict: "endpoint" });
  exigir(alta.error);
  // La fila de ajustes marca desde cuando: sin ella el primer aviso contaria dividendos viejos.
  const { error } = await admin
    .from("aviso_ajustes")
    .upsert({ user_id: userId, ...(tz ? { tz } : {}) }, { onConflict: "user_id", ignoreDuplicates: true });
  exigir(error);
  await apuntarReloj(admin);
}

/**
 * El reloj de la base de datos llama a `avisos_config.url`, que en una instalacion nueva
 * es una direccion de relleno (`https://CAMBIAME.invalid/...`): al dar de alta el primer
 * movil se le dice donde vive esta app. Solo toca el relleno, nunca una direccion puesta.
 */
async function apuntarReloj(admin: Admin): Promise<void> {
  const dominio = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (!dominio) return;
  const { error } = await admin
    .from("avisos_config")
    .update({ url: `https://${dominio}/api/avisos/vigilar` })
    .eq("id", 1)
    .like("url", "https://CAMBIAME.invalid/%");
  exigir(error);
}

export async function bajaDispositivo(userId: string, endpoint: string): Promise<void> {
  const { error } = await createAdminClient().from("aviso_dispositivos").delete().eq("user_id", userId).eq("endpoint", endpoint);
  exigir(error);
}

type Mensaje = { titulo: string; cuerpo: string; url: string; clave: string };

/** Manda a todos los dispositivos de la persona. Devuelve a cuantos ha llegado. */
async function enviar(admin: Admin, userId: string, m: Mensaje): Promise<number> {
  const { data, error } = await admin.from("aviso_dispositivos").select("endpoint, p256dh, auth").eq("user_id", userId);
  exigir(error);
  const { publica, privada } = await claves(admin);
  const r = await Promise.all(
    ((data as Dispositivo[]) ?? []).map(async (d) => {
      try {
        await sendNotification(
          { endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } },
          JSON.stringify(m),
          { vapidDetails: { subject: contacto(), publicKey: publica, privateKey: privada }, TTL: 4 * 3600, urgency: "normal", timeout: 10_000 },
        );
        return true;
      } catch (e) {
        const estado = (e as { statusCode?: number }).statusCode;
        // 404 y 410: el dispositivo ya no existe (app borrada, permiso retirado).
        if (estado === 404 || estado === 410) await admin.from("aviso_dispositivos").delete().eq("endpoint", d.endpoint);
        else console.error(`aviso no entregado: ${estado ?? (e as Error).message}`);
        return false;
      }
    }),
  );
  return r.filter(Boolean).length;
}

export async function enviarPrueba(userId: string): Promise<number> {
  return enviar(createAdminClient(), userId, {
    titulo: "Notifications are on",
    cuerpo: "This is a test.",
    url: "/",
    clave: `prueba:${Date.now()}`,
  });
}

/** Guarda y manda. La clave es unica por persona: si otra vuelta ya lo guardo, no se repite. */
async function publicar(admin: Admin, userId: string, a: Aviso): Promise<boolean> {
  const { data, error } = await admin
    .from("avisos")
    .insert({ user_id: userId, clave: a.clave, tipo: a.tipo, titulo: a.titulo, cuerpo: a.cuerpo, url: a.url, refs: a.refs })
    .select("id")
    .single();
  if (error?.code === "23505") return false;
  exigir(error);
  const llego = await enviar(admin, userId, a);
  // Sin entregar no ha existido: se borra y la proxima vuelta lo intenta otra vez.
  if (!llego) await admin.from("avisos").delete().eq("id", data?.id);
  return llego > 0;
}

async function mercadoDe(admin: Admin, userId: string, ahora: number): Promise<Mercado | null> {
  const [cot, pos, res] = await Promise.all([
    cotizacionesOficiales(admin, userId),
    admin.from("positions").select("*").eq("user_id", userId).eq("account_id", "ALL"),
    admin.from("portfolio_summary").select("cash_eur").eq("user_id", userId).eq("account_id", "ALL").maybeSingle(),
  ]);
  exigir(pos.error);
  exigir(res.error);
  if (!cot) return null;
  const v = revalue((pos.data as Position[]) ?? [], cot.payload, (res.data?.cash_eur as number | null) ?? null);
  if (!v.applied || v.totalEur == null || v.dayEur == null) return null;
  const s = cot.sp500;
  const hoy = Math.floor(ahora / 86_400);
  const spHoy = s?.regularMarketPrice && s.chartPreviousClose && Math.floor((s.regularMarketTime ?? 0) / 86_400) === hoy;
  return {
    positions: v.positions,
    quotes: cot.payload,
    totalEur: v.totalEur,
    dayEur: v.dayEur,
    dayPct: cambioDelDia(v.totalEur, v.dayEur).pct,
    sp500: spHoy ? ((s.regularMarketPrice as number) / (s.chartPreviousClose as number) - 1) * 100 : null,
  };
}

const FORMATO = {
  pct: (n: number) => signedPct(n),
  eur: (n: number) => eurSinTapar(n, { decimals: 0 }),
  signedEur: (n: number) => `${n >= 0 ? "+" : "−"}${eurSinTapar(Math.abs(n))}`,
  nombre: (p: { ticker: string; description?: string | null }) => nombreCorto(p.description) || p.ticker,
};

async function vigilarA(admin: Admin, userId: string, ahora: number): Promise<number> {
  const { ajustes, tz, desde } = await leerAjustes(admin, userId);
  if (!enHorario(ahora, tz)) return 0;
  const hoyISO = new Date(ahora * 1000).toISOString().slice(0, 10);
  const laborable = ![0, 6].includes(new Date(ahora * 1000).getUTCDay());
  const [mercado, max, divs, bueno, ultimo, env] = await Promise.all([
    laborable && (ajustes.cierre || ajustes.movimientos || ajustes.hitos) ? mercadoDe(admin, userId, ahora) : null,
    admin.from("daily_series").select("value").eq("user_id", userId).eq("account_id", "ALL").eq("series", "portfolio")
      .lt("date", hoyISO).order("value", { ascending: false }).limit(1).maybeSingle(),
    admin.from("transactions").select("ticker, description, date, amount_eur").eq("user_id", userId).eq("type", "div")
      .gte("date", desde).order("date", { ascending: false }).limit(100),
    admin.from("sync_runs").select("finished_at").eq("user_id", userId).eq("status", "success")
      .order("finished_at", { ascending: false }).limit(1).maybeSingle(),
    admin.from("sync_runs").select("status, error_message").eq("user_id", userId).neq("status", "running")
      .order("started_at", { ascending: false }).limit(1).maybeSingle(),
    admin.from("avisos").select("tipo, clave, refs").eq("user_id", userId).order("created_at", { ascending: false }).limit(300),
  ]);
  for (const r of [max, divs, bueno, ultimo, env]) exigir(r.error);
  const pendiente = avisoMovimientosPendientes(ultimo.data?.error_message as string | null);
  const lista = avisosDeAhora(
    {
      ahora,
      tz,
      ajustes,
      desde,
      mercado,
      maximo: (max.data?.value as number | undefined) ?? null,
      dividendos: divs.data ?? [],
      sync: {
        ultimoBueno: (bueno.data?.finished_at as string | undefined) ?? null,
        fallando: ultimo.data?.status === "error",
        motivo: pendiente ? textoAviso({ ...pendiente, importe: null }) : null,
      },
      enviados: (env.data as { tipo: TipoAviso; clave: string; refs: string[] }[]) ?? [],
    },
    FORMATO,
  );
  let n = 0;
  for (const a of lista) if (await publicar(admin, userId, a)) n++;
  return n;
}

/** Una vuelta para quien tenga algun dispositivo. El fallo de uno no deja sin avisos a otro. */
export async function vigilar(): Promise<{ personas: number; enviados: number; fallos: number }> {
  const admin = createAdminClient();
  const { data, error } = await admin.from("aviso_dispositivos").select("user_id");
  exigir(error);
  const personas = [...new Set((data ?? []).map((d) => d.user_id as string))];
  let enviados = 0;
  let fallos = 0;
  for (const id of personas) {
    try {
      enviados += await vigilarA(admin, id, Date.now() / 1000);
    } catch (e) {
      fallos++;
      console.error(`vigilante: ${(e as Error).message}`);
    }
  }
  return { personas: personas.length, enviados, fallos };
}
