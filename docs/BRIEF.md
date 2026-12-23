# Walleft product brief

Read this before changing the app. It says what exists, what is still wrong, and what waits, so nothing gets built twice. Update it in the same pull request as the change.

**Goal:** help people confidently answer "How much money can I actually spend today without compromising my upcoming commitments?"

**For:** students on an allowance and employees with fairly predictable pay, in the Philippines.

**Direction (December 2026):** keep the calculations reliable, the forecast readable and logging quick. Do not add features until people have tested these with real money.

## 1. Already implemented. Improve it, don't rebuild it

| Area | What exists | Where |
|---|---|---|
| Daily limit | The lowest of: free money split to the next income, what can be spent daily for 30 days with every planned bill paid, and 1.5 × a usual day. Home explains each step | `src/lib/forecast.ts` |
| Late or part income | Counts only once received. A part payment leaves the rest on the plan | `src/actions.ts`, `OccurrenceSheet` |
| Plans | One-off, weekly, every 2 weeks, 15th and 30th, monthly. Sure, likely or maybe. Pay, skip, edit | `src/lib/schedule.ts` |
| Matching | An entry within 25% of a planned amount is linked to it. Otherwise the person is asked. Changing the entry's category puts the item back | `src/lib/schedule.ts`, `QuickAdd` |
| Envelopes | Custom ones, moving money between them, budgets, carry-over, overspending | `src/lib/envelopes.ts` |
| Savings | Never in the daily limit, with a recommended amount to use | `src/lib/savings.ts` |
| Forecast | Everyday money for 7, 14 or 30 days, with usual spending, paydays, bills and the lowest day | `ForecastChart` |
| Balance check | Asks why the real balance differs: a planned item, something not logged, or a correction | `BalanceSheet` |
| Accounts | Several currencies, history per account, archive and bring back | `Accounts` |
| Entry | Repeated entries to add again, undo, double taps saved once (`useOnce`), search, filters, custom categories | `QuickAdd`, `History` |
| Data | Offline, optional sync, backup and restore, CSV export | `src/cloud`, `src/lib/backup.ts` |

Transfers between accounts are never income or spending. A credit card works as an "Other" account with a negative balance.

## 2. Remaining problems

- **"Most you can spend today" doesn't say it is on top of the envelopes.** Someone can't tell whether lunch uses the limit or the Food envelope until they log it.
- **The usual-day cap includes spending paid from envelopes**, so it can be higher than it should be.
- **One payday can't be given a new date.** It can be marked, skipped, or the whole plan edited.
- **Moves to savings and card payments can't repeat.**
- **Nothing explains how to set up a credit card or a debt.**
- **Likely income counts in full**, the same as sure income.
- **Not tested with real people or real balances yet.** The rules are tested with made-up amounts only.

## 3. Later, after real use

1. What-if spending: the limit, lowest balance and unpaid bills before and after a purchase. Reuse `moneyToday`.
2. A reminder to check balances now and then.
3. Showing how close past forecasts were to the real balance.

**Not planned:** bank connections, full credit card management, a redesign, more charts.

## Rules that must stay true

- Money that hasn't arrived is never counted as spendable.
- Nothing is taken off twice: not an envelope, a planned bill, a transfer or a card payment.
- Following the limit every day never makes a planned bill unpayable, as long as the plan can be paid at all.
- The steps under "How this is worked out" always add up to the number shown.
- Savings are never suggested for everyday spending.
- Every calculation fix comes with a test. See `reliability.test.ts` and `reallife.test.ts`.
- Keep the minimalist design and the simple navigation.

## How it looks

Walleft looks like a clean account statement. Colours, corners and the typeface are set once in `src/index.css`.

- White page, ink text, thin rules between rows. No boxed cards, no tinted icon tiles, no dark hero panel.
- One green, from the logo: money coming in, and things you can press. Red is only for being over or short.
- Archivo, because its ₱ is drawn properly and its figures line up.
- A list of dated things shows the date first, not an icon.
- Nothing animates on opening a screen. The daily limit counts only when an entry changes it.
- Small text has a contrast of at least 4.5 on its background.

## 30-day test

Five to ten people. Once a week, each compares Walleft's balances with their real ones. Record: the difference, days with at least one entry, whether they looked at the limit before buying, and whether they could explain the number in their own words.
