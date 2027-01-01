import { UsageSnapshot, UsageWindow } from './types'
import { t } from '../../shared/i18n'

// Pure helpers shared by the collectors. Kept free of electron imports so they
// can be unit-tested directly — most of these encode bugs that shipped once.

/** Convert a reported utilization to a 0..1 fraction.
 *
 *  claude.ai reports it as a percentage (0–100), so this always divides by 100.
 *  An earlier `n > 1 ? n/100 : n` heuristic read a real 1% (API value 1) as the
 *  fraction 1.0, which flashed 100% whenever usage crossed the 0–1% band after
 *  a reset. */
export function frac(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v)
  if (!isFinite(n) || n <= 0) return 0
  return Math.min(n / 100, 1)
}

/** True when a fresh all-zero reading contradicts a cached window that is still
 *  running (nonzero usage, reset time in the future).
 *
 *  The Codex usage endpoint blips to "0% / full window" occasionally. A genuine
 *  reset only zeroes a window after its scheduled reset time, and the weekly
 *  window never drops mid-week, so a contradiction means the reading is bogus. */
export function isSpuriousZero(fresh: UsageWindow[], cached?: UsageSnapshot, now = Date.now()): boolean {
  if (!cached || cached.source !== 'api') return false
  if (fresh.length === 0 || !fresh.every((w) => w.utilization === 0)) return false
  return cached.windows.some(
    (w) => (w.utilization ?? 0) > 0 && !!w.resets_at && Date.parse(w.resets_at) > now
  )
}

const DAY = 24 * 3600_000

/** The windows of a saved reading that may still be shown. Once a window's reset
 *  time has passed, the usage we saved for it is simply wrong, so it is dropped
 *  rather than shown as old. One without a reset time is trusted for a day. */
export function heldWindows(snap: UsageSnapshot, now = Date.now()): UsageWindow[] {
  const age = now - Date.parse(snap.fetched_at)
  return snap.windows.filter((w) => (w.resets_at ? Date.parse(w.resets_at) > now : age < DAY))
}

/** "5H", "7D": a window named by its length, the convention every provider follows. */
export function windowLabel(seconds: unknown): string | undefined {
  const s = Number(seconds)
  if (!isFinite(s) || s <= 0) return undefined
  const hours = Math.round(s / 3600)
  if (hours >= 24 && hours % 24 === 0) return `${hours / 24}D`
  return hours >= 1 ? `${hours}H` : `${Math.round(s / 60)}M`
}

/** One of the two windows chatgpt.com reports for Codex. They are called primary and
 *  secondary, not five-hour and weekly: a plan that only has a weekly limit sends
 *  that one as primary. So the length decides, and the position only without one. */
export function parseCodexWindow(
  src: any, fallback: 'five_hour' | 'seven_day', now = Date.now()
): UsageWindow | null {
  if (!src || typeof src !== 'object') return null
  const used = src.used_percent ?? src.usedPercent ?? src.percent_used
  if (used == null) return null
  const length = Number(src.limit_window_seconds)
  const type = length > 0 ? (length < 24 * 3600 ? 'five_hour' : 'seven_day') : fallback
  const at = src.reset_at ?? src.resets_at
  const inSeconds = src.resets_in_seconds ?? src.reset_in_seconds
  return {
    window_type: type,
    utilization: frac(used),
    resets_at: at != null
      ? new Date(Number(at) * 1000).toISOString()
      : inSeconds != null
        ? new Date(now + Number(inSeconds) * 1000).toISOString()
        : undefined,
    label: windowLabel(length) ?? t(type === 'five_hour' ? 'w.5h' : 'w.7d')
  }
}

/** True when claude.ai itself says the login is no longer good. It answers every API
 *  call that way — 403, `account_session_invalid` — with no session or a dead one. */
export function isClaudeSignedOut(body: any): boolean {
  const e = body?.error
  return e?.details?.error_code === 'account_session_invalid' || e?.type === 'authentication_error'
}

/** Limit-reset tickets Anthropic hands out to eligible plans (Settings → Usage →
 *  Resets on claude.ai). */
export interface ResetTickets {
  /** Tickets still unused across all unexpired grants. */
  left: number
  total: number
  /** Earliest expiry among grants that still have a ticket left. */
  expiresAt?: string
  /** A ticket can be redeemed right now (not paused, and the grant allows it). */
  usableNow: boolean
}

/** Read the `cedar_ember` object that `/usage?cedar_ember=1` returns.
 *
 *  Shape seen on a Pro account:
 *    { eligible, grants: [{ resets_total, resets_left, ends_at, usable_now,
 *                            paused, ... }], next_grant_id, cooldown_until, ... }
 *  Returns null when there is nothing worth showing, so callers can just skip
 *  the line rather than print "0 of 0". Grants past their end date are ignored
 *  even if the server still lists them. */
export function parseResetTickets(v: unknown, now = Date.now()): ResetTickets | null {
  const grants = (v as { grants?: unknown } | null | undefined)?.grants
  if (!Array.isArray(grants)) return null

  let left = 0
  let total = 0
  let usableNow = false
  let expires: number | undefined

  for (const g of grants) {
    if (!g || typeof g !== 'object') continue
    const o = g as Record<string, unknown>
    const grantLeft = Number(o.resets_left)
    const grantTotal = Number(o.resets_total)
    if (!isFinite(grantLeft) || !isFinite(grantTotal) || grantTotal <= 0) continue

    const ends = typeof o.ends_at === 'string' ? Date.parse(o.ends_at) : NaN
    if (isFinite(ends) && ends <= now) continue // already expired

    left += Math.max(grantLeft, 0)
    total += grantTotal
    if (grantLeft > 0) {
      if (o.usable_now === true && o.paused !== true) usableNow = true
      if (isFinite(ends) && (expires === undefined || ends < expires)) expires = ends
    }
  }

  if (total <= 0) return null
  return {
    left,
    total,
    expiresAt: expires === undefined ? undefined : new Date(expires).toISOString(),
    usableNow
  }
}

/** The promotional "cloud session credits" grant shown on claude.ai under
 *  Settings → Usage: a dollar allowance for cloud sessions that expires. */
export interface CloudCredits {
  limit: number
  remaining: number
  /** When the unused balance expires. */
  expiresAt?: string
}

/** Read the dollar bucket claude.ai returns in `/usage` for cloud session credits.
 *
 *  Shape seen: { utilization, resets_at, limit_dollars, used_dollars,
 *                remaining_dollars, locked_reason } — `resets_at` is the expiry.
 *  Returns null when there is no bucket (every field null), when it has no
 *  positive limit, or when it has already expired. */
export function parseCloudCredits(v: unknown, now = Date.now()): CloudCredits | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>

  const limit = typeof o.limit_dollars === 'number' ? o.limit_dollars : NaN
  if (!isFinite(limit) || limit <= 0) return null

  const left = typeof o.remaining_dollars === 'number'
    ? o.remaining_dollars
    : typeof o.used_dollars === 'number' ? limit - o.used_dollars : NaN
  if (!isFinite(left)) return null

  const ends = typeof o.resets_at === 'string' ? Date.parse(o.resets_at) : NaN
  if (isFinite(ends) && ends <= now) return null // expired

  return {
    limit,
    remaining: Math.min(Math.max(left, 0), limit),
    expiresAt: isFinite(ends) ? new Date(ends).toISOString() : undefined
  }
}

/** "$100" for whole dollars, "$12.50" otherwise. */
export function fmtDollars(n: number): string {
  return Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`
}
