import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { brokerCredential, connectionPortalUrl } from "@/lib/snaptrade";

/**
 * Mints a one-time SnapTrade connection-portal link for reconnecting DEGIRO.
 *
 * The session DEGIRO hands SnapTrade expires, and only a human going through
 * their login can renew it. This turns that from "open a terminal and run a
 * script" into a button.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  // Come back to the page they left, flagged so the app knows to sync.
  const origin = new URL(request.url).origin;
  const back = `${origin}/?reconnected=1`;

  try {
    // De quien es el portal lo dice la SESION, no el entorno. Antes daba igual
    // quien entrara: el enlace se firmaba siempre con la credencial escrita en
    // las variables del despliegue.
    const { userId, userSecret } = await brokerCredential(user.id);
    const url = await connectionPortalUrl({
      userId,
      userSecret,
      broker: "DEGIRO",
      customRedirect: back,
      // Revives the existing connection rather than adding a second one.
      reconnect: process.env.SNAPTRADE_CONNECTION_ID || undefined,
    });
    return NextResponse.json({ url });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Could not start reconnection";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
