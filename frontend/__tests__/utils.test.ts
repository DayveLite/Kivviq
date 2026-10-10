import {
  formatDuration,
  formatTime,
  formatDateTime,
  calcDurationMs,
  formatJSON,
  getEventTypeLabel,
  getRelativeTime,
  truncate,
} from '@/lib/utils'

describe('formatDuration', () => {
  it('returns — for null', () => {
    expect(formatDuration(null)).toBe('—')
  })

  it('returns — for undefined', () => {
    expect(formatDuration(undefined)).toBe('—')
  })

  it('formats 0 milliseconds', () => {
    expect(formatDuration(0)).toBe('0ms')
  })

  it('formats milliseconds under 1 second', () => {
    expect(formatDuration(250)).toBe('250ms')
  })

  it('formats milliseconds as seconds', () => {
    expect(formatDuration(1200)).toBe('1.2s')
  })

  it('formats exactly 1 second', () => {
    expect(formatDuration(1000)).toBe('1.0s')
  })

  it('formats minutes and seconds', () => {
    expect(formatDuration(150000)).toBe('2m 30s')
  })

  it('formats exactly 1 minute', () => {
    expect(formatDuration(60000)).toBe('1m 0s')
  })
})

describe('formatTime', () => {
  it('returns — for null', () => {
    expect(formatTime(null)).toBe('—')
  })

  it('returns — for undefined', () => {
    expect(formatTime(undefined)).toBe('—')
  })

  it('returns a non-empty string for valid ISO datetime', () => {
    const result = formatTime('2026-06-14T10:25:43.000Z')
    expect(typeof result).toBe('string')
    expect(result.length).toBeGreaterThan(0)
    expect(result).not.toBe('—')
  })
})

describe('formatDateTime', () => {
  it('returns — for null', () => {
    expect(formatDateTime(null)).toBe('—')
  })

  it('returns — for undefined', () => {
    expect(formatDateTime(undefined)).toBe('—')
  })

  it('returns a non-empty string for valid datetime', () => {
    const result = formatDateTime('2026-06-14T10:25:43.000Z')
    expect(typeof result).toBe('string')
    expect(result.length).toBeGreaterThan(0)
    expect(result).not.toBe('—')
  })
})

describe('calcDurationMs', () => {
  it('returns null when start is null', () => {
    expect(calcDurationMs(null, '2026-06-14T10:00:05.000Z')).toBeNull()
  })

  it('returns null when end is null', () => {
    expect(calcDurationMs('2026-06-14T10:00:00.000Z', null)).toBeNull()
  })

  it('returns null when both are null', () => {
    expect(calcDurationMs(null, null)).toBeNull()
  })

  it('returns null when both are undefined', () => {
    expect(calcDurationMs(undefined, undefined)).toBeNull()
  })

  it('calculates 5 second duration correctly', () => {
    const start = '2026-06-14T10:00:00.000Z'
    const end = '2026-06-14T10:00:05.000Z'
    expect(calcDurationMs(start, end)).toBe(5000)
  })

  it('returns 0 for same start and end', () => {
    const time = '2026-06-14T10:00:00.000Z'
    expect(calcDurationMs(time, time)).toBe(0)
  })
})

describe('formatJSON', () => {
  it('formats a simple object', () => {
    const result = formatJSON({ key: 'value' })
    expect(result).toContain('"key"')
    expect(result).toContain('"value"')
  })

  it('formats a string', () => {
    expect(formatJSON('hello')).toBe('"hello"')
  })

  it('formats a number', () => {
    expect(formatJSON(42)).toBe('42')
  })

  it('formats null', () => {
    expect(formatJSON(null)).toBe('null')
  })

  it('formats nested objects', () => {
    const result = formatJSON({ a: { b: 'c' } })
    expect(result).toContain('"b"')
    expect(result).toContain('"c"')
  })

  it('formats arrays', () => {
    const result = formatJSON([1, 2, 3])
    expect(result).toContain('1')
    expect(result).toContain('2')
    expect(result).toContain('3')
  })
})

describe('getEventTypeLabel', () => {
  it('returns label for LLM_CALL', () => {
    expect(getEventTypeLabel('LLM_CALL')).toBe('LLM Call')
  })

  it('returns label for TOOL_CALL', () => {
    expect(getEventTypeLabel('TOOL_CALL')).toBe('Tool Call')
  })

  it('returns label for USER_INPUT', () => {
    expect(getEventTypeLabel('USER_INPUT')).toBe('User Input')
  })

  it('returns label for OUTPUT', () => {
    expect(getEventTypeLabel('OUTPUT')).toBe('Output')
  })

  it('returns label for ERROR', () => {
    expect(getEventTypeLabel('ERROR')).toBe('Error')
  })

  it('returns original string for unknown type', () => {
    expect(getEventTypeLabel('UNKNOWN_TYPE')).toBe('UNKNOWN_TYPE')
  })
})

describe('getRelativeTime', () => {
  it('returns just now for recent times under 1 minute', () => {
    const recent = new Date(Date.now() - 5000).toISOString()
    expect(getRelativeTime(recent)).toBe('just now')
  })

  it('returns minutes ago for times under 1 hour', () => {
    const fiveMinutesAgo = new Date(
      Date.now() - 5 * 60 * 1000
    ).toISOString()
    expect(getRelativeTime(fiveMinutesAgo)).toBe('5m ago')
  })

  it('returns hours ago for times under 1 day', () => {
    const twoHoursAgo = new Date(
      Date.now() - 2 * 60 * 60 * 1000
    ).toISOString()
    expect(getRelativeTime(twoHoursAgo)).toBe('2h ago')
  })

  it('returns days ago for older times', () => {
    const threeDaysAgo = new Date(
      Date.now() - 3 * 24 * 60 * 60 * 1000
    ).toISOString()
    expect(getRelativeTime(threeDaysAgo)).toBe('3d ago')
  })
})

describe('truncate', () => {
  it('returns string unchanged when shorter than maxLength', () => {
    expect(truncate('hello', 10)).toBe('hello')
  })

  it('returns string unchanged when equal to maxLength', () => {
    expect(truncate('hello', 5)).toBe('hello')
  })

  it('truncates and appends ellipsis when longer than maxLength', () => {
    const result = truncate('hello world', 5)
    expect(result).toBe('hello...')
  })

  it('preserves start of original text', () => {
    const result = truncate('abcdefghij', 3)
    expect(result.startsWith('abc')).toBe(true)
  })

  it('always contains ellipsis when truncated', () => {
    const result = truncate('long string here', 4)
    expect(result).toContain('...')
  })

  it('handles empty string', () => {
    expect(truncate('', 5)).toBe('')
  })
})