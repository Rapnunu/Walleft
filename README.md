# Walleft

**Know what you can safely spend today, and what next week looks like.**

Walleft is a budget and forecast app for phone and computer, made for people on an allowance, a salary or freelance pay in the Philippines. It keeps cash, e-wallet and bank balances in one place, plans income and bills ahead, and shows one number: **safe to spend today**.

Live: <https://walleft.vercel.app>

## Features

| | |
|---|---|
| **Safe to spend today** | A daily limit that keeps a buffer for your needs and stretches your money to your next income |
| **Forecast** | Your balance 7, 14 or 30 days ahead, with planned income and bills |
| **Accounts** | Cash, GCash, Maya, banks and savings, in pesos or other currencies with live exchange rates |
| **Plans** | Repeating income and bills: weekly, every 2 weeks, the 15th and 30th, or monthly |
| **Dashboard** | Spending by day, needs vs wants vs savings, budgets by category |
| **Smart tips** | Warnings before you run short, bills your account can't cover, overspending |
| **Sync** | Optional account to keep phone and computer the same (version 2) |
| **Privacy** | PIN lock, hide balances, works offline, no bank logins, never asks for OTPs |
| **Sample data** | Explore the app with made-up entries, kept apart from real ones |

**How safe to spend works:** (lowest balance before your next income − buffer) ÷ days until then. Savings accounts are left out. Spending today lowers today's figure; anything unspent rolls into tomorrow.

## How it's built

- **App:** React 19, TypeScript, Vite, Tailwind CSS. Installable PWA that works offline.
- **On-device storage:** IndexedDB (Dexie). Entries live on the device first; the app works without an account.
- **Accounts and sync:** Neon Auth (Better Auth) for sign-in, and the Neon Data API over Postgres. Row-level security means each person can only read and change their own rows.
- **Hosting:** Vercel. Pushing to `main` deploys. The build applies database migrations first.

```
src/
  screens/        Home, Dashboard, Plan, Accounts, History, Settings, Onboarding, Lock
  components/     Shared UI, sheets, charts, account and sign-in screens
  lib/            Money, dates, forecast, safe to spend, tips, sample data (with tests)
  cloud/          Sign-in, device sync and linking (with tests)
api/              delete-account: server step that removes a login
db/migrations/    Database tables and row-level security
db/test/          Checks that one user can never see another's data
scripts/          Migrations during deploy, icon generation
```

## Development

```bash
npm install
npm run dev        # local dev server (accounts are off locally)
npm test           # unit and scenario tests
npm run typecheck
npm run lint
npm run build
```

Configuration comes from Vercel environment variables; see [.env.example](.env.example) for the names. No secret is stored in this repository.

## Checks on every push

- Lint, type check, unit tests and a production build
- `npm audit`, failing on high or critical issues
- Database security: 14 checks that users can't read, change or delete each other's data
- Secret scan of the whole Git history

Security details: [SECURITY.md](SECURITY.md).
