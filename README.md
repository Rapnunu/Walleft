<div align="center">

<img src="docs/logo.svg" width="72" height="72" alt="Walleft logo" />

# Walleft

**Know what you can safely spend today, and what next week looks like.**

A budget and forecast app for phone and computer, made for people living on an allowance, a salary or freelance pay in the Philippines.

[Open Walleft](https://walleft.vercel.app) · [Security](SECURITY.md)

<br />

<img src="docs/screenshots/desktop-home.png" alt="Walleft home on a computer: safe to spend today, forecast and upcoming income and bills" width="100%" />

</div>

<br />

<table>
  <tr>
    <td align="center" width="25%"><img src="docs/screenshots/phone-home.png" alt="Home on a phone" /><br /><sub><b>Safe to spend today</b></sub></td>
    <td align="center" width="25%"><img src="docs/screenshots/phone-add.png" alt="Adding an expense" /><br /><sub><b>Add in seconds</b></sub></td>
    <td align="center" width="25%"><img src="docs/screenshots/phone-accounts.png" alt="Accounts in pesos and dollars" /><br /><sub><b>Every account, one total</b></sub></td>
    <td align="center" width="25%"><img src="docs/screenshots/phone-dashboard.png" alt="Dashboard" /><br /><sub><b>Where it went</b></sub></td>
  </tr>
</table>

<sub>Screenshots use Walleft's built-in sample data. None of it is real.</sub>

## Why Walleft

Most budget apps tell you what you already spent. Walleft looks ahead. It adds up your cash, e-wallets and bank accounts, subtracts the bills coming before your next allowance or payday, keeps a buffer for your needs, and gives you one number: how much you can spend **today** without running short.

## Features

| Feature | What it does |
|---|---|
| **Safe to spend today** | A daily limit that keeps a buffer for your needs and stretches your money to your next income. Savings accounts are left alone. |
| **Forecast** | Your balance 7, 14 or 30 days ahead, with planned income and bills. |
| **Accounts** | Cash, GCash, Maya, banks and savings, in pesos or other currencies with live exchange rates. |
| **Plans** | Repeating income and bills: weekly, every 2 weeks, the 15th and 30th, or monthly. Mark income as sure, likely or maybe. |
| **Dashboard** | Spending by day, needs vs wants vs savings, and monthly budgets by category. |
| **Smart tips** | Warnings before you run short, bills an account can't cover, and budgets close to the limit, each with a one-tap fix. |
| **Sync** | An optional account keeps your phone and computer the same. Entries already on your device move into it. |
| **Privacy** | PIN lock, hide balances, works offline. Never asks for bank logins, OTPs or PINs. |
| **Sample data** | Explore the app with made-up entries, kept apart from your own. |

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/desktop-dashboard.png" alt="Dashboard on a computer" /></td>
    <td width="50%"><img src="docs/screenshots/desktop-plan.png" alt="Plan on a computer" /></td>
  </tr>
</table>

### How safe to spend works

```
safe to spend today = (lowest balance before your next income − buffer) ÷ days until then
```

The buffer is a week of your usual spending on needs, worked out from your own history. Spending today lowers today's figure; anything you don't spend rolls into tomorrow.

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
docs/             Logo and screenshots for this page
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
- CodeQL code scanning

Security details: [SECURITY.md](SECURITY.md).

## License

Copyright © 2026 Rapnunu. All rights reserved. The code is public to read, but not licensed for reuse. See [LICENSE](LICENSE).
