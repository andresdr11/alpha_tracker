# Security

## Reporting a vulnerability

Please **do not open a public issue** for a security problem.

Use GitHub's private reporting: the **Security** tab of this repository →
**Report a vulnerability**. Include what you found, how to reproduce it and what
an attacker would gain.

This is a personal project maintained on a best-effort basis: expect an
acknowledgement within about a week, not a service-level agreement.

## What is in scope

This application holds financial data and a broker connection per user, so the
interesting areas are:

- **Row Level Security** on every table (`supabase/migrations/`): any way for one
  user to read or write another user's rows.
- **`broker_connections`**: the SnapTrade credential of each user. It has RLS
  enabled and **no policy on purpose**, so only the server (service role) can
  read it. Anything that exposes it to a browser session is a vulnerability.
- Any route under `src/app/api/` that acts without checking the session, or that
  acts on a user other than the one in the session.
- Secrets reaching the client bundle (`SUPABASE_SERVICE_ROLE_KEY`,
  `SNAPTRADE_CONSUMER_KEY`, `GITHUB_TOKEN`).
- The sync pipeline writing one user's data under another user's id.

Out of scope: findings that need a compromised machine or an already-leaked key,
and weaknesses in Supabase, Vercel, GitHub or SnapTrade themselves (report those
to them).

## If you run your own copy

- Keep your repository **private**. The sync workflow refuses to run in a public
  one because its logs and artifacts contain your portfolio.
- **Disable sign-ups** in Supabase (Authentication). The app only checks that a
  user is logged in; with open sign-ups, a stranger could create an account and
  connect a broker through *your* SnapTrade keys, at your cost.
- `SUPABASE_SERVICE_ROLE_KEY` bypasses RLS. It belongs in Vercel's server
  environment and in GitHub Actions secrets, never in `NEXT_PUBLIC_*` variables.
- Give the `GITHUB_TOKEN` of the *Sync now* button the minimum: a fine-grained
  token for this one repository with **Actions: Read and write** only.
