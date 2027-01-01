import { session as eSession, BrowserWindow, safeStorage } from 'electron'
import Store from 'electron-store'
import { FetchResult, UsageSnapshot, UsageWindow, ExtraUsage } from './types'
import { loginOpen, openLoginWindow } from './login-window'
import { t } from '../../shared/i18n'
import {
  frac, isClaudeSignedOut, parseResetTickets, ResetTickets, parseCloudCredits, CloudCredits, fmtDollars
} from './usage-math'

// Uses the same approach as claude-usage-widget: a real claude.ai browser
// session (sessionKey cookie). The claude.ai web endpoints are what the web app
// itself calls, so they are not throttled like api.anthropic.com/oauth/usage.

const PARTITION = 'persist:claudeweb'
const ORIGIN = 'https://claude.ai'
const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

const secretStore = new Store<{ sessionKey_encrypted?: string; sessionKey?: string; connected?: boolean }>({
  name: 'aicycle-secret'
})

let cachedOrgId: string | null = null
let fetchWin: BrowserWindow | null = null

function getSession() {
  const ses = eSession.fromPartition(PARTITION)
  ses.setUserAgent(CHROME_UA)
  return ses
}

export function hasSession(): boolean {
  // The login cookie lives in the persistent partition (survives restarts), so
  // "logged in" is tracked by a flag, independent of safeStorage decryptability.
  return !!secretStore.get('connected')
}

/** The key captured at login, for putting the cookie back should it ever go missing. */
function readSessionKey(): string | null {
  const enc = secretStore.get('sessionKey_encrypted')
  if (!enc || !safeStorage.isEncryptionAvailable()) return null
  try { return safeStorage.decryptString(Buffer.from(enc, 'base64')) } catch { return null }
}

/** Only ever kept encrypted. Where that is not possible no copy is made: day to day
 *  the cookie in the partition is all that is used. */
function storeSessionKey(key: string) {
  secretStore.delete('sessionKey')
  secretStore.delete('sessionKey_encrypted')
  try {
    if (safeStorage.isEncryptionAvailable()) {
      secretStore.set('sessionKey_encrypted', safeStorage.encryptString(key).toString('base64'))
    }
  } catch { /* encryption best-effort */ }
  secretStore.set('connected', true)
}

const COOKIE_TTL = 365 * 24 * 3600

async function setSessionCookie(value: string) {
  // expirationDate makes it a persistent cookie so it survives app restarts
  // (claude.ai sets sessionKey as a session cookie, which would otherwise vanish).
  await getSession().cookies.set({
    url: ORIGIN, name: 'sessionKey', value,
    domain: '.claude.ai', secure: true, httpOnly: true,
    expirationDate: Math.floor(Date.now() / 1000) + COOKIE_TTL
  })
}

export async function clearSession(): Promise<void> {
  secretStore.delete('sessionKey_encrypted')
  secretStore.delete('sessionKey')
  secretStore.delete('connected')
  cachedOrgId = null
  await getSession().clearStorageData({ storages: ['cookies'] })
}

/** Make sure the login cookie is there and outlives the app: claude.ai sets it as a
 *  session cookie, which would be gone after a restart. One already in place is left
 *  alone. Writing it again on every poll looked like a fresh login to an open login
 *  window, which then closed itself with the expired key. */
async function ensureCookie(): Promise<void> {
  const inTheClear = secretStore.get('sessionKey') // how v0.1.11 and older kept it
  const held = (await getSession().cookies.get({ url: ORIGIN, name: 'sessionKey' })).filter((c) => c.value)
  if (!held.length) {
    const key = inTheClear ?? readSessionKey()
    if (key) await setSessionCookie(key)
  } else if (held.every((c) => c.session)) {
    await setSessionCookie(held[0].value)
  }
  if (inTheClear) storeSessionKey(inTheClear)
}

/** A window whose render process died still reports isDestroyed() === false, so
 *  the webContents has to be checked too. Using such a window is what turns a
 *  reaped renderer (e.g. after the machine sleeps) into a native crash. */
function alive(w: BrowserWindow | null): w is BrowserWindow {
  return !!w && !w.isDestroyed() && !w.webContents.isDestroyed()
}

