import { NextResponse } from "next/server";
import { conSesion } from "@/lib/avisos-ruta";
import { enviarPrueba } from "@/lib/avisos-server";

export const POST = conSesion(async (userId) => {
  const llegaron = await enviarPrueba(userId);
  return llegaron
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ error: "Not delivered. Turn notifications off and on again." }, { status: 502 });
});
