import { UsageWindow, WindowType } from './types'

// Reads what Antigravity's `agy` prints. Kept free of electron imports so it can be
// unit-tested directly.

const WINDOWS: Record<string, { type: WindowType; label: string }> = {
  '5h': { type: 'five_hour', label: '5H' },
  daily: { type: 'daily', label: '1D' },
  weekly: { type: 'seven_day', label: '7D' }
}
const SHORTEST_FIRST: WindowType[] = ['five_hour', 'daily', 'seven_day']

interface Bucket {
  id?: string
  window?: string
  /** 0..1. Left out when Antigravity does not know it; a used-up limit is sent as 0. */
  remaining_fraction?: number
  reset_time?: string
  disabled?: boolean
}
interface Group { name?: string; description?: string; buckets?: Bucket[] }

export interface GeminiQuota {
  windows: UsageWindow[]
  /** The models that share those windows, as Antigravity lists them. */
  models?: string
  /** Limits the plan has for other vendors' models, one line per group. */
  others: string[]
}

function toWindow(b: Bucket): UsageWindow[] {
  if (b.disabled || typeof b.remaining_fraction !== 'number') return []
  const used = Math.min(Math.max(1 - b.remaining_fraction, 0), 1)
  const key = b.window ?? ''
  const { type, label } = WINDOWS[key] ?? { type: 'daily', label: key.toUpperCase() }
  return [{
    window_type: type,
    label,
    utilization: used,
    // Until something is used the reset time is just "now plus the window length",
    // moving along with every call, so it says nothing.
    resets_at: used > 0 ? b.reset_time : undefined
  }]
}

/** What `agy login --status` wrote when it failed. Its exit code is 1 as well when it
 *  merely could not check, without a network for one, so the wording has to decide. */
export function isAgySignedOut(message: string): boolean {
  return /not signed in|invalid_grant/i.test(message)
}

const isGemini = (g: Group): boolean =>
  /gemini/i.test(g.name ?? '') || (g.buckets ?? []).some((b) => /^gemini/i.test(b.id ?? ''))

/** Null when the text is not a successful answer. An answer without any Gemini limit
 *  gives an empty window list: some shared plans only carry information, no meter. */
export function parseGeminiQuota(stdout: string): GeminiQuota | null {
  let out: any
  try { out = JSON.parse(stdout) } catch { return null }
  const groups: Group[] | undefined = out?.command?.data?.groups
  if (out?.status !== 'SUCCESS' || !Array.isArray(groups)) return null

  const quota: GeminiQuota = { windows: [], others: [] }
  for (const g of groups) {
    const windows = (g.buckets ?? []).flatMap(toWindow).sort(
      (a, b) => SHORTEST_FIRST.indexOf(a.window_type) - SHORTEST_FIRST.indexOf(b.window_type)
    )
    if (!windows.length) continue
    if (isGemini(g)) {
      quota.windows.push(...windows)
      quota.models = g.description?.match(/^Models within this group: (.+)$/)?.[1]
    } else {
      quota.others.push(`${g.name}: ${windows.map((w) => `${w.label} ${Math.round(w.utilization * 100)}%`).join(' · ')}`)
    }
  }
  return quota
}
