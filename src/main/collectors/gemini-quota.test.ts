import { describe, it, expect } from 'vitest'
import { isAgySignedOut, parseGeminiQuota } from './gemini-quota'

const RESET = '2027-01-08T01:19:41Z'

// What `agy usage --json` (1.6.7) printed for a personal account, minus the fields
// that only matter to a chat.
const weekly = {
  id: 'gemini-weekly', name: 'Weekly Limit Remaining', window: 'weekly',
  description: 'You have used some of your weekly limit, it will fully refresh in 6 days, 23 hours.',
  remaining_fraction: 0.9124792, reset_time: RESET
}
const gemini = {
  name: 'Gemini Models', description: 'Models within this group: Gemini Helium, Gemini Hydrogen', buckets: [weekly]
}
const answer = (groups: unknown, status = 'SUCCESS') =>
  JSON.stringify({ conversation_id: '', status, command: { name: 'usage', data: { description: '', groups } } })
const bucket = (over: Record<string, unknown>) => ({ ...weekly, ...over })

describe('isAgySignedOut', () => {
  it('recognises a missing sign-in', () => {
    expect(isAgySignedOut("Error: not signed in; run 'agy.exe login' to sign in")).toBe(true)
  })

  // Exits with 1 just the same, but asking the user to sign in would be wrong.
  it('does not take a lost network for one', () => {
    expect(isAgySignedOut(
      'Error: could not verify saved credentials: Post "https://oauth2.googleapis.com/token": dial tcp: lookup failed'
    )).toBe(false)
  })
})

describe('parseGeminiQuota', () => {
  it('reads the real response, turning what is left into what is used', () => {
    const got = parseGeminiQuota(answer([gemini]))!
    expect(got.windows).toHaveLength(1)
    expect(got.windows[0]).toMatchObject({ window_type: 'seven_day', label: '7D', resets_at: RESET })
    expect(got.windows[0].utilization).toBeCloseTo(0.0875, 4)
    expect(got.models).toBe('Gemini Helium, Gemini Hydrogen')
    expect(got.others).toEqual([])
  })

  it('puts the short window first whatever the order it came in', () => {
    const got = parseGeminiQuota(answer([{
      ...gemini,
      buckets: [weekly, bucket({ id: 'gemini-daily', window: 'daily' }), bucket({ id: 'gemini-5h', window: '5h' })]
    }]))!
    expect(got.windows.map((w) => w.label)).toEqual(['5H', '1D', '7D'])
    expect(got.windows.map((w) => w.window_type)).toEqual(['five_hour', 'daily', 'seven_day'])
  })

  it('reads a used-up limit, which is sent as 0', () => {
    const got = parseGeminiQuota(answer([{ ...gemini, buckets: [bucket({ remaining_fraction: 0 })] }]))!
    expect(got.windows[0].utilization).toBe(1)
  })

  // A missing fraction means "not known". Reading it as 0 would show a full bar.
  it('leaves out a limit that is switched off or not known', () => {
    const got = parseGeminiQuota(answer([{
      ...gemini, buckets: [bucket({ remaining_fraction: undefined }), bucket({ disabled: true })]
    }]))!
    expect(got.windows).toEqual([])
  })

  // Unused, the reset time is only "now plus seven days" and moves with every call.
  it('gives no reset time until something has been used', () => {
    const got = parseGeminiQuota(answer([{ ...gemini, buckets: [bucket({ remaining_fraction: 1 })] }]))!
    expect(got.windows[0]).toMatchObject({ utilization: 0, resets_at: undefined })
  })

  it('keeps limits for other vendors out of the Gemini windows', () => {
    const got = parseGeminiQuota(answer([
      { name: 'Claude and GPT models', buckets: [bucket({ id: '3p-weekly', remaining_fraction: 0.88 }), bucket({ id: '3p-5h', window: '5h', remaining_fraction: 0.5 })] },
      gemini
    ]))!
    expect(got.windows.map((w) => w.label)).toEqual(['7D'])
    expect(got.others).toEqual(['Claude and GPT models: 5H 50% · 7D 12%'])
  })

  it('recognises the Gemini group by its id when the name is translated', () => {
    expect(parseGeminiQuota(answer([{ ...gemini, name: '모델' }]))!.windows).toHaveLength(1)
  })

  it('names a window it has never heard of after itself', () => {
    const got = parseGeminiQuota(answer([{ ...gemini, buckets: [bucket({ window: 'monthly' })] }]))!
    expect(got.windows[0].label).toBe('MONTHLY')
  })

  it('tells "no limits" apart from "no answer"', () => {
    expect(parseGeminiQuota(answer([]))).toEqual({ windows: [], others: [] })
    expect(parseGeminiQuota(answer([gemini], 'ERROR'))).toBeNull()
    expect(parseGeminiQuota(answer(undefined))).toBeNull()
    expect(parseGeminiQuota('Error: not signed in')).toBeNull()
    expect(parseGeminiQuota('')).toBeNull()
  })
})
