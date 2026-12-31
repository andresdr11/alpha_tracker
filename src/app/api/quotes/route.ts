import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { cargarCotizaciones } from "@/lib/quotes-server";

/**
 * Precios en vivo de las posiciones abiertas.
 *
 * El notebook sigue siendo el motor de cálculo — aquí no se calcula P&L, ni
 * TWR, ni nada histórico. Esto sólo trae el último precio y el tipo de cambio
 * para que el cliente pueda revalorar `unidades × precio` mientras el mercado
 * está abierto. Nada de esto se escribe en Supabase: es una lectura viva que
 * se descarta al cerrar la pestaña.
 *
 * Toda la lógica (Yahoo, caché, todo-o-nada) vive en `lib/quotes-server.ts`, que
 * también usa la carga de la página para el primer pintado. Esta ruta solo
 * autentica y traduce el resultado a HTTP.
 */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const r = await cargarCotizaciones(supabase, user.id);
  const sinCache = { "Cache-Control": "no-store" };
  switch (r.estado) {
    case "ok":
      return NextResponse.json(r.payload, { headers: sinCache });
    case "sin-posiciones":
      // 204: no es un error, sencillamente no hay nada en vivo que dar.
      return new NextResponse(null, { status: 204 });
    case "incompleto":
      return NextResponse.json({ error: "Incomplete quotes" }, { status: 503, headers: sinCache });
  }
}
