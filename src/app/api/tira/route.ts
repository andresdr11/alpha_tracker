import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { cargarTira } from "@/lib/tira-server";

/**
 * Los indices de la tira de mercado (ver `lib/tira.ts`). Aqui no se calcula nada:
 * solo se trae el ultimo precio, el cierre anterior y la sesion de cada uno.
 */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const payload = await cargarTira();
  // 204 = Yahoo no contesto: el cliente se queda con lo que tenga.
  if (!payload) return new NextResponse(null, { status: 204 });
  return NextResponse.json(payload, { headers: { "Cache-Control": "no-store" } });
}
