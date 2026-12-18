// Dates are local calendar days stored as 'YYYY-MM-DD' strings.

export type Day = string

export function today(now = new Date()): Day {
  return fmt(now.getFullYear(), now.getMonth() + 1, now.getDate())
}

function fmt(y: number, m: number, d: number): Day {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export function parts(day: Day): [number, number, number] {
  const [y, m, d] = day.split('-').map(Number)
  return [y, m, d]
}

function toUTC(day: Day): number {
  const [y, m, d] = parts(day)
  return Date.UTC(y, m - 1, d)
}

export function addDays(day: Day, n: number): Day {
  const t = new Date(toUTC(day) + n * 864e5)
  return fmt(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate())
}

export function diffDays(a: Day, b: Day): number {
  return Math.round((toUTC(a) - toUTC(b)) / 864e5)
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

export function addMonths(day: Day, n: number, dayOfMonth?: number): Day {
  const [y, m, d] = parts(day)
  const total = y * 12 + (m - 1) + n
  const ny = Math.floor(total / 12)
  const nm = (total % 12) + 1
  return fmt(ny, nm, Math.min(dayOfMonth ?? d, daysInMonth(ny, nm)))
}

export function weekday(day: Day): number {
  return new Date(toUTC(day)).getUTCDay() // 0 = Sunday
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function label(day: Day, ref: Day = today()): string {
  const diff = diffDays(day, ref)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  if (diff === -1) return 'Yesterday'
  const [, m, d] = parts(day)
  const base = `${MONTHS[m - 1]} ${d}`
  if (diff > 1 && diff < 7) return `${WEEKDAYS[weekday(day)]}, ${base}`
  return base
}
