import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Movimientos escritos a mano ("Add transaction", MyInvestor).
 *
 * Esta ruta NO valida el contenido financiero: solo comprueba que lo que llega
 * tiene la forma de un movimiento y que la cuenta es de quien lo manda. Si el
 * precio de un fondo cuadra con su valor liquidativo, si la caja da el saldo de
 * la app, si la fecha es la buena... eso es logica de
 * `notebook/importadores/cola.py`, y el sync la aplica antes de calcular. Una
 * segunda copia aqui diria otra cosa el dia que una de las dos cambiara.
 *
 * Se escribe con service_role (la tabla no tiene politicas), asi que el
 * `user_id` sale SIEMPRE de la sesion y nunca del cuerpo.
 */

const OPERACIONES = new Set([
  "ingreso", "retirada", "compra", "venta", "dividendo", "interes", "comision", "impuesto",
]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
/** Tope de pendientes por persona: la cola se vacia en cada sync. */
const MAX_PENDIENTES = 20;

type Entrada = Record<string, string | number>;

function leerEntrada(raw: unknown): Entrada | string {
  if (!raw || typeof raw !== "object") return "Missing entry";
  const e = raw as Record<string, unknown>;
  const salida: Entrada = {};

  const op = typeof e.operacion === "string" ? e.operacion.toLowerCase() : "";
  if (!OPERACIONES.has(op)) return "Unknown operation";
  salida.operacion = op;

  if (typeof e.fecha !== "string" || !FECHA.test(e.fecha)) return "Date must be YYYY-MM-DD";
  salida.fecha = e.fecha;

  // Cantidades: numeros, no texto. El formulario ya convierte la coma decimal;
  // aqui llegan o bien formados o no llegan.
  for (const campo of ["importe", "unidades", "saldo"] as const) {
    const v = e[campo];
    if (v === undefined || v === null || v === "") continue;
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return `${campo} must be a positive number`;
    salida[campo] = v;
  }
  if (salida.importe === undefined) return "Amount is required";

  for (const campo of ["isin", "ticker", "nombre", "moneda"] as const) {
    const v = e[campo];
    if (v === undefined || v === null || v === "") continue;
    if (typeof v !== "string") return `${campo} must be text`;
    salida[campo] = v.trim().slice(0, 120);
  }
  return salida;
}

async function sesion() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user;
}

export async function POST(request: Request) {
  const user = await sesion();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Malformed request" }, { status: 400 });
  }

  if (typeof body.id !== "string" || !UUID.test(body.id)) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }
  if (typeof body.accountId !== "string" || !body.accountId) {
    return NextResponse.json({ error: "Missing account" }, { status: 400 });
  }
  const entrada = leerEntrada(body.entry);
  if (typeof entrada === "string") {
    return NextResponse.json({ error: entrada }, { status: 400 });
  }

  const admin = createAdminClient();

  // La cuenta tiene que ser de quien manda y de las que se apuntan a mano.
  const { data: cuenta, error: errCuenta } = await admin
    .from("imported_accounts")
    .select("account_id")
    .eq("user_id", user.id)
    .eq("account_id", body.accountId)
    .maybeSingle();
  if (errCuenta) {
    console.error(`importar cuenta: ${errCuenta.message}`);
    return NextResponse.json({ error: "Not available yet" }, { status: 503 });
  }
  if (!cuenta) {
    return NextResponse.json({ error: "This account does not take manual entries" }, { status: 403 });
  }

  const { count, error: errCuenta2 } = await admin
    .from("import_queue")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("status", "pending");
  if (errCuenta2) {
    // Lo normal aqui es la migracion 0017 sin aplicar.
    console.error(`importar cola: ${errCuenta2.message}`);
    return NextResponse.json({ error: "Not available yet" }, { status: 503 });
  }
  if ((count ?? 0) >= MAX_PENDIENTES) {
    return NextResponse.json(
      { error: "Too many entries waiting. Sync first." },
      { status: 429 },
    );
  }

  const { error } = await admin.from("import_queue").insert({
    id: body.id,
    user_id: user.id,
    account_id: body.accountId,
    entry: entrada,
  });
  // 23505: el mismo id otra vez (doble toque, reintento de red). Ya esta.
  if (error && error.code !== "23505") {
    console.error(`importar insert: ${error.message}`);
    return NextResponse.json({ error: "We could not save that. Try again." }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}

/** Lo ultimo que se ha apuntado en una cuenta y que ha pasado con ello. */
export async function GET(request: Request) {
  const user = await sesion();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const accountId = new URL(request.url).searchParams.get("accountId");
  if (!accountId) return NextResponse.json({ error: "Missing account" }, { status: 400 });

  const { data, error } = await createAdminClient()
    .from("import_queue")
    .select("id, entry, status, reason, notice, created_at")
    .eq("user_id", user.id)
    .eq("account_id", accountId)
    .order("created_at", { ascending: false })
    .limit(8);
  if (error) {
    // Sin la tabla no hay nada que ensenar, y no es un error para quien mira.
    return NextResponse.json({ items: [] });
  }
  return NextResponse.json({ items: data });
}
