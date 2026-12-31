import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const MAX = 2000;

/**
 * Where "this doesn't add up" goes.
 *
 * The message is what the person types; everything else the app fills in
 * by itself, because the three things needed to reproduce a wrong figure —
 * which account was selected, which section, and when it last synced — are
 * exactly the three nobody thinks to mention.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Malformed request" }, { status: 400 });
  }

  const mensaje = typeof body.mensaje === "string" ? body.mensaje.trim() : "";
  if (!mensaje) {
    return NextResponse.json({ error: "Tell us what happened" }, { status: 400 });
  }

  const texto = (v: unknown) => (typeof v === "string" ? v.slice(0, 200) : null);

  // Sin service role a propósito: se escribe COMO la persona, así RLS es
  // quien garantiza que nadie firme un aviso en nombre de otro.
  const { error } = await supabase.from("feedback").insert({
    user_id: user.id,
    mensaje: mensaje.slice(0, MAX),
    seccion: texto(body.seccion),
    account_id: texto(body.accountId),
    viewport: texto(body.viewport),
    last_sync: typeof body.lastSync === "string" ? body.lastSync : null,
    user_agent: request.headers.get("user-agent")?.slice(0, 200) ?? null,
  });

  if (error) {
    console.error(`feedback insert: ${error.message}`);
    return NextResponse.json(
      { error: "We could not send that. Try again in a minute." },
      { status: 502 },
    );
  }

  return NextResponse.json({ ok: true });
}
