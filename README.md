# Walleft

Know what you can safely spend today, and what next week looks like.

Walleft is an installable web app (PWA) for phone and computer. It keeps your cash, e-wallet and bank balances in one place, plans your allowance, salary or client pay and your bills, and shows one number: **safe to spend today**.

## Version 1 features

- Accounts for cash, e-wallets (GCash, Maya), banks and savings, in pesos or other currencies
- Quick add for spending, income and moving money between accounts
- Categories grouped as needs, wants and savings (Food, Transport, Medical, Emergency and more)
- Planned and repeating income and bills (weekly, every 2 weeks, 15th and 30th, monthly), with sure / likely / maybe income
- 7, 14 and 30-day forecast and **safe to spend today**
- Buffer worked out from your own spending on needs (₱500 until there are 2 weeks of history)
- Smart tips with one-tap actions: shortfall warnings, bills your account can't cover, overspending, leftover money, repeating expenses
- PHP totals with live reference exchange rates, cached for offline use, and your own rate when you need it
- App lock with PIN, hide balances, backup and restore, CSV export
- Works offline and installs to the home screen

## How safe to spend works

Safe to spend = (lowest projected balance before your next income − buffer) ÷ days until your next income.
Spending today lowers today's figure at once; anything unspent rolls into tomorrow.

## Development

```bash
npm install
npm run dev        # local dev server
npm test           # unit tests
npm run typecheck
npm run lint
npm run build      # production build in dist/
```

Deployed on Vercel from `main`. Security notes are in [SECURITY.md](SECURITY.md).