/** Drop the hidden fetch window; it is recreated on the next fetch. */
export function closeFetchWindow(): void {
  const w = fetchWin
  fetchWin = null
  if (!w) return
  setImmediate(() => { try { if (!w.isDestroyed()) w.destroy() } catch { /* already gone */ } })
}

async function ensureWin(): Promise<BrowserWindow> {
  if (alive(fetchWin)) return fetchWin
  closeFetchWindow()
  fetchWin = new BrowserWindow({
    show: false,
    webPreferences: { partition: PARTITION, offscreen: false, javascript: true }
  })
  fetchWin.webContents.on('render-process-gone', () => closeFetchWindow())
  return fetchWin
}

class SignedOut extends Error {}

/** Navigate the hidden window to a claude.ai JSON endpoint and parse the body. */
async function fetchJson(w: BrowserWindow, url: string): Promise<any> {
  await w.loadURL(url)
  const txt: string = await w.webContents.executeJavaScript('document.body.innerText')
  const body = JSON.parse(txt)
  if (isClaudeSignedOut(body)) throw new SignedOut()
  return body
}

async function getOrgId(w: BrowserWindow): Promise<string> {
  if (cachedOrgId) return cachedOrgId
  const data = await fetchJson(w, `${ORIGIN}/api/organizations`)
  const orgs: any[] = Array.isArray(data) ? data : []
  const chat = orgs.filter((o) => o.capabilities?.includes('chat'))
  const def = chat.find((o) => o.raven_type === 'team') ?? chat[0] ?? orgs[0]
  const id: string | undefined = def?.uuid ?? def?.id
  if (!id) throw new Error('no organization in the response')
  cachedOrgId = id
  return id
}

function mapWindow(type: UsageWindow['window_type'], src: any, label: string): UsageWindow | null {
  if (!src || typeof src !== 'object') return null
  return {
    window_type: type,
    utilization: frac(src.utilization),
    used: src.used ?? src.used_credits,
    limit: src.limit,
    remaining: src.remaining,
    resets_at: src.resets_at ?? src.reset_at,
    label
  }
}

function mapExtra(overage: any, prepaid: any): ExtraUsage | undefined {
  if (!overage && !prepaid) return undefined
  const limitCents = overage?.monthly_credit_limit ?? overage?.spend_limit_amount_cents
  const usedCents = overage?.used_credits ?? overage?.balance_cents
  const balance = prepaid?.amount != null ? prepaid.amount / 100 : undefined
  return {
    used: usedCents != null ? usedCents / 100 : 0,
    limit: limitCents != null ? limitCents / 100 : undefined,
    balance,
    currency: overage?.currency ?? prepaid?.currency ?? 'USD',
    enabled: overage?.is_enabled ?? (usedCents != null)
  }
}

/** The detail box is ~210px wide, and the amount, the label and the date do not
 *  reliably fit one line together ("Cloud session credits: $62.50 of $100 left ·
 *  expires 11/5" is ~260px in English and as wide in Korean), so wrapping decided
 *  where the date landed. The expiry gets its own indented line instead. An em
 *  space is used for the indent because HTML collapses ordinary leading spaces. */
const INDENT = ' '

/** e.g. ["Limit resets: 1 of 1 left", "  expires 10/23"] — the same kind of line
 *  Codex shows for its reset credits. The expiry is left out once none remain. */
function formatResetTickets(rt: ResetTickets): string[] {
  const lines = [t('claude.resetTickets', rt.left, rt.total)]
  if (rt.expiresAt && rt.left > 0) lines.push(INDENT + t('claude.resetExpires', shortDate(rt.expiresAt)))
  return lines
}

/** e.g. ["Cloud session credits: $100 of $100 left", "  expires 11/5"]. */
function formatCloudCredits(c: CloudCredits): string[] {
  const lines = [t('claude.cloudCredits', fmtDollars(c.limit), fmtDollars(c.remaining))]
  if (c.expiresAt && c.remaining > 0) lines.push(INDENT + t('claude.resetExpires', shortDate(c.expiresAt)))
  return lines
}

