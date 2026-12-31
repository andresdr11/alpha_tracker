import { NextResponse } from "next/server";
import { conSesion } from "@/lib/avisos-ruta";
import { guardarAjustes, panel, zonaValida } from "@/lib/avisos-server";
import { limpiarAjustes } from "@/lib/avisos";

/** Los ajustes, los ultimos avisos y la clave con la que el movil se suscribe. */
export const GET = conSesion(async (userId) => NextResponse.json(await panel(userId), { headers: { "Cache-Control": "no-store" } }));

export const PUT = conSesion(async (userId, cuerpo) => {
  const ajustes = limpiarAjustes(cuerpo.ajustes);
  await guardarAjustes(userId, ajustes, zonaValida(cuerpo.tz));
  return NextResponse.json({ ajustes });
});
