import { afterEach, beforeEach, describe, it, expect } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { sessionTokens } from './codex-sessions'

const HOUR = 3600_000
const SPANS = [5 * HOUR, 7 * 24 * HOUR]
const NOW = Date.parse('2027-01-01T12:00:00Z')

let root: string
beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-sessions-')) })
afterEach(() => { fs.rmSync(root, { recursive: true, force: true }) })

/** One line as Codex writes it after a request. */
const count = (hoursAgo: number, total: number, last: number) => JSON.stringify({
  timestamp: new Date(NOW - hoursAgo * HOUR).toISOString(),
  type: 'event_msg',
  payload: {
    type: 'token_count',
    info: { total_token_usage: { total_tokens: total }, last_token_usage: { total_tokens: last } },
    rate_limits: null
  }
}) + '\n'
const other = (bytes: number) => JSON.stringify({ type: 'response_item', payload: { text: 'x'.repeat(bytes) } }) + '\n'

function session(name: string, text: string, touchedHoursAgo = 0): string {
  const file = path.join(root, '2027', '01', '01', `${name}.jsonl`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
  const at = (NOW - touchedHoursAgo * HOUR) / 1000
  fs.utimesSync(file, at, at)
  return file
}

describe('sessionTokens', () => {
  it('is null when Codex never ran here, and zero when it ran but not lately', async () => {
    expect(await sessionTokens(path.join(root, 'none'), SPANS, NOW)).toBeNull()
    expect(await sessionTokens(root, SPANS, NOW)).toEqual([0, 0])
  })

  it('counts a session that started inside the span from zero', async () => {
    session('a', count(3, 1_000, 1_000) + count(2, 2_500, 1_500) + count(1, 4_000, 1_500))
    expect(await sessionTokens(root, SPANS, NOW)).toEqual([4_000, 4_000])
  })

  it('takes off what a longer session had used before the span', async () => {
    session('a', count(200, 500, 500) + count(30, 2_000, 1_500) + count(6, 3_000, 1_000) + count(1, 3_700, 700))
    expect(await sessionTokens(root, SPANS, NOW)).toEqual([700, 3_200])
  })

  it('adds up sessions, leaving out the ones with nothing in the span', async () => {
    session('a', count(1, 100, 100))
    session('b', count(8, 1_000, 1_000))
    session('c', count(300, 9_999, 9_999), 300)
    expect(await sessionTokens(root, SPANS, NOW)).toEqual([100, 1_100])
  })

  // A forked session starts out with the running total of the one it came from.
  it('does not count what a fork inherited', async () => {
    session('fork', count(2, 50_300, 300) + count(1, 50_900, 600))
    expect(await sessionTokens(root, SPANS, NOW)).toEqual([900, 900])
  })

  it('looks past events without totals and a line still being written', async () => {
    const empty = JSON.stringify({ timestamp: new Date(NOW).toISOString(), type: 'event_msg', payload: { type: 'token_count', info: null } }) + '\n'
    session('a', empty + count(2, 800, 800) + empty + count(1, 900, 100).slice(0, 120))
    expect(await sessionTokens(root, SPANS, NOW)).toEqual([800, 800])
  })

  it('finds the right event in a file far too large to read through', async () => {
    // 300 requests over 30 days with up to 400 KB between them: about 60 MB.
    let text = '', total = 0
    const events: { ago: number; total: number }[] = []
    for (let i = 0; i < 300; i++) {
      const ago = 720 * (1 - i / 300) ** 2, used = 100 + i
      total += used
      events.push({ ago, total })
      text += other((i * 7919) % 400_000) + count(ago, total, used)
    }
    session('big', text)
    const before = (hours: number) => events.filter((e) => e.ago > hours).at(-1)!.total
    const hours = [1, 6, 24, 168, 700]
    expect(await sessionTokens(root, hours.map((h) => h * HOUR), NOW)).toEqual(hours.map((h) => total - before(h)))
  })

  it('keeps up as a session grows and its older requests leave the span', async () => {
    const file = session('a', count(6, 1_000, 1_000) + count(4, 1_500, 500) + count(2, 1_800, 300))
    expect((await sessionTokens(root, SPANS, NOW))![0]).toBe(800)
    fs.appendFileSync(file, count(-2.5, 2_000, 200))
    fs.utimesSync(file, NOW / 1000, NOW / 1000)
    // Three hours later: the 1,500 mark has dropped out, the new request has come in.
    expect((await sessionTokens(root, SPANS, NOW + 3 * HOUR))![0]).toBe(500)
  })
})
