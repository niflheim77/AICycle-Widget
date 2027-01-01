import { session as eSession, BrowserWindow } from 'electron'
import Store from 'electron-store'
import { FetchResult, UsageSnapshot } from './types'
import { loginOpen, openLoginWindow } from './login-window'
import { windowLabel } from './usage-math'
import { t } from '../../shared/i18n'

// Grok usage via a real grok.com browser session, the same approach used for
// claude.ai. The web app asks its own backend for the quota of the current
// window:
//   POST https://grok.com/rest/rate-limits  {requestKind, modelName}
//   -> { windowSizeSeconds, remainingQueries, totalQueries }
// The request is issued from inside the page so it is same-origin and carries
// the session cookies, whatever they happen to be named.

const PARTITION = 'persist:grokweb'
const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

// The endpoint is per-model; try newest first and keep the first one that answers.
const MODELS = ['grok-4-1', 'grok-4', 'grok-3']

const store = new Store<{ grokConnected?: boolean; grokModel?: string; grokWindowStart?: number }>({
  name: 'aicycle-secret'
})

let win: BrowserWindow | null = null

export function hasGrokSession(): boolean {
  return !!store.get('grokConnected')
}

export async function clearGrokSession(): Promise<void> {
  store.delete('grokConnected')
  store.delete('grokModel')
  store.delete('grokWindowStart')
  await eSession.fromPartition(PARTITION).clearStorageData({ storages: ['cookies'] })
}

/** A reaped render process leaves isDestroyed() false on the window itself. */
function alive(w: BrowserWindow | null): w is BrowserWindow {
  return !!w && !w.isDestroyed() && !w.webContents.isDestroyed()
}

export function closeGrokWindow(): void {
  const w = win
  win = null
  if (!w) return
  setImmediate(() => { try { if (!w.isDestroyed()) w.destroy() } catch { /* already gone */ } })
}

async function ensureWin(): Promise<BrowserWindow> {
  if (alive(win)) return win
  closeGrokWindow()
  eSession.fromPartition(PARTITION).setUserAgent(CHROME_UA)
  win = new BrowserWindow({ show: false, webPreferences: { partition: PARTITION } })
  win.webContents.on('render-process-gone', () => closeGrokWindow())
  return win
}

interface RateLimit { windowSizeSeconds?: number; remainingQueries?: number; totalQueries?: number }

/** Ask the page to call its own rate-limit endpoint for one model. The status is 0 when
 *  no answer came back at all; without a login grok.com answers 401. */
async function queryModel(w: BrowserWindow, model: string): Promise<{ status: number; limit: RateLimit | null }> {
  const script = `
    fetch('/rest/rate-limits', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ requestKind: 'DEFAULT', modelName: ${JSON.stringify(model)} })
    }).then(async r => ({ status: r.status, body: await r.text() })).catch(() => null)`
  try {
    const res: { status: number; body: string } | null = await w.webContents.executeJavaScript(script)
    if (!res) return { status: 0, limit: null }
    const j = res.status === 200 ? JSON.parse(res.body) as RateLimit : null
    return { status: res.status, limit: typeof j?.totalQueries === 'number' ? j : null }
  } catch {
    return { status: 0, limit: null }
  }
}

/** Estimate when the quota window rolls over. The endpoint reports the window
 *  length but no reset time, so remember when this window was first seen partly
 *  used and add the length to it. Cleared whenever the quota is full again. */
function estimateReset(rl: RateLimit): string | undefined {
  const size = rl.windowSizeSeconds
  const used = (rl.totalQueries ?? 0) - (rl.remainingQueries ?? 0)
  if (!size) return undefined
  if (used <= 0) {
    store.delete('grokWindowStart')
    return undefined
  }
  let start = store.get('grokWindowStart')
  if (!start || Date.now() - start > size * 1000) {
    start = Date.now()
    store.set('grokWindowStart', start)
  }
  return new Date(start + size * 1000).toISOString()
}

/** Grok usage from grok.com. */
export async function collectGrokWeb(): Promise<FetchResult<UsageSnapshot>> {
  try {
    const w = await ensureWin()
    // Load the origin so the fetch below is same-origin and carries the session.
    await w.loadURL('https://grok.com/')
    await new Promise((r) => setTimeout(r, 1500))

    const preferred = store.get('grokModel')
    const order = preferred ? [preferred, ...MODELS.filter((m) => m !== preferred)] : MODELS
    let rl: RateLimit | null = null
    let model = ''
    let refused = false
    for (const m of order) {
      const { status, limit } = await queryModel(w, m)
      if (limit) { rl = limit; model = m; break }
      if (status === 401) refused = true
    }
    if (!rl) return { kind: refused ? 'expired' : 'failed' }
    store.set('grokModel', model)

    const total = rl.totalQueries ?? 0
    const remaining = rl.remainingQueries ?? 0
    const used = Math.max(total - remaining, 0)
    return {
      kind: 'ok',
      data: {
        provider: 'grok',
        available: true,
        windows: [{
          window_type: 'daily',
          utilization: total > 0 ? Math.min(used / total, 1) : 0,
          used,
          limit: total,
          remaining,
          resets_at: estimateReset(rl),
          label: windowLabel(rl.windowSizeSeconds) ?? t('w.grok')
        }],
        extraInfo: [t('grok.model', model), t('grok.queries', `${used} / ${total}`)],
        fetched_at: new Date().toISOString(),
        stale: false,
        source: 'api'
      }
    }
  } catch {
    return { kind: 'failed' }
  }
}

export const grokLoginOpen = (): boolean => loginOpen(PARTITION)

/** Open grok.com for login; resolves once the rate-limit endpoint answers. */
export function loginGrok(): Promise<boolean> {
  eSession.fromPartition(PARTITION).setUserAgent(CHROME_UA)
  const page = { partition: PARTITION, url: 'https://grok.com/', title: t('login.title', 'Grok'), width: 1000, height: 800 }
  return openLoginWindow(page, (loginWin, done) => {
    const check = async () => {
      for (const m of MODELS) {
        if (!(await queryModel(loginWin, m)).limit) continue
        store.set('grokConnected', true)
        store.set('grokModel', m)
        done()
        return
      }
    }
    // Re-check after each navigation: the session only works once sign-in lands.
    loginWin.webContents.on('did-finish-load', () => { void check() })
    return () => {}
  })
}
