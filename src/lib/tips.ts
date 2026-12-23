import { addDays, diffDays, label, type Day } from './dates'
import { formatMoney, toBase } from './money'
import { isAwaited, rateOf, type Rates, type SafeToSpend } from './forecast'
import { upcoming, type Occurrence } from './schedule'
import { budgets } from './insights'
import type { EnvelopeStatus } from './envelopes'
import type { Account, Category, Planned, Txn } from './types'

export type TipAction =
  | { kind: 'plan' }
  | { kind: 'dashboard' }
  | { kind: 'envelopes' }
  | { kind: 'occurrence'; occurrence: Occurrence }
  | { kind: 'add'; preset: { type: 'expense' | 'transfer'; amount?: number; categoryId?: string; toAccountId?: string; accountId?: string; note?: string } }
  | { kind: 'plan-new'; preset: { name: string; amount: number; currency: string; accountId: string; categoryId?: string; repeat: Planned['repeat']; startDate: Day } }

export interface Tip {
  /** Stable key used for "Not now" and "Don't show this again". */
  key: string
  /** Type key, for "Don't show this again" on the whole kind of tip. */
  kind: 'late' | 'shortfall' | 'bill-short' | 'overspent' | 'envelope' | 'budget' | 'leftover' | 'recurring'
  text: string
  actionLabel: string
  action: TipAction
}

