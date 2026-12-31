import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { connectionPortalUrl, ensureBrokerUser } from "@/lib/snaptrade";

/**
 * Starts "connect your broker" for whoever is signed in.
 *
 * The difference with /api/reconnect is who it is for: that one revives a
 * connection that already exists, this one is the front door — it registers
 * the person with SnapTrade the first time and then hands them the portal.
 * Same journey, two moments.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  try {
    // Whose portal this is comes from the session. Never from the environment:
    // that is what made every link belong to the same person.
    const { userId, userSecret } = await ensureBrokerUser(user.id);
    const origin = new URL(request.url).origin;
    const url = await connectionPortalUrl({
      userId,
      userSecret,
      // Comes back flagged so the app knows to pull their data straight away
      // instead of leaving them on an empty screen after connecting.
      customRedirect: `${origin}/?connected=1`,
    });
    return NextResponse.json({ url });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Could not start the connection";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
