import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getIndices } from "@/lib/data";

/**
 * El historico de los indices de comparacion, tal cual lo dejo el sync. La pagina lo
 * pide cuando ya ha pintado (`useIndicesGuardados`). `/api/indices` es otra cosa: las
 * ultimas sesiones de Yahoo, para ponerlo al dia.
 */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  try {
    return NextResponse.json(await getIndices(supabase, user.id), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json({ error: "Indices unavailable" }, { status: 503 });
  }
}
