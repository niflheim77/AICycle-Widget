import { describe, it, expect } from 'vitest'
import { isNewer } from './version'

describe('isNewer', () => {
  it('compares numbers, not text', () => {
    expect(isNewer('0.1.10', '0.1.9')).toBe(true)
    expect(isNewer('0.1.9', '0.1.10')).toBe(false)
  })

  it('takes a tag with or without the v', () => {
    expect(isNewer('v0.1.13', '0.1.12')).toBe(true)
    expect(isNewer('v0.1.12', '0.1.12')).toBe(false)
    expect(isNewer('0.1.13', 'v0.1.12')).toBe(true)
  })

  it('goes by the first number that differs', () => {
    expect(isNewer('v0.2.0', '0.1.12')).toBe(true)
    expect(isNewer('v1.0.0', '0.9.9')).toBe(true)
    expect(isNewer('v0.1.99', '0.2.0')).toBe(false)
    expect(isNewer('v0.9.9', '1.0.0')).toBe(false)
  })

  it('is false for the same version and for a lower one', () => {
    expect(isNewer('0.1.12', '0.1.12')).toBe(false)
    expect(isNewer('v0.1.11', '0.1.12')).toBe(false)
  })

  it('is false for anything that is not a version', () => {
    const odd = [
      undefined, null, '', 'v', 'latest', 'nightly-20270101', 'v9', 'v9.9', 'v9.9.9.9', 'v9.9.9-beta.1',
      'vv9.9.9', ' v9.9.9', 'v9.9.9\n', 'v9.-9.9', 'v9.9.x', '<b>v9.9.9</b>', 9, 9.9, true, {}, ['v9.9.9']
    ]
    for (const tag of odd) expect(isNewer(tag, '0.1.12'), JSON.stringify(tag)).toBe(false)
  })

  it('is false when the running version cannot be read', () => {
    expect(isNewer('v0.1.13', '')).toBe(false)
    expect(isNewer('v0.1.13', '0.1.13-dev')).toBe(false)
  })
})
