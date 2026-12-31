# Alpha Tracker

[![CI](https://github.com/andresdr11/alpha_tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/andresdr11/alpha_tracker/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**A self-hosted portfolio tracker for European retail investors.** It reads your
real positions and transactions, and computes the numbers brokers' own apps
tend to skip: time-weighted return, P&L split into realized / unrealized /
dividends, daily FX-aware valuation, and return attribution per position.

> 🇪🇸 [Léeme en español](README.es.md)

<p align="center">
  <img src="docs/img/mobile.png" alt="The phone view: portfolio value, time-weighted return against the S&amp;P 500, and one position" width="100%">
</p>

<p align="center">
  <img src="docs/img/desktop.png" alt="Desktop overview: value chart and distribution by position" width="49%">
  <img src="docs/img/desktop-performance.png" alt="Desktop performance: profit, return against an index and risk statistics" width="49%">
</p>

<sub>Demo portfolio with invented transactions, real market prices.</sub>

```
broker ──SnapTrade──▶ Python notebook (the calculation engine) ──JSON──▶ Supabase ──▶ Next.js app
MyInvestor ──ledger file──┘                                              (storage)     (read-only UI)
```

You run it yourself, on free tiers, with **your own** keys. Nobody else ever
sees your data, and there is no hosted service behind this repository.

## What you get

- **Honest numbers.** P&L, TWR, FX history, dividends and attribution are
  computed in one place (`notebook/motor.py`), covered by tests, and were
  validated figure by figure against the broker's own statements.
- **One number, everywhere.** The headline value, the chart and the table are
  derived from a single source, so they never disagree by a few cents.
- **Live prices while markets are open** (pre-market and after-hours included),
  without becoming a second calculation engine.
- **Several accounts, one view**, with distribution by position, sector and
  type (stocks / funds / cash).
- **Position pages** with full price history, your average price, and your
  trades on the chart.
- **Performance and income**: returns by year and month, comparison against
  indices, dividend history.
- **Installable on your phone** (PWA), with a dedicated mobile layout.
- **Private mode**: one tap hides every amount and title, for when someone is looking.
- **Spanish tax estimate** (IRPF): FIFO per ISIN across brokers, the two-month
  repurchase rule and what selling would do. An estimate, not tax advice. Optional:
  `TAX_COUNTRY=none` hides it.
- **Optional phone notifications** (iOS 16.4+, app added to the Home Screen): day
  close, big moves, milestones, dividends and a failing sync. Off until you set it up.
- **Fails loudly instead of showing wrong numbers.** If a connection silently
  dies or the rebuilt value drifts more than 1% from the broker's, the sync stops
  and says why. See [`docs/decisions/0007`](docs/decisions/0007-guardarrailes-contra-fallos-silenciosos.md).

## Supported brokers

| Broker | How it connects | History | Notes |
|---|---|---|---|
| **DEGIRO** | [SnapTrade](https://snaptrade.com) | Full | Positions and cash are immediate; **transactions arrive with a 1–2 day lag**. |
| **Interactive Brokers** | SnapTrade (Flex Query) | Full, if the Flex Query includes *Statement of Funds* | Daily batch, not intraday. The Flex Web Service token must be set to expire in 1 year, not the 6-hour default. |
| **MyInvestor** | A ledger CSV, or the *Add transaction* form in the app | As complete as your ledger | No API exists. Balance checks (`control` lines) catch a forgotten movement. |
| *Others* | Write an importer from a template | — | [`docs/anadir-un-broker.md`](docs/anadir-un-broker.md). The engine does not need to change. |

The base currency is the euro. Positions and cash in other currencies are converted
day by day, and London prices in pence are handled.

SnapTrade supports many more brokers than the ones listed; they are untested
here. Capabilities per broker live in [`notebook/brokers.py`](notebook/brokers.py).

## Run your own copy

About 20 minutes in the browser, nothing to install:

1. Copy this project into a **private GitHub repository**.
2. Paste one SQL file into **Supabase**.
3. Copy five keys into **GitHub** and **Vercel**.
4. Connect your broker through **SnapTrade**.

👉 **[`docs/self-hosting.md`](docs/self-hosting.md)** walks through it, step by step.

> ⚠️ **Use a private repository.** Do not fork this into a public repo. The sync
> job runs in GitHub Actions and publishes run logs and artifacts; on a public
> repository those would expose your portfolio. The workflow refuses to run
> from a public repository.

## How it is built

| | |
|---|---|
| Engine | Python: `notebook/analytics.ipynb` orchestrates (run as plain Python, no Jupyter needed), `notebook/motor.py` holds the formulas |
| Storage | Supabase (Postgres + Row Level Security) |
| App | Next.js, React, Tailwind. Charts are hand-written SVG |
| Sync | GitHub Actions, every 6 hours and on demand |
| Prices | Yahoo Finance (see the disclaimer below) |

Why the engine is a notebook and not TypeScript or SQL:
[`docs/decisions/0001`](docs/decisions/0001-notebook-como-motor-de-calculo.md).
The full picture is in [`docs/architecture.md`](docs/architecture.md).

## Development

```bash
npm ci
npm test                                                 # frontend logic
npx tsc --noEmit && npx eslint src                       # types and lint
python -m unittest discover -s notebook -p "test_*.py"   # engine and adapters
```

Read [`CONTRIBUTING.md`](CONTRIBUTING.md) first; the rules on where a formula
may live are not negotiable. `CLAUDE.md` / `AGENTS.md` carry the same rules in
the form an AI coding agent reads.

## Disclaimer

- **This is not financial, tax or investment advice.** It is a bookkeeping tool.
  Numbers can be wrong: connections lag, prices are delayed, and instruments get
  mis-classified. Check them against your broker before you act on them.
- **Market data comes from Yahoo Finance through unofficial endpoints.** Yahoo
  offers no public API, and its terms restrict commercial use and
  redistribution. This project is meant for **personal use, on your own data**.
  If you build something commercial from it, replace the price source with a
  licensed provider first.
- **Read-only.** The app never places orders and never holds your broker
  password. SnapTrade holds the broker connection.
- Broker names and logos belong to their owners and are used only to identify the
  broker. This project is not affiliated with or endorsed by any of them,
  nor by SnapTrade, Supabase, Vercel or Yahoo.

## Language

The interface is in English. Most of the documentation and code comments are in
Spanish for now; translating them is a good first contribution.

## License

[MIT](LICENSE). Use it, change it and share it, for anything, as long as the
copyright notice stays. It comes with no warranty: it is a personal tool, not
financial advice.
