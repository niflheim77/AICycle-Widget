import { execFile } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { UsageSnapshot, emptySnapshot } from './types'
import { recall, remember } from './last-good'
import { isAgySignedOut, parseGeminiQuota } from './gemini-quota'
import { t } from '../../shared/i18n'

// Gemini usage via Antigravity's own command-line tool. `agy usage --json` is the
// documented way to read an account's quota from a script: it uses the sign-in
// Antigravity keeps in the system keyring, so it works with the IDE closed, and it
// costs no quota itself. Up to Antigravity 2.1 the widget asked the IDE's local
// language server instead; current versions no longer run one.

// Each call starts a large program for a few seconds, so go easy on it.
const INTERVAL = 5 * 60 * 1000
const TIMEOUT = 30 * 1000

let last: UsageSnapshot | null = null
let lastTry = 0
/** The copy already known to have the `usage` command. */
let supported: string | null = null

/** Where the tool can be: put there by the IDE, by the install script, by Homebrew,
 *  or anywhere on PATH. The folders are spelled out because an app started from the
 *  desktop does not get the PATH a terminal has. */
function findCli(): string | null {
  const home = os.homedir()
  const dirs = [
    path.join(home, '.gemini', 'bin'),
    path.join(home, '.local', 'bin'),
    path.join(process.env.LOCALAPPDATA ?? home, 'agy', 'bin'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
    ...(process.env.PATH ?? '').split(path.delimiter).filter((d) => path.isAbsolute(d))
  ]
  const name = process.platform === 'win32' ? 'agy.exe' : 'agy'
  return dirs.map((d) => path.join(d, name)).find((f) => fs.existsSync(f)) ?? null
}

/** Run the tool and return its exit code and output. Left to itself it writes a new log
 *  file on every start and looks for updates; neither belongs in a background poll. Its
 *  own folder serves as the working directory, so that it finds no project there. */
function run(cli: string, args: string[]): Promise<{ code: unknown; out: string; err: string }> {
  return new Promise((resolve) => {
    const child = execFile(cli, ['--log-file', os.devNull, ...args], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: TIMEOUT,
      cwd: path.dirname(cli),
      env: { ...process.env, AGY_CLI_DISABLE_AUTO_UPDATE: '1' }
    }, (failure, out, err) => resolve({ code: failure ? failure.code : 0, out, err }))
    child.stdin?.end()
  })
}

interface Reading {
  snap: UsageSnapshot
  /** Ask again on the next poll instead of waiting out the interval. */
  retrySoon?: boolean
}

async function read(): Promise<Reading> {
  const failed = (): Reading => ({
    snap: recall('antigravity', t('state.lastValue')) ?? emptySnapshot('antigravity', t('state.retrying')),
    retrySoon: true
  })

  const cli = findCli()
  if (!cli) return { snap: emptySnapshot('antigravity', t('ag.install')), retrySoon: true }
  if (supported !== cli) {
    // Versions before 1.5.22 have no `usage` command, and might take the word for a
    // prompt. Asking for its help page is safe on any of them.
    const { code } = await run(cli, ['help', 'usage'])
    if (typeof code !== 'number') return failed() // it did not even run
    if (code !== 0) return { snap: emptySnapshot('antigravity', t('ag.install')) }
    supported = cli
  }

  const quota = parseGeminiQuota((await run(cli, ['usage', '--json'])).out)
  if (!quota) {
    const { err } = await run(cli, ['login', '--status'])
    return isAgySignedOut(err) ? { snap: emptySnapshot('antigravity', t('ag.signIn')) } : failed()
  }
  if (!quota.windows.length) return { snap: emptySnapshot('antigravity') }

  const info = [...(quota.models ? [t('ag.models', quota.models)] : []), ...quota.others]
  const snap: UsageSnapshot = {
    provider: 'antigravity',
    available: true,
    windows: quota.windows,
    extraInfo: info.length ? info : undefined,
    fetched_at: new Date().toISOString(),
    stale: false,
    source: 'api'
  }
  remember(snap)
  return { snap }
}

export async function collectAntigravity(force: boolean): Promise<UsageSnapshot> {
  if (last && !force && Date.now() - lastTry < INTERVAL) return last
  lastTry = Date.now()
  const { snap, retrySoon } = await read()
  if (retrySoon) lastTry = 0 // nothing to pace: try again on the next poll
  return (last = snap)
}
