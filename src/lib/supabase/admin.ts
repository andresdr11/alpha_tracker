import { createClient } from "@supabase/supabase-js";

/**
 * Server-only Supabase client using the service role key.
 *
 * TEMPORARY: while auth (paso 5) is not built, the dashboard reads data for a
 * single known user (SYNC_USER_ID). Once real auth lands, reads move to an
 * RLS-scoped client keyed to the logged-in session and this file is used only
 * for privileged server actions (the sync trigger).
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Missing Supabase env vars");
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** The user whose portfolio the dashboard shows. Swapped for the auth session in paso 5. */
export function currentUserId(): string {
  const id = process.env.SYNC_USER_ID;
  if (!id) throw new Error("Missing SYNC_USER_ID");
  return id;
}
