<div align="center">

<img src="docs/logo.svg" width="72" height="72" alt="Walleft logo" />

# Walleft

**Give your money a job, protect your savings, and know the most you can spend today.**

A budget and forecast app for phone and computer, made for people living on an allowance, a salary or freelance pay in the Philippines.

[Open Walleft](https://walleft.vercel.app) · [Security](SECURITY.md)

<br />

<img src="docs/screenshots/desktop-home.png" alt="Walleft home on a computer: the most you can spend today, envelopes, forecast and upcoming income and bills" width="100%" />

</div>

<br />

<table>
  <tr>
    <td align="center" width="25%"><img src="docs/screenshots/phone-home.png" alt="Home on a phone" /><br /><sub><b>The most you can spend today</b></sub></td>
    <td align="center" width="25%"><img src="docs/screenshots/phone-add.png" alt="Adding an expense" /><br /><sub><b>Add in seconds</b></sub></td>
    <td align="center" width="25%"><img src="docs/screenshots/phone-accounts.png" alt="Accounts in pesos and dollars" /><br /><sub><b>Every account, one total</b></sub></td>
    <td align="center" width="25%"><img src="docs/screenshots/phone-envelopes.png" alt="Envelopes for food, transport, medical and bills, with savings kept apart" /><br /><sub><b>Money for each need</b></sub></td>
  </tr>
</table>

<sub>Screenshots use Walleft's built-in sample data. None of it is real.</sub>

## Why Walleft

Most budget apps tell you what you already spent. Walleft looks ahead. It adds up your cash, e-wallets and bank accounts, subtracts the bills coming before your next allowance or payday, leaves out what you set aside in envelopes and savings, keeps a buffer for your needs, and gives you one number: the most you can spend **today** without running short.

## Features

| Feature | What it does |
|---|---|
| **Envelopes** | Set money aside for bills, medical, transport, food and anything else. Spending in a category comes out of its envelope. |
| **Protected savings** | Savings never count toward the daily limit. If you need some, Walleft recommends how much: at most 10% a month, always leaving a month of your usual spending. Going past that needs an extra yes. |
| **Most you can spend today** | A daily limit that stretches your free money to your next income and stays near what you normally spend, even when payday is close. |
| **Forecast** | Your everyday money 7, 14 or 30 days ahead, with planned income, bills and usual spending. The lowest day is marked. |
| **Quick entry** | Add a repeated expense again in two taps, and undo any entry. |
| **Balance check** | Enter what an account really has. Walleft asks why it differs, so a bill you paid isn't held back twice. |
| **Accounts** | Cash, GCash, Maya, banks and savings, in pesos or other currencies with live exchange rates. Archive one you no longer use and bring it back any time. |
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

### How the daily limit works

```
free money    = cash, e-wallets and banks − envelopes − bills before your next income − buffer
daily limit   = the lowest of
                  free money ÷ days until your next income
                  what you could spend every day for the next 30 days and still pay every planned bill
                  1.5 × your usual day
```

- **Income counts once you have it.** Allowance or salary that is due today or late waits until you mark it as received.
- **Half a payment counts as half.** The rest stays on your plan until it comes or is paid.
- **It looks past payday.** If your next income can't cover the rent after it, some of today's money is held for it.
- **Bills aren't taken off twice.** A planned bill is paid from its envelope first. Savings accounts are left out completely.
- **The buffer** is a week of your usual spending on needs that have no envelope, or ₱500 until there are two weeks of entries.

Spending outside your envelopes lowers today's figure; anything you don't spend rolls into the next days. The forecast covers the same everyday money, with planned income and bills and your usual spending.

## How it's built

- **App:** React 19, TypeScript, Vite, Tailwind CSS. Installable PWA that works offline.
- **On-device storage:** IndexedDB (Dexie). Entries live on the device first; the app works without an account.
- **Accounts and sync:** Neon Auth (Better Auth) for sign-in, and the Neon Data API over Postgres. Row-level security means each person can only read and change their own rows.
- **Hosting:** Vercel. Pushing to `main` deploys. The build applies database migrations first.

```
src/
  screens/        Home, Envelopes, Plan, Dashboard, Accounts, History, Settings, Onboarding, Lock
  components/     Shared UI, sheets, charts, account and sign-in screens
  lib/            Money, dates, envelopes, forecast, daily limit, tips, sample data (with tests)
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
