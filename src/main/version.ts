// Tells whether a release is newer than the version running. Kept free of electron
// imports so it can be unit-tested directly.

/** The numbers in "v0.1.13" or "0.1.13". Null for any other shape: releases are always
 *  named like that, so anything else is a mistake and not worth announcing. */
function parse(version: unknown): number[] | null {
  const m = typeof version === 'string' ? /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version) : null
  return m && m.slice(1).map(Number)
}

export function isNewer(tag: unknown, current: string): boolean {
  const a = parse(tag)
  const b = parse(current)
  if (!a || !b) return false
  const i = a.findIndex((n, k) => n !== b[k])
  return i >= 0 && a[i] > b[i]
}