export function buildTips(args: {
  today: Day
  safe: SafeToSpend
  accounts: Account[]
  balances: Record<string, number>
  txns: Txn[]
  planned: Planned[]
  categories: Category[]
  rates: Rates
  envelopes?: EnvelopeStatus[]
  /** Everyday money not in any envelope; negative when envelopes hold more than there is. */
  unassigned?: number
}): Tip[] {
  const { today, safe, accounts, balances, txns, planned, categories, rates, envelopes = [], unassigned = Infinity } = args
  const tips: Tip[] = []
  const acct = (id: string) => accounts.find((a) => a.id === id)

  // 0. Income is due but not recorded. It isn't counted, so say so and make it easy to fix.
  const late = upcoming(planned, today, today).filter((o) => isAwaited(o, today) && o.planned.certainty !== 'maybe').at(-1)
  if (late) {
    const what = `${late.planned.name} (${formatMoney(late.planned.amount, late.planned.currency)})`
    tips.push({
      key: `late:${late.planned.id}:${late.date}`,
      kind: 'late',
      text: `${what} ${late.overdue ? `was due ${when(late.date, today)}` : 'is due today'}. It isn't counted until you mark it as received.`,
      actionLabel: 'It arrived',
      action: { kind: 'occurrence', occurrence: late },
    })
  }

  // 1. The forecast dips below the buffer or below zero.
  if (safe.shortfall?.inEnvelopes) {
    const s = safe.shortfall
    // Envelopes that hold more than there is have their own tip below.
    if (unassigned >= 0) tips.push({
      key: `shortfall:${s.date}`,
      kind: 'shortfall',
      text: `Money outside your envelopes will ${s.belowZero ? `be ${formatMoney(s.amount)} short` : `dip ${formatMoney(s.amount)} below your buffer`} ${when(s.date, today)}. You could take some out of an envelope.`,
      actionLabel: 'See envelopes',
      action: { kind: 'envelopes' },
    })
  } else if (safe.shortfall) {
    const s = safe.shortfall
    const before = safe.nextIncome && safe.nextIncome.date > s.date ? diffDays(safe.nextIncome.date, s.date) : 0
    const on = when(s.date, today)
    const tail = before > 0 ? `, ${before} day${before === 1 ? '' : 's'} before your next income` : ''
    tips.push({
      key: `shortfall:${s.date}`,
      kind: 'shortfall',
      text: s.belowZero
        ? `You'll be ${formatMoney(s.amount)} short ${on}${tail}.`
        : `You'll dip ${formatMoney(s.amount)} below your buffer ${on}${tail}.`,
      actionLabel: 'See plan',
      action: { kind: 'plan' },
    })
  }

  // 2. Bills due within 3 days, or late, that their account can't cover together.
  const due = new Map<string, Occurrence[]>()
  for (const o of upcoming(planned, today, addDays(today, 3))) {
    const a = o.planned.type === 'expense' ? acct(o.planned.accountId) : undefined
    if (!a) continue
    const bills = [...(due.get(a.id) ?? []), o]
    due.set(a.id, bills)
    const have = balances[a.id] ?? 0
    const total = bills.reduce((s, x) => s + x.planned.amount, 0)
    if (have >= total) continue
    const need = total - have
    const donor = accounts
      .filter((x) => !x.deleted && !x.archived && x.type !== 'savings' && x.id !== a.id && x.currency === a.currency && (balances[x.id] ?? 0) >= need)
      .sort((x, y) => (balances[y.id] ?? 0) - (balances[x.id] ?? 0))[0]
    const names = bills.length === 1 ? o.planned.name : bills.length === 2 ? `${bills[0].planned.name} and ${o.planned.name}` : `${bills.length} bills`
    const dueText = bills.length === 1 ? `${o.overdue ? 'was' : 'is'} due ${when(o.date, today)}`
      : o.date <= today ? 'are due now' : `are due by ${when(o.date, today).replace(/^on /, '')}`
    tips.push({
      key: `bill-short:${o.planned.id}:${o.date}`,
      kind: 'bill-short',
      text: `${names} (${formatMoney(total, a.currency)}) ${dueText}, but ${a.name} has ${formatMoney(have, a.currency)}.`,
      actionLabel: donor ? `Move ${formatMoney(need, a.currency)} from ${donor.name}` : 'See plan',
      action: donor
        ? { kind: 'add', preset: { type: 'transfer', amount: need, accountId: donor.id, toAccountId: a.id } }
        : { kind: 'plan' },
    })
    break
  }

  // 3. Spent more than today's limit.
  if (safe.spentToday > safe.dailyLimit && safe.dailyLimit >= 0) {
    const over = safe.spentToday - safe.dailyLimit
    tips.push({
      key: `overspent:${today}`,
      kind: 'overspent',
      text:
        safe.tomorrowLimit !== null
          ? `You're ${formatMoney(over)} over today. Tomorrow's limit ${safe.tomorrowLimit < safe.dailyLimit ? 'drops to' : 'is'} ${formatMoney(safe.tomorrowLimit)}.`
          : `You're ${formatMoney(over)} over today's limit.`,
      actionLabel: 'See plan',
      action: { kind: 'plan' },
    })
  }

  // 3a. Envelopes that don't add up: more set aside than there is, or one that ran out.
  const over = envelopes.filter((e) => e.left < 0).sort((x, y) => x.left - y.left)[0]
  if (unassigned < 0 && envelopes.length > 0) {
    tips.push({
      key: `envelope:short:${today}`,
      kind: 'envelope',
      text: `Your envelopes hold ${formatMoney(-unassigned)} more than you have. Take some out so they match your real money.`,
      actionLabel: 'See envelopes',
      action: { kind: 'envelopes' },
    })
  } else if (over) {
    tips.push({
      key: `envelope:${over.category.id}:${today}`,
      kind: 'envelope',
      text: `You spent ${formatMoney(-over.left)} more than your ${over.category.name} envelope had. Move money in to cover it.`,
      actionLabel: 'See envelopes',
      action: { kind: 'envelopes' },
    })
  }

  // 3b. A category budget is nearly used up or will run over at this pace.
  const b = budgets(txns, categories, rates, today).find((x) => x.state !== 'ok')
  if (b) {
    const name = b.category.name
    tips.push({
      key: `budget:${b.category.id}:${today.slice(0, 7)}:${b.state}`,
      kind: 'budget',
      text: b.state === 'over'
        ? `${name} is ${formatMoney(b.spent - b.budget)} over its ${formatMoney(b.budget)} budget this month.`
        : b.spent >= b.budget * 0.8
          ? `${name} has used ${Math.round(b.share * 100)}% of its ${formatMoney(b.budget)} budget, with ${b.daysLeft} days left.`
          : `At this pace, ${name} will reach ${formatMoney(b.projected)} this month, over its ${formatMoney(b.budget)} budget.`,
      actionLabel: 'See dashboard',
      action: { kind: 'dashboard' },
    })
  }

  // 4. Last day before income and money is left over.
  if (safe.days === 1 && safe.nextIncome && safe.leftToday + safe.extra > 0 && unassigned > 0 && !safe.shortfall) {
    const leftover = safe.leftToday + safe.extra
    const savings = accounts.find((a) => a.type === 'savings' && !a.deleted && !a.archived)
    const from = accounts.filter((a) => !a.deleted && !a.archived && a.currency === 'PHP' && a.type !== 'savings')
      .sort((x, y) => (balances[y.id] ?? 0) - (balances[x.id] ?? 0))[0]
    if (from) {
      tips.push({
        key: `leftover:${today}`,
        kind: 'leftover',
        text: `You have ${formatMoney(leftover)} left before your next income.`,
        actionLabel: savings ? `Move it to ${savings.name}` : 'Set it aside',
        action: savings
          ? { kind: 'add', preset: { type: 'transfer', amount: leftover, accountId: from.id, toAccountId: savings.id, note: 'Leftover' } }
          : { kind: 'envelopes' },
      })
    }
  }

  // 5. The same expense keeps coming back.
  const rec = findRecurring(txns, planned, today)
  if (rec) {
    tips.push({
      key: `recurring:${rec.note.toLowerCase()}:${rec.amount}`,
      kind: 'recurring',
      text: `${rec.note} ${formatMoney(rec.amount, rec.currency)} looks ${rec.repeat === 'weekly' ? 'weekly' : 'monthly'}.`,
      actionLabel: 'Add to plan',
      action: {
        kind: 'plan-new',
        preset: {
          name: rec.note,
          amount: rec.amount,
          currency: rec.currency,
          accountId: rec.accountId,
          categoryId: rec.categoryId,
          repeat: rec.repeat,
          startDate: rec.next,
        },
      },
    })
  }

  return tips
}

