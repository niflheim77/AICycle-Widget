import { beforeEach, describe, it, expect, vi } from 'vitest'
import type { ProviderId, UsageSnapshot } from './collectors/types'

const m = vi.hoisted(() => ({
  enabled: {} as Record<string, boolean>,
  refreshSeconds: 60,
  collect: {} as Record<string, any>,
  release: {} as Record<string, any>
}))
const collector = vi.hoisted(() => (id: string) => {
  m.collect[id] = vi.fn()
  m.release[id] = vi.fn()
  return { collect: (force: boolean) => m.collect[id](force), release: () => m.release[id]() }
})
vi.mock('./collectors/claude', () => ({ collectClaude: collector('claude').collect }))
vi.mock('./collectors/codex', () => ({ collectCodex: collector('codex').collect }))
vi.mock('./collectors/grok', () => ({ collectGrok: collector('grok').collect }))
vi.mock('./collectors/antigravity', () => ({ collectAntigravity: collector('antigravity').collect }))
vi.mock('./collectors/claude-web', () => ({ closeFetchWindow: () => m.release.claude() }))
vi.mock('./collectors/codex-web', () => ({ closeCodexWindow: () => m.release.codex() }))
vi.mock('./collectors/grok-web', () => ({ closeGrokWindow: () => m.release.grok() }))
vi.mock('./collectors/last-good', () => ({ recall: () => null }))
vi.mock('./settings', () => ({
  getSettings: () => ({ enabledProviders: m.enabled, refreshSeconds: m.refreshSeconds })
}))
import { getLastSnapshots, pollOnce, providerSwitched, repoll, setWidgetWindow, startPolling, stopPolling } from './poller'

const snap = (provider: ProviderId, tag: string): UsageSnapshot => ({
  provider, available: true, windows: [], fetched_at: '', stale: false, source: 'api', note: tag
})
/** A promise settled by hand, standing in for a slow service. */
function pending() {
  let finish!: (s: UsageSnapshot) => void
  const promise = new Promise<UsageSnapshot>((r) => { finish = r })
  return { promise, finish }
}
const settle = () => vi.advanceTimersByTimeAsync(0)

describe('poller', () => {
  const sent = vi.fn()

  beforeEach(async () => {
    vi.useFakeTimers()
    stopPolling()
    for (const id of ['claude', 'codex', 'grok', 'antigravity'] as ProviderId[]) {
      m.enabled[id] = true
      providerSwitched(id, false) // leaves no snapshot behind from the previous test
      m.enabled[id] = false
      m.collect[id].mockReset().mockImplementation(async () => snap(id, 'ok'))
      m.release[id].mockReset()
    }
    m.enabled.claude = m.enabled.grok = true
    setWidgetWindow({ isDestroyed: () => false, webContents: { isDestroyed: () => false, send: sent } } as any)
    await settle()
    sent.mockReset()
  })

  it('shows each provider as it comes in, without waiting for the slow one', async () => {
    const grok = pending()
    m.collect.grok.mockReturnValue(grok.promise)
    void pollOnce()
    await settle()
    expect(getLastSnapshots().claude?.note).toBe('ok')
    expect(getLastSnapshots().grok).toBeUndefined()
    expect(sent).toHaveBeenCalledTimes(1)
    grok.finish(snap('grok', 'late'))
    await settle()
    expect(getLastSnapshots().grok?.note).toBe('late')
  })

  it('gives up on a provider that never answers, and tries it afresh next time', async () => {
    m.collect.grok.mockReturnValueOnce(new Promise(() => {}))
    void pollOnce()
    await vi.advanceTimersByTimeAsync(45_000)
    expect(getLastSnapshots().grok).toMatchObject({ available: false })
    expect(m.release.grok).toHaveBeenCalled()
    await pollOnce()
    expect(getLastSnapshots().grok?.note).toBe('ok')
  })

  it('joins a fetch that is still running instead of starting another', async () => {
    const claude = pending()
    m.collect.claude.mockReturnValue(claude.promise)
    void pollOnce()
    void pollOnce(true)
    await settle()
    expect(m.collect.claude).toHaveBeenCalledTimes(1)
    claude.finish(snap('claude', 'one'))
    await settle()
  })

  // Switching two providers on in a row used to leave "disabled" on the second card.
  it('fetches only the provider that was switched on', async () => {
    m.enabled.codex = true
    providerSwitched('codex', true)
    await settle()
    expect(m.collect.codex).toHaveBeenCalledTimes(1)
    expect(m.collect.claude).not.toHaveBeenCalled()
    expect(getLastSnapshots().codex?.note).toBe('ok')
  })

  it('drops a provider that was switched off, late answers included', async () => {
    const claude = pending()
    m.collect.claude.mockReturnValue(claude.promise)
    void pollOnce()
    await settle()
    m.enabled.claude = false
    providerSwitched('claude', false)
    claude.finish(snap('claude', 'late'))
    await settle()
    expect(getLastSnapshots().claude).toBeUndefined()
    expect(m.release.claude).toHaveBeenCalled()
  })

  it('ignores an answer from before the login changed', async () => {
    const before = pending()
    m.collect.claude.mockReturnValueOnce(before.promise).mockImplementation(async () => snap('claude', 'new login'))
    void pollOnce()
    await settle()
    await repoll('claude')
    before.finish(snap('claude', 'old login'))
    await settle()
    expect(getLastSnapshots().claude?.note).toBe('new login')
    expect(m.collect.claude).toHaveBeenLastCalledWith(true)
  })

  it('leaves the new fetch alone when a cancelled one runs out of time', async () => {
    m.collect.claude.mockReturnValueOnce(new Promise(() => {})).mockReturnValue(new Promise(() => {}))
    void pollOnce()
    await vi.advanceTimersByTimeAsync(20_000)
    void repoll('claude')
    m.release.claude.mockReset()
    await vi.advanceTimersByTimeAsync(30_000) // past the first deadline, short of the second
    expect(m.release.claude).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(m.release.claude).toHaveBeenCalledTimes(1)
  })

  it('turns a collector that throws into a card that says so', async () => {
    m.collect.claude.mockRejectedValue(new Error('boom'))
    await pollOnce()
    expect(getLastSnapshots().claude).toMatchObject({ available: false, note: expect.stringContaining('boom') })
  })

  it('polls on the timer until stopped', async () => {
    startPolling()
    await vi.advanceTimersByTimeAsync(120_000)
    expect(m.collect.claude).toHaveBeenCalledTimes(3)
    stopPolling()
    await vi.advanceTimersByTimeAsync(120_000)
    expect(m.collect.claude).toHaveBeenCalledTimes(3)
  })
})
