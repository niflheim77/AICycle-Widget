import { describe, it, expect } from 'vitest'
import { pct, arcColor, fmtTokens, fmtTokensShort, compactLabel, compactWindows } from './lib'
import type { UsageWindow } from './types'

const w = (window_type: UsageWindow['window_type'], label: string): UsageWindow =>
  ({ window_type, utilization: 0.5, label })

describe('pct', () => {
  it('rounds a fraction to a percentage', () => {
    expect(pct(0.46)).toBe(46)
    expect(pct(0.005)).toBe(1)
  })

  it('clamps to 0..100', () => {
    expect(pct(1.5)).toBe(100)
    expect(pct(-1)).toBe(0)
  })
})

describe('arcColor', () => {
  it('steps green → amber → red at 75 and 90 percent', () => {
    expect(arcColor(0.74)).toBe(arcColor(0.1))
    expect(arcColor(0.75)).not.toBe(arcColor(0.74))
    expect(arcColor(0.9)).not.toBe(arcColor(0.89))
  })
})

describe('fmtTokens', () => {
  it('scales into k, M and B', () => {
    expect(fmtTokens(999)).toBe('999')
    expect(fmtTokens(1_500)).toBe('1.5k')
    expect(fmtTokens(2_400_000)).toBe('2.4M')
    expect(fmtTokens(3_160_000_000)).toBe('3.16B')
  })

  it('renders a missing count as a dash', () => {
    expect(fmtTokens(undefined)).toBe('—')
  })
})

describe('fmtTokensShort', () => {
  it('fits a compact slot at any size', () => {
    expect(fmtTokensShort(999)).toBe('999')
    expect(fmtTokensShort(1_540)).toBe('1.5k')
    expect(fmtTokensShort(26_598_865)).toBe('27M')
    expect(fmtTokensShort(553_029_664)).toBe('553M')
    expect(fmtTokensShort(3_160_000_000)).toBe('3.2B')
  })

  it('moves on to the next unit rather than showing a thousand of the last', () => {
    expect(fmtTokensShort(999_400)).toBe('999k')
    expect(fmtTokensShort(999_900)).toBe('1.0M')
    expect(fmtTokensShort(9_960)).toBe('10k')
  })

  it('shows none as zero and a missing count as a dash', () => {
    expect(fmtTokensShort(0)).toBe('0')
    expect(fmtTokensShort(undefined)).toBe('—')
  })
})

describe('compactLabel', () => {
  // A compact slot gives the label ~58px next to the percentage, so a longer
  // one has to be cut or it overflows the row.
  it('shortens long labels to a two-letter mark', () => {
    expect(compactLabel('Grok')).toBe('GR')
    expect(compactLabel('MONTHLY')).toBe('MO')
  })

  it('drops the ·local suffix rather than abbreviating', () => {
    expect(compactLabel('5H·local')).toBe('5H')
    expect(compactLabel('7D·local')).toBe('7D')
  })

  it('passes short labels through untouched', () => {
    expect(compactLabel('5H')).toBe('5H')
    expect(compactLabel('7D')).toBe('7D')
    expect(compactLabel('1D')).toBe('1D')
  })

  it('handles a missing label', () => {
    expect(compactLabel(undefined)).toBe('')
  })
})

describe('compactWindows', () => {
  it('puts the short window over the weekly one', () => {
    const got = compactWindows([w('five_hour', '5H'), w('seven_day', '7D')])
    expect(got.map((x) => x.label)).toEqual(['5H', '7D'])
  })

  it('leaves the opus window to the detail view', () => {
    const got = compactWindows([w('five_hour', '5H'), w('seven_day', '7D'), w('seven_day_opus', '7D-O')])
    expect(got.map((x) => x.label)).toEqual(['5H', '7D'])
  })

  // Anchoring the second slot to seven_day would hide it entirely.
  it('keeps a second window that is not weekly', () => {
    const got = compactWindows([w('five_hour', '5H'), w('daily', '1D')])
    expect(got.map((x) => x.label)).toEqual(['5H', '1D'])
  })

  it('returns the single window a provider reports', () => {
    expect(compactWindows([w('daily', '2H')]).map((x) => x.label)).toEqual(['2H'])
  })

  it('returns nothing when there are no windows', () => {
    expect(compactWindows([])).toEqual([])
  })
})