function when(d: Day, today: Day): string {
  const l = label(d, today)
  return l === 'Today' || l === 'Tomorrow' || l === 'Yesterday' ? l.toLowerCase() : `on ${l}`
}

function findRecurring(txns: Txn[], planned: Planned[], today: Day) {
  const from = addDays(today, -100)
  const groups = new Map<string, Txn[]>()
  for (const t of txns) {
    if (t.deleted || t.type !== 'expense' || t.plannedId || !t.note?.trim() || t.date < from) continue
    const key = `${t.note.trim().toLowerCase()}|${t.amount}|${t.currency}`
    groups.set(key, [...(groups.get(key) ?? []), t])
  }
  const plannedNames = new Set(planned.filter((p) => !p.deleted).map((p) => p.name.trim().toLowerCase()))
  for (const list of groups.values()) {
    if (list.length < 3) continue
    const note = list[0].note!.trim()
    if (plannedNames.has(note.toLowerCase())) continue
    const dates = [...new Set(list.map((t) => t.date))].sort()
    if (dates.length < 3) continue
    const gaps = dates.slice(1).map((d, i) => diffDays(d, dates[i]))
    const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length
    // Only steady rhythms count: every gap close to a week, or close to a month.
    // Irregular repeats (a ₱34 jeep ride on random days) are not bills.
    const repeat: Planned['repeat'] | null = gaps.length >= 3 && gaps.every((g) => g >= 6 && g <= 8) ? 'weekly' : gaps.every((g) => g >= 26 && g <= 34) ? 'monthly' : null
    if (!repeat) continue
    const last = dates.at(-1)!
    const next = repeat === 'weekly' ? addDays(last, 7) : addDays(last, Math.round(avg))
    const t = list[list.length - 1]
    return { note, amount: t.amount, currency: t.currency, accountId: t.accountId, categoryId: t.categoryId, repeat, next: next < today ? today : next }
  }
  return null
}

/** Order, filter dismissed, and keep at most two. */
export function visibleTips(tips: Tip[], dismissed: Record<string, string>, today: Day, max = 2): Tip[] {
  return tips
    .filter((t) => {
      if (dismissed[`kind:${t.kind}`] === 'forever') return false
      const until = dismissed[t.key]
      return !until || (until !== 'forever' && until < today)
    })
    .slice(0, max)
}

export function baseOf(amount: number, currency: string, rates: Rates): number {
  return toBase(amount, currency, rateOf(rates, currency))
}
