"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }
    router.push("/");
    router.refresh();
  }

  return (
    <main className="grid min-h-dvh place-items-center px-5">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <span
            className="grid h-12 w-12 place-items-center rounded-xl font-display text-2xl font-700"
            style={{ background: "var(--alpha-dim)", color: "var(--alpha)" }}
          >
            α
          </span>
          <div>
            <h1 className="font-display text-2xl font-600 text-text">Alpha Tracker</h1>
            <p className="mt-1 text-[13px] text-text-dim">
              Sign in to see whether you&rsquo;re beating the market.
            </p>
          </div>
        </div>

        <form
          onSubmit={onSubmit}
          className="flex flex-col gap-3 card p-6"
        >
          <label className="flex flex-col gap-1.5">
            <span className="text-[12px] font-600 uppercase tracking-[0.1em] text-text-dim">
              Email
            </span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
              className="rounded-lg border border-border bg-bg/40 px-3 py-2.5 text-[14px] text-text placeholder:text-text-dim focus:border-border-strong focus:outline-none"
              placeholder="you@email.com"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[12px] font-600 uppercase tracking-[0.1em] text-text-dim">
              Password
            </span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
              className="rounded-lg border border-border bg-bg/40 px-3 py-2.5 text-[14px] text-text placeholder:text-text-dim focus:border-border-strong focus:outline-none"
              placeholder="••••••••"
            />
          </label>

          {error && (
            <p className="rounded-lg px-3 py-2 text-[13px]" style={{ background: "var(--neg-dim)", color: "var(--neg)" }}>
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="mt-1 rounded-lg py-2.5 text-[14px] font-600 transition-opacity disabled:opacity-60"
            style={{ background: "var(--alpha)", color: "var(--sobre-alpha, #0a0d16)" }}
          >
            {loading ? "Signing in…" : "Sign in"}
          </button>
        </form>
      </div>
    </main>
  );
}
