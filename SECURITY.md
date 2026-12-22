# Security

## Reporting a problem

Please don't open a public issue for a security problem. Email the owner of this repository instead, and allow time for a fix before sharing details.

## How Walleft protects money data

- **Collects little.** Only account nicknames, balances, entries and notes the user types. Walleft never asks for or stores bank account numbers, card numbers, e-wallet logins, OTPs, PINs or MPINs, and never connects to real bank or e-wallet accounts.
- **Stays on the device (version 1).** All data lives in the browser's IndexedDB on the user's device. Nothing is sent to a server. The only network calls are to public exchange-rate APIs (Frankfurter, ExchangeRate-API), which receive no user data.
- **App lock.** An optional 4–8 digit PIN, stored only as a salted PBKDF2-SHA256 hash (310,000 iterations), with an increasing wait after 5 wrong tries and auto-lock after time in the background. The PIN keeps out someone holding an unlocked phone; it does not encrypt the data on disk.
- **Hide balances** mode for public places; amounts never appear on the lock screen.
- **Strict headers** (see `vercel.json`): a content security policy that only allows the app's own scripts and the two rate APIs, HSTS, no framing, no referrer, and a permissions policy that turns off camera, microphone and location.
- **Backups** are validated before import, and CSV exports neutralise spreadsheet formulas.

## Repository rules

- No secrets in the code. `.env` files are ignored; version 2 secrets live only in Vercel's encrypted environment variables. Version 1 needs none.
- Secret scanning with push protection, Dependabot alerts and updates, and CodeQL code scanning are turned on.
- CI runs lint, type checks, tests, a build and `npm audit --audit-level=high` on every push and pull request.
- `main` is protected: changes go in through pull requests with passing checks.

## Version 2 (sign-in and sync)

- **Each person sees only their own entries.** Synced entries live in one Neon Postgres table with row-level security forced on: every read and write is limited to rows whose `user_id` matches the signed-in user's token. Signed-out requests get nothing. `db/test/rls.check.mjs` checks this in CI (14 checks), and it was also checked on the live site.
- **No secrets in the browser.** The browser only knows the public addresses of Neon Auth and the Data API. The database password (`DATABASE_URL`) and the Neon API key (`NEON_API_KEY`) are Vercel secrets used only during the build and by `/api/delete-account`.
- **Trusted domains.** Neon Auth accepts sign-ins only from `https://walleft.vercel.app` and `https://wallet-ivory-theta.vercel.app`.
- **Account deletion.** Delete account asks for the password again, erases the person's synced rows, then calls `/api/delete-account`. That endpoint verifies the caller's own token against Neon Auth's public keys and deletes only that user's login, through the Neon API.
- **Per-device secrets stay on the device.** The PIN, lock and hide-balances settings are never synced.
- **Sign-out on shared devices** saves pending changes, then removes the entries from that device.
- **Sample data** uses a separate on-device database and never syncs.
- **Privacy notice** in plain language under the Philippine Data Privacy Act of 2012, shown at sign-up.
