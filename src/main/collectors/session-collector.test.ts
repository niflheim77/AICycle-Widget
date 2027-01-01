import { beforeEach, describe, it, expect, vi } from 'vitest'
import { FetchResult, UsageSnapshot } from './types'

const saved = vi.hoisted(() => ({ snap: null as any }))
vi.mock('./last-good', () => ({
  remember: (snap: UsageSnapshot) => { saved.snap = snap },
  recall: (_id: string, note?: string) => saved.snap && { ...saved.snap, stale: true, note }
}))
import { sessionCollector } from './session-collector'

const reading = (utilization: number): FetchResult<UsageSnapshot> => ({
  kind: 'ok',
  data: {
    provider: 'claude', available: true, stale: false, source: 'api', fetched_at: new Date().toISOString(),
    windows: [{ window_type: 'five_hour', utilization }]
  }
})

describe('sessionCollector', () => {
  let signedIn = true, loggingIn = false
  const fetch = vi.fn<() => Promise<FetchResult<UsageSnapshot>>>()
  let collect: (force: boolean) => Promise<UsageSnapshot>

  beforeEach(() => {
    vi.useFakeTimers()
    saved.snap = null
    signedIn = true
    loggingIn = false
    fetch.mockReset().mockResolvedValue(reading(0.1))
    collect = sessionCollector({
      id: 'claude', interval: 25_000, signedIn: () => signedIn, loggingIn: () => loggingIn,
      prompt: 'claude.loginPrompt', expired: 'claude.sessionExpired', fetch
    })
  })

  it('reuses a recent reading unless the user asked for a new one', async () => {
    await collect(false)
    await collect(false)
    expect(fetch).toHaveBeenCalledTimes(1)
    await collect(true)
    expect(fetch).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(25_000)
    await collect(false)
    expect(fetch).toHaveBeenCalledTimes(3)
  })

  // Being offline used to be reported as an expired session, login button and all.
  it('keeps the last value through a failure, without asking for a login', async () => {
    await collect(false)
    fetch.mockResolvedValue({ kind: 'failed' })
    const snap = await collect(true)
    expect(snap).toMatchObject({ available: true, stale: true, windows: [{ utilization: 0.1 }] })
    expect(snap.needsLogin).toBeFalsy()
  })

  it('does not ask for a login when it fails with nothing to fall back on', async () => {
    fetch.mockResolvedValue({ kind: 'failed' })
    const snap = await collect(false)
    expect(snap).toMatchObject({ available: false })
    expect(snap.needsLogin).toBeFalsy()
  })

  it('tries again on the very next poll after a failure', async () => {
    await collect(false)
    fetch.mockResolvedValueOnce({ kind: 'failed' })
    await collect(true)
    expect(await collect(false)).toMatchObject({ stale: false })
  })

  it('asks for a login once the service refuses the session', async () => {
    fetch.mockResolvedValue({ kind: 'expired' })
    expect(await collect(false)).toMatchObject({ available: false, needsLogin: true })
  })

  it('forgets the reading on logout, recent or not', async () => {
    await collect(false)
    signedIn = false
    expect(await collect(false)).toMatchObject({ available: false, needsLogin: true })
  })

  it('drops a result that arrives after the user logged out', async () => {
    fetch.mockImplementation(async () => { signedIn = false; return reading(0.5) })
    expect(await collect(false)).toMatchObject({ available: false, needsLogin: true })
    expect(saved.snap).toBeNull()
  })

  // Polling during a login used to put the dead cookie back, closing the window.
  it('does not touch the session while the login window is open', async () => {
    fetch.mockResolvedValue({ kind: 'expired' })
    const prompt = await collect(false)
    loggingIn = true
    expect(await collect(true)).toBe(prompt)
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
