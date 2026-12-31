import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { cargarVelas } from "@/lib/velas-server";

/**
 * Las velas de hoy de las posiciones abiertas, para dibujar el 1D.
 *
 * Misma idea que /api/quotes: no se calcula nada. Va aparte porque aquella
 * contesta cada 5 segundos y estas velas pesan unos cientos de numeros por
 * posicion; una vela de 5 minutos no cambia cada 5 segundos, asi que se piden cada
 * minuto. La implementacion es `cargarVelas` (lib/velas-server.ts), la misma que
 * usa la carga de la pagina.
 */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const r = await cargarVelas(supabase, user.id);
  if (r.estado === "vacio") return new NextResponse(null, { status: 204 });
  if (r.estado === "incompleto") {
    return NextResponse.json(
      { error: "Incomplete bars" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  return NextResponse.json(r.payload, { headers: { "Cache-Control": "no-store" } });
}
