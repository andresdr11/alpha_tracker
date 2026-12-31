import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { SinMontar } from "@/lib/avisos-server";

type Cuerpo = Record<string, unknown>;

/**
 * Las rutas de avisos que llama la app: comprueban la sesion y leen el cuerpo. Las tablas
 * no las ve el navegador, asi que el usuario sale SIEMPRE de la sesion, nunca del cuerpo.
 */
export function conSesion(hacer: (userId: string, cuerpo: Cuerpo) => Promise<NextResponse>) {
  return async (request: Request): Promise<NextResponse> => {
    const {
      data: { user },
    } = await (await createClient()).auth.getUser();
    if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    let cuerpo: Cuerpo = {};
    if (request.method !== "GET") {
      const x = await request.json().catch(() => null);
      if (x && typeof x === "object") cuerpo = x as Cuerpo;
    }
    try {
      return await hacer(user.id, cuerpo);
    } catch (e) {
      if (e instanceof SinMontar) {
        return NextResponse.json({ error: "Not set up yet. The database step is missing." }, { status: 503 });
      }
      console.error(`avisos: ${(e as Error).message}`);
      return NextResponse.json({ error: "That did not work. Try again." }, { status: 502 });
    }
  };
}
