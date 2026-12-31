## What and why

<!-- The reason, not just the diff. -->

## Checklist

- [ ] `npm test`, `npx tsc --noEmit`, `npx eslint src` and the Python tests pass
- [ ] A new financial formula lives in `notebook/motor.py` with a test (not in a cell, TypeScript or SQL)
- [ ] Figures are formatted with `src/lib/calc.ts`, two decimals at most
- [ ] No real financial data anywhere (fixtures are anonymized)
- [ ] If a number's meaning changes: before / after on anonymized data, and a note that `mode=full` is needed
