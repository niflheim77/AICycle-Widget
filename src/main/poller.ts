import { BrowserWindow } from 'electron'
import { collectClaude } from './collectors/claude'
import { collectCodex } from './collectors/codex'
import { collectGrok } from './collectors/grok'
import { collectAntigravity } from './collectors/antigravity'
import { closeFetchWindow } from './collectors/claude-web'
import { closeCodexWindow } from './collectors/codex-web'
import { closeGrokWindow } from './collectors/grok-web'
import { recall } from './collectors/last-good'
import { UsageSnapshot, ProviderId, emptySnapshot } from './collectors/types'
import { getSettings } from './settings'
import { PROVIDER_IDS } from '../shared/providers'
import { t } from '../shared/i18n'

interface Collector {
  /** `force` is set when the user asked for the refresh. */
  collect: (force: boolean) => Promise<UsageSnapshot>
  /** Let go of whatever is kept open between polls. */
  release: () => void
}

const COLLECTORS: Record<ProviderId, Collector> = {
  claude: { collect: collectClaude, release: closeFetchWindow },
  codex: { collect: collectCodex, release: closeCodexWindow },
  grok: { collect: collectGrok, release: closeGrokWindow },
  antigravity: { collect: collectAntigravity, release: () => {} }
}

/** Longer than any healthy fetch: the slowest one clears a Cloudflare page first. */
const TIMEOUT_MS = 45_000

type Snapshots = Partial<Record<ProviderId, UsageSnapshot>>

let timer: NodeJS.Timeout | null = null
const snapshots: Snapshots = {}
const running: Partial<Record<ProviderId, Promise<void>>> = {}
let widgetWin: BrowserWindow | null = null

/** The window snapshots are pushed to. Registered by the app on creation so
 *  broadcasts cannot reach the hidden collector windows, which host claude.ai,
 *  chatgpt.com and grok.com. */
export function setWidgetWindow(win: BrowserWindow | null): void {
  widgetWin = win
}

export function getLastSnapshots(): Snapshots {
  return snapshots
}

function broadcast() {
  const w = widgetWin
  if (!w || w.isDestroyed() || w.webContents.isDestroyed()) return
  w.webContents.send('snapshots', snapshots)
}

/** Fetch one provider and show the result as soon as it is in, without waiting for the
 *  others. Asking while a fetch is still running joins that one. */
function poll(id: ProviderId, force: boolean): Promise<void> {
  return (running[id] ??= fetchOne(id, force))
}

function fetchOne(id: ProviderId, force: boolean): Promise<void> {
  const { collect, release } = COLLECTORS[id]
  let giveUp: NodeJS.Timeout
  const tooLong = new Promise<null>((resolve) => {
    giveUp = setTimeout(() => {
      if (running[id] === job) release() // after a cancel it is no longer ours to close
      resolve(null)
    }, TIMEOUT_MS)
  })
  const job: Promise<void> = Promise.race([collect(force), tooLong])
    .then((snap) => snap ?? recall(id, t('state.lastValue')) ?? emptySnapshot(id, t('state.retrying')))
    .catch((e) => emptySnapshot(id, t('state.collectError', e?.message ?? '')))
    .then((snap) => {
      clearTimeout(giveUp)
      if (running[id] !== job) return // cancelled while it ran
      delete running[id]
      snapshots[id] = snap
      broadcast()
    })
  return job
}

/** Drop a provider's running fetch: whatever it still returns no longer counts, and the
 *  next one starts clean. */
function cancel(id: ProviderId): void {
  delete running[id]
  COLLECTORS[id].release()
}

export async function pollOnce(force = false): Promise<Snapshots> {
  const { enabledProviders } = getSettings()
  await Promise.all(PROVIDER_IDS.filter((id) => enabledProviders[id]).map((id) => poll(id, force)))
  return snapshots
}

/** A provider was switched on or off. The others are left alone. */
export function providerSwitched(id: ProviderId, enabled: boolean): void {
  if (enabled) {
    void poll(id, false)
    return
  }
  cancel(id)
  delete snapshots[id]
  broadcast()
}

/** Start over for a provider whose login just changed: a fetch still running belongs to
 *  the old one. */
export async function repoll(id: ProviderId): Promise<void> {
  cancel(id)
  if (getSettings().enabledProviders[id]) await poll(id, true)
}

/** (Re)start the timer, picking up the current refresh interval. */
export function schedulePolling(): void {
  if (timer) clearInterval(timer)
  const ms = Math.max(15, getSettings().refreshSeconds) * 1000
  timer = setInterval(() => void pollOnce(), ms)
}

export function startPolling(): void {
  schedulePolling()
  void pollOnce()
}

/** Stop the timer and tear down everything the collectors hold. */
export function stopPolling(): void {
  if (timer) clearInterval(timer)
  timer = null
  PROVIDER_IDS.forEach(cancel)
}
