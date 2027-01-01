import Store from 'electron-store'
import { ProviderId, UsageSnapshot } from './types'
import { heldWindows } from './usage-math'
import { PROVIDER_IDS } from '../../shared/providers'

// The last reading each provider gave, kept on disk so that starting up without a
// network, or a service that is briefly unreachable, still leaves something to show.

const store = new Store<Record<string, unknown>>({ name: 'aicycle-cache' })

/** All of this is a convenience: a file that is briefly locked, by a virus scanner say,
 *  must not cost the live reading. */
function quietly<T>(action: () => T): T | undefined {
  try { return action() } catch { return undefined }
}

const drop = (key: string) => quietly(() => { if (store.has(key)) store.delete(key) })

// Up to v0.1.11 each collector kept its own entry at the top level of this file.
// Those mix in things that must not come back: token lines in whichever language was
// current, and the Antigravity credit figures that never tracked usage.
PROVIDER_IDS.forEach(drop)

export function remember(snap: UsageSnapshot): void {
  quietly(() => store.set(`last.${snap.provider}`, snap))
}

export function forget(id: ProviderId): void {
  drop(`last.${id}`)
}

/** The saved reading exactly as it was taken. */
export function lastGood(id: ProviderId): UsageSnapshot | undefined {
  return quietly(() => store.get(`last.${id}`) as UsageSnapshot | undefined)
}

/** The saved reading marked as cached, without the windows that have reset since.
 *  Null when nothing in it still holds. */
export function recall(id: ProviderId, note?: string): UsageSnapshot | null {
  const snap = lastGood(id)
  const windows = snap ? heldWindows(snap) : []
  return snap && windows.length ? { ...snap, windows, stale: true, note } : null
}
