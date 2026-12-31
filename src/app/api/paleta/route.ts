import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import type { PaletaDatos } from "@/lib/paleta-datos";

/**
 * Lo que la paleta de comandos (Ctrl+K) puede buscar: las carteras y las
 * posiciones. Existe porque la paleta vive en el layout y se abre desde CUALQUIER
 * pagina; la ficha de una posicion solo conoce SU posicion, asi que no puede
 * ofrecer las demas. Una sola fuente para todas las paginas.
 *
 * No calcula nada ni lleva cifras: ni valores ni pesos. Lo que sale de aqui es
 * del ultimo sync, y ponerlo en una lista junto a unos KPI en vivo seria un
 * segundo reloj. Solo nombres, tickers y logos.
 *
 * Lleva las posiciones de la vista agregada (todas las abiertas, una vez cada
 * una); la ficha de una que la cartera mirada no tenga cae sola a la agregada.
 */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const [cuentas, posiciones, logos] = await Promise.all([
    supabase
      .from("accounts")
      .select("account_id, broker, display_name, is_aggregate, stale_reason, sort_order")
      .eq("user_id", user.id)
      .order("sort_order"),
    supabase
      .from("positions")
      .select("ticker, description, kind")
      .eq("user_id", user.id)
      .eq("account_id", "ALL")
      .order("weight_pct", { ascending: false }),
    supabase.from("instrument_logos").select("ticker, logo").eq("user_id", user.id),
  ]);
  if (cuentas.error || posiciones.error) {
    return NextResponse.json({ error: "Could not load" }, { status: 500 });
  }

  // Un fallo de los logos no tumba la paleta: salen con iniciales.
  const logoDe = new Map(
    ((logos.data as { ticker: string; logo: string | null }[] | null) ?? []).map((l) => [l.ticker, l.logo]),
  );
  const payload: PaletaDatos = {
    cuentas: (cuentas.data as PaletaDatos["cuentas"]) ?? [],
    posiciones: ((posiciones.data as { ticker: string; description: string | null; kind: string | null }[]) ?? []).map(
      (p) => ({
        ticker: p.ticker,
        descripcion: p.description,
        tipo: p.kind ?? null,
        logo: logoDe.get(p.ticker) ?? null,
      }),
    ),
  };
  return NextResponse.json(payload);
}
