import { beforeEach, describe, it, expect, vi } from 'vitest'

const m = vi.hoisted(() => ({ on: true, fetch: null as any }))
vi.mock('electron', () => ({
  app: { getVersion: () => '0.1.12' },
  net: { fetch: (...args: unknown[]) => m.fetch(...args) }
}))
vi.mock('./settings', () => ({ getSettings: () => ({ checkVersion: m.on }) }))

const MINUTE = 60_000
const HOUR = 60 * MINUTE

const release = (tag_name: unknown, status = 200) =>
  ({ ok: status === 200, status, json: async () => ({ tag_name }) })
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)

describe('version check', () => {
  const told = vi.fn()
  let check: typeof import('./version-check')

  beforeEach(async () => {
    vi.useFakeTimers()
    vi.clearAllTimers()
    vi.resetModules() // the module remembers what it found and when it last looked
    m.on = true
    m.fetch = vi.fn(async () => release('v0.1.13'))
    told.mockReset()
    check = await import('./version-check')
    check.onNewVersion(told)
  })

  it('looks a little after starting, then once a day', async () => {
    check.startVersionChecks()
    await pass(MINUTE - 1)
    expect(m.fetch).not.toHaveBeenCalled()
    await pass(1)
    expect(m.fetch).toHaveBeenCalledTimes(1)
    await pass(24 * HOUR - 1)
    expect(m.fetch).toHaveBeenCalledTimes(1)
    await pass(1)
    expect(m.fetch).toHaveBeenCalledTimes(2)
  })

  it('announces a newer release once', async () => {
    check.startVersionChecks()
    await pass(3 * 24 * HOUR)
    expect(check.getNewVersion()).toBe('v0.1.13')
    expect(told.mock.calls).toEqual([['v0.1.13']])
  })

  it('has nothing to say about the same or an older release', async () => {
    m.fetch.mockResolvedValueOnce(release('v0.1.12')).mockResolvedValue(release('v0.1.11'))
    check.startVersionChecks()
    await pass(2 * 24 * HOUR)
    expect(m.fetch).toHaveBeenCalledTimes(2)
    expect(check.getNewVersion()).toBeNull()
    expect(told).not.toHaveBeenCalled()
  })

  it('takes the notice back when that release is withdrawn', async () => {
    m.fetch.mockResolvedValueOnce(release('v0.1.13')).mockResolvedValue(release('v0.1.12'))
    check.startVersionChecks()
    await pass(2 * 24 * HOUR)
    expect(check.getNewVersion()).toBeNull()
    expect(told.mock.calls).toEqual([['v0.1.13'], [null]])
  })

  it('passes over a failure and tries again on the next day', async () => {
    m.fetch.mockRejectedValueOnce(new Error('net::ERR_INTERNET_DISCONNECTED'))
    check.startVersionChecks()
    await pass(MINUTE)
    expect(check.getNewVersion()).toBeNull()
    await pass(24 * HOUR - 1)
    expect(m.fetch).toHaveBeenCalledTimes(1)
    await pass(1)
    expect(check.getNewVersion()).toBe('v0.1.13')
  })

  it('keeps what it knows when a later check fails', async () => {
    m.fetch
      .mockResolvedValueOnce(release('v0.1.13'))
      .mockRejectedValueOnce(new Error('net::ERR_INTERNET_DISCONNECTED'))
      .mockResolvedValueOnce(release(undefined, 403)) // over the rate limit
      .mockResolvedValue({ ok: true, json: async () => { throw new SyntaxError('not JSON') } })
    check.startVersionChecks()
    await pass(4 * 24 * HOUR)
    expect(m.fetch).toHaveBeenCalledTimes(4)
    expect(check.getNewVersion()).toBe('v0.1.13')
  })

  it('asks nothing while it is switched off', async () => {
    m.on = false
    check.startVersionChecks()
    await pass(3 * 24 * HOUR)
    expect(m.fetch).not.toHaveBeenCalled()
  })

  it('stops and takes the notice back when switched off', async () => {
    check.startVersionChecks()
    await pass(MINUTE)
    m.on = false
    check.versionCheckSwitched(false)
    expect(check.getNewVersion()).toBeNull()
    expect(told).toHaveBeenLastCalledWith(null)
    await pass(3 * 24 * HOUR)
    expect(m.fetch).toHaveBeenCalledTimes(1)
  })

  it('drops an answer that arrives after it was switched off', async () => {
    let answer!: (r: unknown) => void
    m.fetch.mockReturnValue(new Promise((r) => { answer = r }))
    check.startVersionChecks()
    await pass(MINUTE)
    m.on = false
    check.versionCheckSwitched(false)
    answer(release('v0.1.13'))
    await pass(0)
    expect(check.getNewVersion()).toBeNull()
  })

  it('looks right away when switched on', async () => {
    m.on = false
    check.startVersionChecks()
    m.on = true
    check.versionCheckSwitched(true)
    await pass(0)
    expect(check.getNewVersion()).toBe('v0.1.13')
    await pass(24 * HOUR)
    expect(m.fetch).toHaveBeenCalledTimes(2)
  })

  // A timer that ran out during the night goes off on waking, before the network is
  // back. Whoever lets the computer sleep every night would never get an answer.
  it('counts the day by the clock when the computer slept', async () => {
    check.startVersionChecks()
    await pass(MINUTE)
    await pass(10 * HOUR)
    check.stopVersionChecks()
    vi.setSystemTime(Date.now() + 8 * HOUR)
    check.startVersionChecks()
    await pass(6 * HOUR - 1)
    expect(m.fetch).toHaveBeenCalledTimes(1)
    await pass(1)
    expect(m.fetch).toHaveBeenCalledTimes(2)

    check.stopVersionChecks()
    vi.setSystemTime(Date.now() + 48 * HOUR)
    check.startVersionChecks()
    await pass(MINUTE - 1)
    expect(m.fetch).toHaveBeenCalledTimes(2)
    await pass(1)
    expect(m.fetch).toHaveBeenCalledTimes(3)
  })

  // The README promises this.
  it('sends nothing that tells users or computers apart', async () => {
    check.startVersionChecks()
    await pass(MINUTE)
    expect(m.fetch).toHaveBeenCalledWith(
      'https://api.github.com/repos/niflheim77/AICycle-Widget/releases/latest',
      {
        headers: { Accept: 'application/vnd.github+json', 'Accept-Language': 'en', 'User-Agent': 'AICycle-Widget' },
        credentials: 'omit',
        cache: 'no-store',
        signal: expect.any(AbortSignal)
      }
    )
  })
})
