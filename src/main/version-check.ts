import { app, net } from 'electron'
import { getSettings } from './settings'
import { isNewer } from './version'

// Asks GitHub once a day whether a newer release is out, and says so. Getting it is left
// to the user: the builds are not code-signed, so nothing is downloaded or installed here.

const REPO = 'niflheim77/AICycle-Widget'
const LATEST = `https://api.github.com/repos/${REPO}/releases/latest`
/** Spelled out rather than taken from the answer, which could then send the user anywhere. */
export const RELEASES_PAGE = `https://github.com/${REPO}/releases`

const DAY = 24 * 3600 * 1000
/** The network often needs a moment after the computer started or woke up. */
const SETTLE = 60 * 1000
const TIMEOUT = 30 * 1000

let timer: NodeJS.Timeout | null = null
let lastTry = 0
let found: string | null = null
let tell: (version: string | null) => void = () => {}

/** The newer release that is out, such as "v0.1.13", or null. */
export function getNewVersion(): string | null {
  return found
}

/** `cb` is called whenever the answer of getNewVersion changes. */
export function onNewVersion(cb: (version: string | null) => void): void {
  tell = cb
}

function show(version: string | null): void {
  if (version === found) return
  found = version
  tell(version)
}

async function check(): Promise<void> {
  lastTry = Date.now()
  startVersionChecks() // sets the next one, whatever becomes of this one
  try {
    // Left to itself, Electron also sends the operating system, this app's version, the
    // user's language, and any cookie or cache tag that came with an earlier answer.
    const res = await net.fetch(LATEST, {
      headers: { Accept: 'application/vnd.github+json', 'Accept-Language': 'en', 'User-Agent': 'AICycle-Widget' },
      credentials: 'omit',
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT)
    })
    if (!res.ok) return
    const { tag_name: tag } = await res.json()
    if (getSettings().checkVersion) show(isNewer(tag, app.getVersion()) ? tag : null)
  } catch { /* offline, or GitHub is: there is always the next turn */ }
}

/** (Re)start the timer. The day is counted by the clock: a timer may stand still while
 *  the computer sleeps, or go off on waking, before the network is back. */
export function startVersionChecks(): void {
  stopVersionChecks()
  if (!getSettings().checkVersion) return
  timer = setTimeout(() => void check(), Math.max(lastTry + DAY - Date.now(), SETTLE))
}

export function stopVersionChecks(): void {
  if (timer) clearTimeout(timer)
  timer = null
}

/** The setting was switched. Turning it on looks right away; turning it off also takes
 *  back what was found. */
export function versionCheckSwitched(on: boolean): void {
  if (on) {
    void check()
    return
  }
  stopVersionChecks()
  show(null)
}
