import os from 'os'
import path from 'path'
import { UsageSnapshot, emptySnapshot } from './types'
import { collectCodexWeb } from './codex-web'
import { sessionTokens } from './codex-sessions'
import { forget, lastGood, recall, remember } from './last-good'
import { isSpuriousZero } from './usage-math'
import { t } from '../../shared/i18n'

const SESSIONS = path.join(os.homedir(), '.codex', 'sessions')
const HOUR = 3600 * 1000
const WEB_INTERVAL = 90 * 1000

let last: UsageSnapshot | null = null
let lastTry = 0
let zeroBlip = false

function fmtTok(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M'
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'k'
  return String(n)
}

/** Official usage via chatgpt.com (same data as OpenTokenMonitor), or null when there is
 *  none to show. `note` says why, for the card that falls back to local counts. */
async function official(): Promise<{ snap: UsageSnapshot | null; note: string }> {
  const res = await collectCodexWeb()
  if (res.kind === 'signedOut') {
    forget('codex') // whatever was saved belongs to an account no longer signed in here
    return { snap: null, note: t('codex.loginNeeded') }
  }
  if (res.kind !== 'ok') {
    const expired = res.kind === 'expired'
    if (!expired) lastTry = 0 // nothing to pace: try again on the next poll
    return {
      snap: recall('codex', t(expired ? 'codex.expired' : 'state.lastValue')),
      note: t(expired ? 'codex.expired' : 'state.retrying')
    }
  }

  if (!zeroBlip && isSpuriousZero(res.data.windows, lastGood('codex'))) {
    // Hold the saved values for one poll; accept the zeros if they repeat.
    zeroBlip = true
    return { snap: recall('codex'), note: '' }
  }
  zeroBlip = false
  const snap: UsageSnapshot = {
    provider: 'codex',
    available: true,
    windows: res.data.windows,
    plan: res.data.plan,
    extraInfo: res.data.info,
    fetched_at: new Date().toISOString(),
    stale: false,
    source: 'api'
  }
  remember(snap)
  return { snap, note: '' }
}

export async function collectCodex(force: boolean): Promise<UsageSnapshot> {
  if (last && !force && Date.now() - lastTry < WEB_INTERVAL) return last
  lastTry = Date.now()

  const [{ snap, note }, tokens] = await Promise.all([
    official(),
    sessionTokens(SESSIONS, [5 * HOUR, 7 * 24 * HOUR])
  ])
  if (snap) {
    // The local counts are added here and never saved, so they cannot pile up.
    const local = tokens
      ? [t('codex.localTokens5h', fmtTok(tokens[0])), t('codex.localTokens7d', fmtTok(tokens[1]))]
      : []
    last = { ...snap, extraInfo: [...(snap.extraInfo ?? []), ...local] }
  } else if (tokens) {
    last = {
      provider: 'codex',
      available: true,
      windows: [
        { window_type: 'five_hour', utilization: 0, used: tokens[0], label: t('w.5hLocal') },
        { window_type: 'seven_day', utilization: 0, used: tokens[1], label: t('w.7dLocal') }
      ],
      fetched_at: new Date().toISOString(),
      stale: false,
      source: 'local',
      note
    }
  } else {
    last = emptySnapshot('codex', note || t('codex.noData'))
  }
  return last
}
