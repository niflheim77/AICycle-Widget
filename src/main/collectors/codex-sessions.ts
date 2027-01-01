import fs from 'fs/promises'
import type { FileHandle } from 'fs/promises'
import path from 'path'

// Token totals from the session logs Codex keeps under ~/.codex/sessions. After each
// request it appends a `token_count` event holding the session's running total, so the
// tokens used since some moment are the newest total minus the one just before it.
//
// Session files can reach gigabytes (pasted images end up in them), so these two events
// are looked up by bisecting on the timestamp instead of reading the file through.

const EVENT = Buffer.from('"payload":{"type":"token_count"')
const CHUNK = 256 * 1024
const MAX_LINE = 64 * 1024

interface Count {
  at: number
  total: number
  /** The running total before this request. */
  before: number
  /** Offset just past the event's line. */
  end: number
}
interface Mark { pos: number; total: number }

/** Where the previous lookup ended, per file and span. The start of a span only ever
 *  moves forward, so the next lookup can carry on from there. */
const marks = new Map<string, Mark>()

async function read(fh: FileHandle, pos: number, length: number): Promise<Buffer> {
  const buf = Buffer.allocUnsafe(length)
  const { bytesRead } = await fh.read(buf, 0, length, pos)
  return buf.subarray(0, bytesRead)
}

/** The event whose marker sits at `pos`; null if it carries no total, or if its line is
 *  still being written. */
async function eventAt(fh: FileHandle, pos: number): Promise<Count | null> {
  const from = Math.max(0, pos - 1024)
  const buf = await read(fh, from, 1024 + MAX_LINE)
  const start = buf.lastIndexOf(10, pos - from) + 1
  const stop = buf.indexOf(10, pos - from)
  if (stop < 0) return null
  try {
    const e = JSON.parse(buf.toString('utf8', start, stop))
    const at = Date.parse(e.timestamp)
    const total = e.payload.info.total_token_usage.total_tokens
    if (!Number.isFinite(at) || !Number.isFinite(total)) return null
    const last = e.payload.info.last_token_usage?.total_tokens ?? total
    return { at, total, before: Math.max(0, total - last), end: from + stop + 1 }
  } catch {
    return null
  }
}

/** First event whose marker lies in [from, to). */
async function nextEvent(fh: FileHandle, from: number, to: number): Promise<Count | null> {
  for (let pos = from; pos < to;) {
    const buf = await read(fh, pos, CHUNK + EVENT.length)
    const i = buf.indexOf(EVENT)
    if (i < 0) {
      if (buf.length < CHUNK + EVENT.length) return null // reached the end of the file
      pos += CHUNK
      continue
    }
    if (pos + i >= to) return null
    const hit = await eventAt(fh, pos + i)
    if (hit) return hit
    pos += i + EVENT.length
  }
  return null
}

async function lastEvent(fh: FileHandle, size: number): Promise<Count | null> {
  for (let end = size; end > 0; end -= CHUNK) {
    const from = Math.max(0, end - CHUNK)
    const buf = await read(fh, from, CHUNK + EVENT.length)
    for (let i = buf.lastIndexOf(EVENT); i >= 0; i = i > 0 ? buf.lastIndexOf(EVENT, i - 1) : -1) {
      const hit = await eventAt(fh, from + i)
      if (hit) return hit
    }
  }
  return null
}

/** The running total just before `cut`, and where in the file that is. */
async function totalBefore(fh: FileHandle, size: number, cut: number, known?: Mark): Promise<Mark> {
  const first = await nextEvent(fh, known?.pos ?? 0, size)
  if (!first || first.at >= cut) return known ?? { pos: 0, total: first?.before ?? 0 }

  let { end: pos, total } = first
  for (let hi = size; hi - pos > CHUNK;) {
    const mid = Math.floor((pos + hi) / 2)
    const hit = await nextEvent(fh, mid, hi)
    if (hit && hit.at < cut) { pos = hit.end; total = hit.total } else hi = mid
  }
  for (;;) {
    const hit = await nextEvent(fh, pos, size)
    if (!hit || hit.at >= cut) return { pos, total }
    pos = hit.end
    total = hit.total
  }
}

/** Tokens used in each of the given spans (ms, counted back from now) across all
 *  sessions, or null when Codex has never kept any on this machine. */
export async function sessionTokens(root: string, spans: number[], now = Date.now()): Promise<number[] | null> {
  let names: string[]
  try { names = await fs.readdir(root, { recursive: true }) } catch { return null }

  const sums = spans.map(() => 0)
  const oldest = now - Math.max(...spans)
  // Older sessions are compressed to .zst; by then they are past the longest span.
  for (const name of names.filter((n) => n.endsWith('.jsonl'))) {
    const file = path.join(root, name)
    try {
      const { size, mtimeMs } = await fs.stat(file)
      if (mtimeMs < oldest) continue
      const fh = await fs.open(file)
      try {
        const newest = await lastEvent(fh, size)
        for (const [i, span] of spans.entries()) {
          if (!newest || newest.at < now - span) continue
          const key = `${span}|${file}`
          const mark = await totalBefore(fh, size, now - span, marks.get(key))
          marks.set(key, mark)
          sums[i] += Math.max(0, newest.total - mark.total)
        }
      } finally {
        await fh.close()
      }
    } catch { /* removed or unreadable meanwhile: leave it out */ }
  }
  return sums
}
