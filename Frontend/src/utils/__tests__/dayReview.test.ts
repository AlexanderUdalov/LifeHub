import { describe, expect, it } from 'vitest'
import { canEditDayFeedback, dayScoreEmoji, monthCalendar, previousDay } from '../dayReview'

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

describe('day feedback editing window', () => {
  it.each([
    ['2026-12-01', '2026-11-30'],
    ['2027-01-01', '2026-12-31'],
    ['2028-03-01', '2028-02-29'],
    ['2026-03-01', '2026-02-28'],
    ['2026-03-30', '2026-03-29'],
  ])('allows today and yesterday across calendar boundaries (%s)', (today, yesterday) => {
    expect(previousDay(today)).toBe(yesterday)
    expect(canEditDayFeedback(today, today)).toBe(true)
    expect(canEditDayFeedback(yesterday, today)).toBe(true)
    expect(canEditDayFeedback(previousDay(yesterday), today)).toBe(false)
  })

  it('rejects future dates and expires yesterday after midnight', () => {
    expect(canEditDayFeedback('2026-12-02', '2026-12-01')).toBe(false)
    expect(canEditDayFeedback('2026-11-30', '2026-12-01')).toBe(true)
    expect(canEditDayFeedback('2026-11-30', '2026-12-02')).toBe(false)
  })
})
