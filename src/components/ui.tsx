import { useEffect, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { formatMoney } from '../lib/money'

export function Money({ value, currency = 'PHP', hide, sign, className = '' }: { value: number; currency?: string; hide?: boolean; sign?: boolean; className?: string }) {
  return <span className={`num ${className}`}>{formatMoney(value, currency, { hide, sign })}</span>
}

/** A section of the page: a rule on top, no box. */
export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`border-t border-zinc-900 pt-4 ${className}`}>{children}</section>
}

export function CardHeader({ title, subtitle, action }: { title: string; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div>
        <h2 className="text-[17px] font-semibold">{title}</h2>
        {subtitle && <p className="mt-0.5 text-[13px] text-zinc-500">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-6 flex items-start justify-between gap-4 md:mb-8">
      <div>
        <h1 className="text-[26px] font-semibold leading-tight md:text-[32px]">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-zinc-500">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

export function Button({ children, onClick, kind = 'primary', type = 'button', disabled, className = '', size = 'md' }: {
  children: ReactNode; onClick?: () => void; kind?: 'primary' | 'ghost' | 'danger' | 'soft' | 'outline'; type?: 'button' | 'submit'; disabled?: boolean; className?: string; size?: 'sm' | 'md'
}) {
  const styles = {
    primary: 'bg-emerald-600 text-white hover:bg-emerald-700 disabled:bg-zinc-200 disabled:text-zinc-500',
    soft: 'bg-zinc-100 text-zinc-900 hover:bg-zinc-200',
    outline: 'border border-zinc-300 bg-white text-zinc-900 hover:border-zinc-900',
    ghost: 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900',
    danger: 'bg-red-600 text-white hover:bg-red-700 disabled:bg-zinc-200 disabled:text-zinc-500',
  }[kind]
  const sizes = size === 'sm' ? 'h-9 px-3 text-[13px]' : 'h-11 px-4 text-sm'
  return (
    <button type={type} onClick={onClick} disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 disabled:cursor-not-allowed ${sizes} ${styles} ${className}`}>
      {children}
    </button>
  )
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-medium text-zinc-700">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-xs leading-relaxed text-zinc-500">{hint}</span>}
    </label>
  )
}

export const inputCls = 'h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 text-[15px] outline-none placeholder:text-zinc-400 focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 disabled:bg-zinc-50'

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = '' }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="anim-fade fixed inset-0 z-50 flex items-end justify-center bg-zinc-950/50 sm:items-center sm:p-6" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title}
        className="anim-sheet max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:rounded-xl sm:p-6"
        onClick={(e) => e.stopPropagation()}>
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button onClick={onClose} className="-mr-2 rounded-full p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900" aria-label="Close"><X className="h-5 w-5" /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Segmented<T extends string>({ value, options, onChange, className = '' }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={`flex border-b border-zinc-200 ${className}`} role="tablist">
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)}
          className={`-mb-px h-10 flex-1 whitespace-nowrap border-b-2 px-2 text-sm ${value === o.value ? 'border-emerald-600 font-semibold text-zinc-900' : 'border-transparent text-zinc-500 hover:text-zinc-900'}`}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-4 text-sm text-zinc-500">{children}</p>
}

export function Notice({ tone = 'neutral', children }: { tone?: 'neutral' | 'warning' | 'error' | 'success'; children: ReactNode }) {
  const s = { neutral: 'bg-zinc-100 text-zinc-700', warning: 'bg-amber-50 text-amber-900', error: 'bg-red-50 text-red-700', success: 'bg-emerald-50 text-emerald-800' }[tone]
  return <div className={`rounded-xl px-3.5 py-3 text-[13px] leading-relaxed ${s}`} role={tone === 'error' ? 'alert' : undefined}>{children}</div>
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? 'bg-emerald-600' : 'bg-zinc-400'}`}>
      <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform ${on ? 'translate-x-5' : ''}`} />
    </button>
  )
}
