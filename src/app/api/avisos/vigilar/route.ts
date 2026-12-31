import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { secretoVigilante, SinMontar, vigilar } from "@/lib/avisos-server";

export const maxDuration = 60;

const huella = (s: string) => createHash("sha256").update(s).digest();

/**
 * La vuelta del vigilante. La llama el reloj de la base de datos (pg_cron, migracion
 * 0018), sin sesion: se identifica con un secreto que solo esta en `avisos_config`.
 */
export async function POST(request: Request) {
  try {
    const secreto = await secretoVigilante();
    const dado = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
    if (!secreto || !timingSafeEqual(huella(dado), huella(secreto))) {
      return NextResponse.json({ error: "Not authorized" }, { status: 401 });
    }
    const r = await vigilar();
    return NextResponse.json(r, { status: r.fallos ? 500 : 200 });
  } catch (e) {
    if (e instanceof SinMontar) return NextResponse.json({ error: "Not set up" }, { status: 503 });
    console.error(`vigilante: ${(e as Error).message}`);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
