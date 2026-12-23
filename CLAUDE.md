# Walleft

@docs/BRIEF.md

## Working here

- Run `npm test`, `npm run typecheck` and `npm run lint` before pushing. Merging to `main` puts it on the live app.
- Amounts are whole centavos. Dates are local `YYYY-MM-DD` strings.
- Calculations are pure functions in `src/lib`; writes go through `src/actions.ts`.
- This repository is public. Never commit real entries, names or keys.
