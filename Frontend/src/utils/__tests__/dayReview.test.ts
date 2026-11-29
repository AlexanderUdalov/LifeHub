import { describe, expect, it } from 'vitest'
import { dayScoreEmoji, monthCalendar } from '../dayReview'

describe('day review calendar', () => {
  it('aligns a Sunday start after six empty weekdays', () => {
    const cells = monthCalendar(2026, 10)
    expect(cells.slice(0, 6)).toEqual(Array(6).fill(null))
    expect(cells[6]).toBe('2026-11-01')
    expect(cells.at(-1)).toBe('2026-11-30')
    expect(cells.filter(Boolean)).toHaveLength(30)
  })
  it('includes leap day and aligns a Monday start without padding', () => {
    expect(monthCalendar(2028, 1).at(-1)).toBe('2028-02-29')
    expect(monthCalendar(2026, 1)).not.toContain('2026-02-29')
    expect(monthCalendar(2026, 5)[0]).toBe('2026-06-01')
  })
  it('keeps the full 0–10 scale distinct from a missing score', () => {
    expect(dayScoreEmoji(0)).toBe('😭')
    expect(dayScoreEmoji(10)).toBe('🥳')
    expect(dayScoreEmoji(-1)).toBe('—')
  })
})
