import { NextResponse } from "next/server";
import { conSesion } from "@/lib/avisos-ruta";
import { altaDispositivo, bajaDispositivo, dispositivoValido, zonaValida } from "@/lib/avisos-server";

export const POST = conSesion(async (userId, cuerpo) => {
  const d = dispositivoValido(cuerpo.suscripcion);
  if (!d) return NextResponse.json({ error: "Unknown device" }, { status: 400 });
  await altaDispositivo(userId, d, zonaValida(cuerpo.tz));
  return NextResponse.json({ ok: true });
});

export const DELETE = conSesion(async (userId, cuerpo) => {
  if (typeof cuerpo.endpoint !== "string") return NextResponse.json({ error: "Unknown device" }, { status: 400 });
  await bajaDispositivo(userId, cuerpo.endpoint);
  return NextResponse.json({ ok: true });
});
