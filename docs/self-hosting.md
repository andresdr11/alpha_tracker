# Run your own Alpha Tracker

About 20 minutes, once. Everything happens in the browser: nothing to install.

```
GitHub (private repo) ──runs the sync every 6 h──▶ Supabase (your database)
        │                                                 ▲
        └──────────── deploys ──▶ Vercel (the app) ───────┘
SnapTrade holds the connection to your broker.
```

You need free accounts at **GitHub**, **Supabase** and **Vercel**, and one at
**SnapTrade** for DEGIRO or Interactive Brokers. Check
[SnapTrade's pricing](https://snaptrade.com/pricing) first: this project does not
control it. Only MyInvestor? Skip every SnapTrade step.

Keep a note open. You will copy five values into it:

| # | Value | You get it in |
|---|---|---|
| 1 | Project URL | step 2 |
| 2 | Publishable key | step 2 |
| 3 | Secret key | step 2 |
| 4 | SnapTrade Client ID | step 3 |
| 5 | SnapTrade Consumer Key | step 3 |

## 1. Your private copy

On the project page: **Use this template → Create a new repository → Private**.

It has to be private: the sync leaves your portfolio in its run files. In a public
repository the sync refuses to run.

## 2. The database (Supabase)

1. **New project.** Pick a region near you.
2. **SQL Editor** → paste all of [`supabase/setup.sql`](../supabase/setup.sql) → **Run**.
   Supabase may warn that the query is destructive; on a new project it is safe.
3. **Authentication → Users → Add user → Create new user**, with *Auto Confirm User*
   ticked. This is your login for the app.
4. **Authentication → Sign In / Providers**: turn off **Allow new users to sign up**.
   Otherwise a stranger could create an account in your app.
5. **Settings → API Keys**: copy the **publishable** key (2) and the **secret** key (3).
   The **Project URL** (1) is in the **Connect** dialog.

## 3. The broker connection (SnapTrade)

In the [SnapTrade dashboard](https://dashboard.snaptrade.com), copy your
**Client ID** (4) and **Consumer Key** (5).

## 4. The sync (GitHub)

In your repository: **Settings → Secrets and variables → Actions → New repository
secret**, four times:

| Secret | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | 1 |
| `SUPABASE_SERVICE_ROLE_KEY` | 3 |
| `SNAPTRADE_CLIENT_ID` | 4 |
| `SNAPTRADE_CONSUMER_KEY` | 5 |

## 5. The app (Vercel)

**Add New → Project**, import your repository, leave the build settings alone and add
these **Environment Variables** before you press **Deploy**:

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | 1 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 2 |
| `SUPABASE_SERVICE_ROLE_KEY` | 3 |
| `SNAPTRADE_CLIENT_ID` | 4 |
| `SNAPTRADE_CONSUMER_KEY` | 5 |
| `TAX_COUNTRY` | `ES` if you pay tax in Spain, `none` if not |

## 6. Connect and sync

1. Open your app, log in with the user from step 2 and press **Connect broker**. You log
   in on SnapTrade's page; this app never sees your broker password.
2. In your repository: **Actions → Daily Portfolio Sync → Run workflow**. Leave the
   options as they are.
3. A couple of minutes later the app shows your portfolio.

Done. From now on it syncs by itself every 6 hours. On the phone, open the app in the
browser and choose *Add to Home Screen*.

**Interactive Brokers** needs a *Flex Query* with the sections **Trades**, **Open
Positions** and **Statement of Funds**. Without the last one there are positions but no
history. Set the **Flex Web Service token to expire in 1 year**: with the default 6 hours
the connection looks fine and dies the next day.

---

## Optional

### The *Sync now* button

Create a [fine-grained token](https://github.com/settings/personal-access-tokens/new)
for this one repository with **Actions: Read and write**, add it in Vercel as
`GITHUB_TOKEN` and redeploy. With it, the app also starts the first sync by itself.

### Phone notifications

On an iPhone (iOS 16.4 or later) open the app from the Home Screen and turn them on. That
is all on Vercel. Hosted somewhere else, tell the database where the app is:

```sql
update avisos_config set url = 'https://YOUR-APP/api/avisos/vigilar';
```

### MyInvestor, or a broker SnapTrade does not have

It comes in from a file, and this part runs on your computer (Python 3.12+).
[`anadir-un-broker.md`](anadir-un-broker.md) explains the format.

```bash
pip install -r scripts/requirements.txt
cp .env.example .env.local      # fill in values 1 and 3
python tools/importar.py MYINVESTOR extractos/ledger.csv --cuenta "Funds" --usuario <your user id>
```

Your user id is in Supabase, *Authentication → Users*. Then run the workflow as in step 6.
Later movements can be typed in the app with **Add transaction**. Real statements go in
`extractos/`, which Git ignores.

## If something goes wrong

The app shows why a sync failed; the full log is in the **Actions** tab.

| You see | Do this |
|---|---|
| "Public repository" | Make the repository private. |
| "permission denied for table" | The database is missing its permissions: run `supabase/migrations/0020_permisos.sql`. |
| A "Supabase secrets" error | It names the secret that is missing or wrong. Fix it in step 4 and run the workflow again. |
| "Invalid API key" or "Invalid JWT" | Values 1 and 3 in GitHub, or 1, 2 and 3 in Vercel, are not from the same project. In Vercel, redeploy after changing one. |
| "No hay ninguna conexion de broker activa" | Nobody has connected a broker yet: step 6. |
| The rebuilt value deviates, or a movement is missing | On purpose: a recent deposit or trade has not reached SnapTrade yet (1 to 2 days). Wait. If it lasts longer, see [`runbook.md`](runbook.md). |
| "sin serie de precios" | Yahoo does not know that instrument under the name tried. Add the right one to `A_MANO` in `notebook/simbolos.py`. A company that no longer trades may have no prices at all: open an issue. |
| "Connection is disabled", or old holdings | Press **Reconnect** in the app. For Interactive Brokers, check the Flex token. |
| "host not found" for Supabase | The free project paused. Resume it in Supabase. |
| Sector or country "Other" | Add the instrument to `notebook/sectores.py` or `notebook/paises.py`. |

## Updating

```bash
git remote add upstream https://github.com/andresdr11/alpha_tracker.git
git fetch upstream && git merge upstream/main
```

A repository made from a template shares no history with this one: the first time, add
`--allow-unrelated-histories -X theirs` to the merge (it keeps this project's version of
every file). Then run any **new** file of
`supabase/migrations/` in the SQL Editor. `setup.sql` is only for new databases.

## Before you share a link with anyone

- [ ] The repository is private.
- [ ] Sign-ups are off in Supabase.
- [ ] The secret key is only in `SUPABASE_SERVICE_ROLE_KEY`, in GitHub and Vercel, never
      in a variable that starts with `NEXT_PUBLIC_`.
