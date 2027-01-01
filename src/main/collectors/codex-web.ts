import fs from 'fs'
import os from 'os'
import path from 'path'
import { session as eSession, BrowserWindow } from 'electron'
import { FetchResult, UsageWindow } from './types'
import { parseCodexWindow } from './usage-math'
import { t } from '../../shared/i18n'

// Fetch official Codex/ChatGPT usage like OpenTokenMonitor's bearer_fetcher:
//   GET https://chatgpt.com/backend-api/codex/usage  (Bearer from ~/.codex/auth.json)
//   -> rate_limit.primary_window / secondary_window { used_percent, reset_at }
// chatgpt.com is Cloudflare-protected, so a raw Node fetch gets a 403 challenge
// page. We run the request inside a hidden Chromium window (which clears the
// challenge) the same way the claude.ai fetch works.

const AUTH = path.join(os.homedir(), '.codex', 'auth.json')
const PARTITION = 'persist:codexweb'
const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

let win: BrowserWindow | null = null
let primed = false

function readAuth(): { token: string; account?: string } | null {
  try {
    const a = JSON.parse(fs.readFileSync(AUTH, 'utf8'))
    const token = a?.tokens?.access_token ?? a?.tokens?.accessToken ?? a?.access_token
    if (!token) return null
    return { token, account: a?.tokens?.account_id }
  } catch {
    return null
  }
}

/** See claude-web: a dead render process leaves isDestroyed() false on the window. */
function alive(w: BrowserWindow | null): w is BrowserWindow {
  return !!w && !w.isDestroyed() && !w.webContents.isDestroyed()
}

/** Drop the hidden window; the next fetch recreates and re-primes it. */
export function closeCodexWindow(): void {
  const w = win
  win = null
  primed = false
  if (!w) return
  setImmediate(() => { try { if (!w.isDestroyed()) w.destroy() } catch { /* already gone */ } })
}

async function ensureWin(): Promise<BrowserWindow> {
  if (alive(win)) return win
  closeCodexWindow()
  eSession.fromPartition(PARTITION).setUserAgent(CHROME_UA)
  win = new BrowserWindow({ show: false, webPreferences: { partition: PARTITION } })
  win.webContents.on('render-process-gone', () => closeCodexWindow())
  return win
}

export interface CodexWeb { windows: UsageWindow[]; plan?: string; info: string[] }

/** Codex usage from chatgpt.com. */
export async function collectCodexWeb(): Promise<FetchResult<CodexWeb>> {
  const auth = readAuth()
  if (!auth) return { kind: 'signedOut' }
  try {
    const w = await ensureWin()
    // Load the origin so Chromium clears the Cloudflare challenge.
    const loadOrigin = async (settle: number) => {
      await w.loadURL('https://chatgpt.com/')
      await new Promise((r) => setTimeout(r, settle))
    }
    if (!primed) {
      await loadOrigin(2500)
      if (w === win) primed = true
    }
    // Omit chatgpt-account-id entirely when unknown: sending it empty makes the
    // backend answer for the wrong (default) account context — 0% usage with a
    // full reset window — which flashed bogus values in the widget.
    const headers: Record<string, string> = { Authorization: `Bearer ${auth.token}`, Accept: 'application/json' }
    if (auth.account) headers['chatgpt-account-id'] = auth.account
    const script = `
      fetch('https://chatgpt.com/backend-api/codex/usage', { headers: ${JSON.stringify(headers)} })
        .then(async r => ({ status: r.status, body: await r.text() }))
        .catch(() => null)`
    const ask = (): Promise<{ status: number; body: string } | null> => w.webContents.executeJavaScript(script)
    const answered = (r: { status: number; body: string } | null) =>
      r?.status === 401 || (r?.status === 200 && r.body.trimStart().startsWith('{'))

    let res = await ask()
    if (!answered(res)) {
      // Challenge not cleared yet — reload origin and retry once.
      await loadOrigin(3500)
      res = await ask()
    }
    if (!res || !answered(res)) return { kind: 'failed' }
    // The token in auth.json lasts about ten days; Codex renews it when it runs.
    if (res.status === 401) return { kind: 'expired' }
    const json = JSON.parse(res.body)
    const rl = json.rate_limit ?? json.rateLimit ?? json
    const windows: UsageWindow[] = []
    const push = (x: UsageWindow | null) => { if (x) windows.push(x) }
    push(parseCodexWindow(rl.primary_window ?? rl.primary, 'five_hour'))
    push(parseCodexWindow(rl.secondary_window ?? rl.secondary, 'seven_day'))
    if (!windows.length) return { kind: 'failed' }

    const plan = json.plan_type ? String(json.plan_type).replace(/^\w/, (c: string) => c.toUpperCase()) : undefined
    const info: string[] = []
    if (json.email) info.push(t('codex.account', json.email))
    const credits = json.credits
    if (credits) {
      if (credits.unlimited) info.push(t('codex.creditsUnlimited'))
      else info.push(t('codex.creditBalance', `${credits.balance ?? '0'}${credits.has_credits ? '' : t('codex.creditNone')}`))
    }
    const resetCredits = json.rate_limit_reset_credits?.available_count
    if (resetCredits != null) info.push(t('codex.resetCredits', resetCredits))
    return { kind: 'ok', data: { windows, plan, info } }
  } catch {
    return { kind: 'failed' }
  }
}