/** month/day only, in local time — the same short form the reset clocks use. */
function shortDate(iso: string): string {
  const d = new Date(iso)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

/** Claude usage from claude.ai. */
export async function collectClaudeWeb(): Promise<FetchResult<UsageSnapshot>> {
  try {
    await ensureCookie().catch(() => { /* best effort: the partition normally has it */ })
    // One window for the whole run: if it is torn down meanwhile, the run ends with it
    // instead of carrying on in the window of the run that replaced it.
    const w = await ensureWin()
    const orgUrl = `${ORIGIN}/api/organizations/${await getOrgId(w)}`
    const usageUrl = `${orgUrl}/usage`
    // `cedar_ember=1` is the flag claude.ai's own Settings → Usage page sends to get
    // the limit-reset tickets added to the same response; without it that field is
    // null. The name is an internal one Anthropic may rotate, and an unrecognised
    // flag is rejected outright (400 with an error body), so if the flagged call does
    // not come back with usage windows, fall back to the plain call. Reset tickets
    // are the only thing lost; the usage numbers never depend on the flag.
    let usage = await fetchJson(w, `${usageUrl}?cedar_ember=1`).catch(() => null)
    if (!usage?.five_hour && !usage?.seven_day) usage = await fetchJson(w, usageUrl)

    const windows: UsageWindow[] = []
    const push = (w: UsageWindow | null) => { if (w) windows.push(w) }
    push(mapWindow('five_hour', usage.five_hour, t('w.5h')))
    push(mapWindow('seven_day', usage.seven_day, t('w.7d')))
    push(mapWindow('seven_day_opus', usage.seven_day_opus, t('w.7dOpus')))
    if (windows.length === 0) throw new Error('no usage windows in the response')

    // Sequential — fetchJson shares one hidden window, so parallel loadURL
    // calls would clobber each other.
    const overage = await fetchJson(w, `${orgUrl}/overage_spend_limit`).catch(() => null)
    const prepaid = await fetchJson(w, `${orgUrl}/prepaid/credits`).catch(() => null)

    // Both live in the /usage response under internal, obfuscated names — the reset
    // tickets under `cedar_ember` (only present with the flag above) and the cloud
    // session credits under `iguana_necktie`. If either is renamed its line simply
    // stops appearing.
    const info: string[] = []
    const tickets = parseResetTickets(usage.cedar_ember)
    if (tickets) info.push(...formatResetTickets(tickets))
    const cloud = parseCloudCredits(usage.iguana_necktie)
    if (cloud) info.push(...formatCloudCredits(cloud))

    return {
      kind: 'ok',
      data: {
        provider: 'claude',
        available: true,
        windows,
        extraUsage: mapExtra(overage, prepaid),
        extraInfo: info.length ? info : undefined,
        plan: usage.plan?.name ?? usage.subscription,
        fetched_at: new Date().toISOString(),
        stale: false,
        source: 'api'
      }
    }
  } catch (e) {
    cachedOrgId = null // look it up again: the account may no longer have that organization
    return { kind: e instanceof SignedOut ? 'expired' : 'failed' }
  }
}

export const claudeLoginOpen = (): boolean => loginOpen(PARTITION)

/** Open claude.ai login; resolves true once a new sessionKey cookie is captured. */
export async function loginClaude(): Promise<boolean> {
  const { cookies } = getSession()
  // The old key is taken out first: with one that still works, the login page would go
  // straight to the chats and never hand out a new one.
  let previous: string | undefined
  if (!claudeLoginOpen()) {
    previous = (await cookies.get({ url: ORIGIN, name: 'sessionKey' }))[0]?.value
    await cookies.remove(ORIGIN, 'sessionKey')
  }
  const old = [previous, readSessionKey()]
  const page = { partition: PARTITION, url: `${ORIGIN}/login`, title: t('login.title', 'Claude'), width: 1000, height: 760 }
  const ok = await openLoginWindow(page, (_win, done) => {
    const onChanged = (_e: unknown, cookie: Electron.Cookie, _cause: string, removed: boolean) => {
      if (removed || cookie.name !== 'sessionKey' || !cookie.domain?.includes('claude.ai')) return
      if (!cookie.value || old.includes(cookie.value)) return
      stop()
      storeSessionKey(cookie.value)
      cachedOrgId = null
      setSessionCookie(cookie.value).catch(() => { /* still valid until the app quits */ }).then(done)
    }
    const stop = () => { cookies.removeListener('changed', onChanged) }
    cookies.on('changed', onChanged)
    return stop
  })
  // Backed out of: put the old key back, in case nothing was wrong with it.
  if (!ok && previous && hasSession()) await setSessionCookie(previous)
  return ok
}
