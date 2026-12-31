# Contributing

Thanks for looking. This is a small project with a few rules that are strict on
purpose, because the numbers it shows are someone's money.

## Before you start

- **Open an issue first** for anything bigger than a typo or a small fix, so we
  agree on the shape before you spend a weekend on it.
- **Never put real financial data in an issue or PR**: no statements, no
  screenshots with balances, no exports. Anonymize fixtures. Brokers' account
  numbers, IBANs and ISIN-level holdings of a real person do not belong here.
- By contributing you agree your work is released under the project's license
  ([MIT](LICENSE)).

## The rules that matter

1. **Formulas live in `notebook/motor.py`, with a test.** Not in a notebook
   cell, not in TypeScript, not in SQL, not in `scripts/push_to_supabase.py`.
   That adapter only moves JSON into Supabase. If you are about to write a
   financial formula anywhere else, stop: it goes in `motor.py` and
   `notebook/test_motor.py`. Background:
   [`docs/decisions/0001`](docs/decisions/0001-notebook-como-motor-de-calculo.md).
2. **Changing a formula means re-running with `mode=full`** and diffing the
   result numerically against the previous run (procedure in
   [`docs/runbook.md`](docs/runbook.md)), or history stays computed with the old one.
3. **There is one copy of the notebook**, in `notebook/`. Always write to
   `PORTFOLIO_JSON`; no absolute paths.
4. **One number, one place.** The frontend reads figures, it does not recompute
   them. Headline value, chart and table must agree to the cent; if you add a
   third place that shows the portfolio value, read it, do not calculate it.
5. **Format numbers with `src/lib/calc.ts`**, never more than two decimals.
6. **Fail loudly.** A failed sync is better than a wrong number. Do not add a
   fallback that returns a plausible default (an exchange rate of `1.0` once
   valued dollar positions at parity).
7. **No new dependencies without discussing it first.**
8. **Read [`docs/design-system.md`](docs/design-system.md)** before writing CSS or a
   new component. Charts are hand-written SVG; do not add a charting library.

## Adding a broker

Follow [`docs/anadir-un-broker.md`](docs/anadir-un-broker.md). You write an
importer and its tests; **you do not touch the engine**. Include an anonymized
fixture and compare the totals against the broker's own app before opening the PR.

## Checks

CI runs these, and so should you:

```bash
npm ci
npm test
npx tsc --noEmit
npx eslint src
python -m unittest discover -s notebook -p "test_*.py"
```

Yahoo's data is not deterministic: two identical runs minutes apart can differ by
a few euros. Measure against that before you call something a regression.

## Pull requests

Small, focused, with the reason in the description. If it changes what a number
means, say so and show before / after on anonymized data.
