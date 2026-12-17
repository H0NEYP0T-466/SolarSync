/** Formatting helpers. Every value the dashboard shows goes through here so the
 *  numeric typography stays identical across panels. */

export function fmtWatts(w: number): string {
  if (!Number.isFinite(w)) return '---'
  if (Math.abs(w) >= 10000) return `${(w / 1000).toFixed(1)}k`
  return Math.round(w).toLocaleString('en-US')
}

export function fmtKw(w: number): string {
  return (w / 1000).toFixed(2)
}

export function fmtPkr(v: number, decimals = 2): string {
  if (!Number.isFinite(v)) return '---'
  return v.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })
}

export function fmtUnits(v: number): string {
  return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function fmtClock(ts: number | null | undefined): string {
  if (!ts) return '--:--:--'
  const d = new Date(ts)
  return d.toLocaleTimeString('en-GB', { hour12: false })
}

export function fmtShortClock(ts: number): string {
  const d = new Date(ts)
  return d.toLocaleTimeString('en-GB', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

export function fmtDayTime(ts: number): string {
  const d = new Date(ts)
  return `${d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })} ${fmtClock(ts)}`
}

/** 0..1439 minutes -> "HH:MM" for <input type="time"> */
export function minutesToInput(m: number): string {
  const h = Math.floor(m / 60) % 24
  const mm = m % 60
  return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

/** "HH:MM" -> 0..1439 */
export function inputToMinutes(v: string): number {
  const [h, m] = v.split(':')
  return (Number(h) || 0) * 60 + (Number(m) || 0)
}

export const DAY_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const
export const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const

export function fmtDays(days: number[]): string {
  if (days.length === 7) return 'Daily'
  if (days.length === 0) return 'None'
  return days.map((d) => DAY_NAMES[d]).join(' ')
}
