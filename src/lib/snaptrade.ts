import { createHmac } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Minimal SnapTrade client: just enough to mint a connection-portal link.
 *
 * The pipeline talks to SnapTrade from Python. This exists so the app can
 * offer a "Reconnect DEGIRO" button, because the session DEGIRO issues expires
 * and only a human going through their login can renew it — the least we can
 * do is make that one click instead of a terminal.
 *
 * Requests are signed with HMAC-SHA256 over a canonical JSON of
 * {content, path, query}: compact separators, keys sorted. Byte-for-byte the
 * same shape the Python SDK builds, and verified against it.
 */

const BASE = "https://api.snaptrade.com/api/v1";
const LOGIN_PATH = "/api/v1/snapTrade/login";

/** JSON.stringify with sorted keys and no spaces — Python's json.dumps(sort_keys=True, separators=(",",":")). */
function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const entries = Object.keys(value as Record<string, unknown>)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`);
  return `{${entries.join(",")}}`;
}

export function sign(consumerKey: string, content: unknown, path: string, query: string): string {
  const payload = canonical({ content, path, query });
  return createHmac("sha256", consumerKey).update(payload).digest("base64");
}

/**
 * The user's identity at SnapTrade, from `broker_connections`.
 *
 * It used to be two env vars, which is why only one person could ever use
 * this deployment. The table is unreadable from the browser (RLS with no
 * policy, migration 0013), so this runs server-side with the service role.
 */
export async function brokerCredential(
  userId: string,
): Promise<{ userId: string; userSecret: string }> {
  const sb = createAdminClient();
  const { data, error } = await sb
    .from("broker_connections")
    .select("snaptrade_user_id, snaptrade_user_secret, status")
    .eq("user_id", userId)
    .eq("broker", "snaptrade")
    .maybeSingle();
  if (error) throw new Error(`Could not read the broker credential: ${error.message}`);
  if (!data) throw new Error("No broker connected for this user");
  if (data.status !== "active") throw new Error(`The broker connection is ${data.status}`);
  return { userId: data.snaptrade_user_id, userSecret: data.snaptrade_user_secret };
}

/**
 * Registers this app user with SnapTrade and stores the credential it hands
 * back, so the same person keeps the same identity across brokers.
 *
 * This is the step that only a commercial SnapTrade account can take. On the
 * Personal plan the call is refused, and the message says so instead of
 * failing with something the reader has to decode.
 */
export async function registerBrokerUser(
  appUserId: string,
): Promise<{ userId: string; userSecret: string }> {
  const clientId = process.env.SNAPTRADE_CLIENT_ID;
  const consumerKey = process.env.SNAPTRADE_CONSUMER_KEY;
  if (!clientId || !consumerKey) {
    throw new Error("SnapTrade is not configured on this deployment");
  }

  const path = "/api/v1/snapTrade/registerUser";
  const query = new URLSearchParams({
    clientId,
    timestamp: String(Math.floor(Date.now() / 1000)),
  }).toString();
  const content = { userId: appUserId };

  const res = await fetch(`${BASE}/snapTrade/registerUser?${query}`, {
    method: "POST",
    headers: {
      Signature: sign(consumerKey, content, path, query),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(content),
  });

  const text = await res.text();
  if (!res.ok) {
    // Whatever went wrong, the person on the other side gets a sentence, not
    // a provider's JSON. The detail goes to the server log, where whoever can
    // act on it will actually look — this exact call answers 400 with a body
    // explaining that personal keys cannot register users, which is true and
    // completely unreadable to someone who just clicked a button.
    console.error(`SnapTrade registerUser ${res.status}: ${text.slice(0, 400)}`);
    if (/personal/i.test(text)) {
      throw new Error(
        "This copy of Alpha Tracker cannot add new people yet — it is running " +
          "on broker keys that only cover its owner. Ask whoever invited you.",
      );
    }
    throw new Error(
      "We could not set up your broker connection just now. Try again in a " +
        "minute; nothing was saved.",
    );
  }

  // SnapTrade hands errors back as data instead of raising, so check the
  // shape rather than trusting the status — it has bitten this project before.
  const data = JSON.parse(text) as { userId?: string; userSecret?: string };
  if (!data.userId || !data.userSecret) {
    throw new Error(`SnapTrade returned no credential: ${text.slice(0, 200)}`);
  }

  const sb = createAdminClient();
  const { error } = await sb.from("broker_connections").upsert(
    {
      user_id: appUserId,
      broker: "snaptrade",
      snaptrade_user_id: data.userId,
      snaptrade_user_secret: data.userSecret,
      status: "active",
    },
    { onConflict: "user_id,broker" },
  );
  if (error) throw new Error(`Could not store the broker credential: ${error.message}`);

  return { userId: data.userId, userSecret: data.userSecret };
}

/**
 * The credential for this user, registering them the first time round.
 *
 * Signing up and reconnecting are the same journey seen at two moments, so
 * they share one entry point: whoever asks for a portal gets an identity,
 * whether or not they already had one.
 */
export async function ensureBrokerUser(
  appUserId: string,
): Promise<{ userId: string; userSecret: string; isNew: boolean }> {
  try {
    return { ...(await brokerCredential(appUserId)), isNew: false };
  } catch {
    return { ...(await registerBrokerUser(appUserId)), isNew: true };
  }
}

export type PortalLinkOptions = {
  /** Whose portal this is. Never inferred from the environment. */
  userId: string;
  userSecret: string;
  /** Existing connection id — reconnects it instead of creating a second one. */
  reconnect?: string;
  /** Where SnapTrade sends the browser once the broker login is done. */
  customRedirect?: string;
  broker?: string;
};

/**
 * Returns the URL of SnapTrade's connection portal. Short-lived, single use:
 * mint it on demand, never store it.
 */
export async function connectionPortalUrl(opts: PortalLinkOptions): Promise<string> {
  // These two are the APPLICATION's credentials with SnapTrade, not anyone's
  // personal ones, so they stay in the environment. The user's identity
  // arrives as an argument.
  const clientId = process.env.SNAPTRADE_CLIENT_ID;
  const consumerKey = process.env.SNAPTRADE_CONSUMER_KEY;
  const { userId, userSecret } = opts;

  if (!clientId || !consumerKey) {
    throw new Error("SnapTrade is not configured on this deployment");
  }

  // Order matters: the signature covers this exact query string.
  const query = new URLSearchParams({
    userId,
    userSecret,
    clientId,
    timestamp: String(Math.floor(Date.now() / 1000)),
  }).toString();

  const body: Record<string, string> = {};
  if (opts.broker) body.broker = opts.broker;
  if (opts.customRedirect) body.customRedirect = opts.customRedirect;
  if (opts.reconnect) body.reconnect = opts.reconnect;
  const content = Object.keys(body).length > 0 ? body : null;

  const res = await fetch(`${BASE}/snapTrade/login?${query}`, {
    method: "POST",
    headers: {
      Signature: sign(consumerKey, content, LOGIN_PATH, query),
      "Content-Type": "application/json",
    },
    body: content === null ? undefined : JSON.stringify(content),
  });

  const text = await res.text();
  if (!res.ok) {
    console.error(`SnapTrade login ${res.status}: ${text.slice(0, 400)}`);
    throw new Error(
      "We could not open your broker's login page. Try again in a minute.",
    );
  }

  // SnapTrade answers {redirectURI, sessionId}. It does NOT raise on errors —
  // it hands the error body back as if it were data, which has bitten this
  // project before, so check the shape rather than trusting the status.
  const data = JSON.parse(text) as { redirectURI?: string };
  if (!data.redirectURI) throw new Error(`SnapTrade returned no link: ${text.slice(0, 200)}`);
  return data.redirectURI;
}
