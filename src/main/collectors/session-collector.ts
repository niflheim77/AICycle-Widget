import { FetchResult, ProviderId, UsageSnapshot, emptySnapshot } from './types'
import { recall, remember } from './last-good'
import { t } from '../../shared/i18n'

interface SessionProvider {
  id: ProviderId
  /** How long a good reading is reused, in ms. */
  interval: number
  signedIn: () => boolean
  /** A login window is open right now. */
  loggingIn: () => boolean
  /** Message keys: never logged in / the login has run out. */
  prompt: string
  expired: string
  fetch: () => Promise<FetchResult<UsageSnapshot>>
}

/** Claude and Grok are both read through a browser login, so they follow one set of
 *  rules. The login button appears only when there is no login or the service refused
 *  it; any other failure keeps the last reading on screen, marked as cached. */
export function sessionCollector(p: SessionProvider): (force: boolean) => Promise<UsageSnapshot> {
  let last: UsageSnapshot | null = null
  let readAt = 0

  const askToLogIn = (key: string): UsageSnapshot => ({ ...emptySnapshot(p.id, t(key)), needsLogin: true })

  return async (force) => {
    // Checked before anything is reused, so logging out empties the card at once.
    if (!p.signedIn()) {
      last = null
      return askToLogIn(p.prompt)
    }
    // While someone is typing into the login window, leave its cookies alone.
    if (last && (p.loggingIn() || (!force && Date.now() - readAt < p.interval))) return last

    const startedAt = Date.now()
    const res = await p.fetch()
    if (!p.signedIn()) return askToLogIn(p.prompt) // logged out while this was under way
    readAt = res.kind === 'ok' ? startedAt : 0
    if (res.kind === 'ok') {
      remember(res.data)
      last = res.data
    } else if (res.kind === 'failed') {
      last = recall(p.id, t('state.lastValue')) ?? emptySnapshot(p.id, t('state.retrying'))
    } else {
      last = askToLogIn(p.expired)
    }
    return last
  }
}
