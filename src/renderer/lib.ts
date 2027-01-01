import type { UsageWindow } from './types'
import { t, localeTag } from '../shared/i18n'
import { PROVIDER_IDS, PROVIDER_NAMES } from '../shared/providers'

export function pct(u: number): number {
  return Math.round(Math.min(Math.max(u, 0), 1) * 100)
}

export function arcColor(u: number): string {
  const p = u * 100
  if (p >= 90) return '#ff4d4f'
  if (p >= 75) return '#faad14'
  return '#52c41a'
}

export function fmtTokens(n?: number): string {
  if (n == null) return '—'
  // Weekly totals run into the billions once cache reads are included; without
  // this tier they render as a four-digit 'M'.
  if (n >= 1_000_000_000) return (n / 1_000_000_000).toFixed(2) + 'B'
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M'
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'k'
  return String(n)
}

/** The same for a compact slot, which has room for about four characters. */
export function fmtTokensShort(n?: number): string {
  if (n == null) return '—'
  for (const [size, unit] of [[1e9, 'B'], [1e6, 'M'], [1e3, 'k']] as const) {
    if (n < size * 0.9995) continue // just under still rounds up to the next unit
    const v = Math.round((n / size) * 10) / 10
    return (v < 10 ? v.toFixed(1) : String(Math.round(v))) + unit
  }
  return String(n)
}

/** Absolute reset clock, e.g. "16:42" (24h) or "4:42 PM" (12h). */
export function fmtResetClock(iso?: string, use24h = true): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (isNaN(d.getTime())) return '—'
  return d.toLocaleTimeString(localeTag(), {
    hour: '2-digit',
    minute: '2-digit',
    hour12: !use24h
  })
}

/** Reset clock; includes the date when the reset is not today, e.g. "16:42" or "6/30 02:11". */
export function fmtResetWhen(iso?: string, use24h = true): string {
  if (!iso) return t('cd.none')
  const d = new Date(iso)
  if (isNaN(d.getTime())) return t('cd.none')
  const time = d.toLocaleTimeString(localeTag(), { hour: '2-digit', minute: '2-digit', hour12: !use24h })
  // Within 24h → time only; further out → include the date.
  if (d.getTime() - Date.now() < 24 * 60 * 60 * 1000) return time
  return `${d.getMonth() + 1}/${d.getDate()} ${time}`
}

/** Countdown to reset, e.g. "2시간 13분" / "2h 13m". */
export function fmtCountdown(iso?: string): string {
  if (!iso) return t('cd.none')
  const ms = new Date(iso).getTime() - Date.now()
  if (isNaN(ms)) return t('cd.none')
  if (ms <= 0) return t('cd.soon')
  const mins = Math.floor(ms / 60000)
  const d = Math.floor(mins / 1440)
  const h = Math.floor((mins % 1440) / 60)
  const m = mins % 60
  if (d > 0) return t('cd.dh', d, h)
  return h > 0 ? t('cd.hm', h, m) : t('cd.m', m)
}

export function fiveHour(windows: UsageWindow[]): UsageWindow | undefined {
  return windows.find((w) => w.window_type === 'five_hour')
}

/** Window label trimmed for a compact slot. Descriptive labels ('Prompt',
 *  '5H·local') need more room than a slot has next to the percentage — 'Prompt'
 *  plus '100%' is 67px against 58px of space — so they are cut to a two-letter
 *  mark. Short labels ('5H', '1D') are already fine and pass through. The full
 *  wording stays in the cards and the detail view. */
export function compactLabel(label?: string): string {
  if (!label) return ''
  const base = label.split('·')[0]
  return base.length <= 3 ? base : base.slice(0, 2).toUpperCase()
}

/** The one or two windows compact mode shows: the short window on top and the
 *  weekly one under it. Providers that report a single window (Grok, Gemini)
 *  yield just that one. seven_day_opus is left to the detail view. */
export function compactWindows(windows: UsageWindow[]): UsageWindow[] {
  const short = fiveHour(windows) ?? windows[0]
  if (!short) return []
  // Prefer the weekly window underneath, but fall back to whatever other window
  // the provider reports — Gemini has two 'daily' buckets (Prompt and Flow) and
  // no weekly one, so anchoring the second slot to seven_day hid Flow entirely.
  const second =
    windows.find((w) => w !== short && w.window_type === 'seven_day') ??
    windows.find((w) => w !== short)
  return second ? [short, second] : [short]
}

const PROVIDER_COLORS: Record<string, string> = {
  claude: '#d97757',
  codex: '#10a37f',
  grok: '#c9ccd4',
  antigravity: '#4285f4'
}

export const PROVIDER_META: Record<string, { name: string; color: string }> = Object.fromEntries(
  PROVIDER_IDS.map((id) => [id, { name: PROVIDER_NAMES[id], color: PROVIDER_COLORS[id] }])
)
