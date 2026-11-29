import { toDateOnlyString } from './dateOnly'

const emojis = ['😭', '😞', '😔', '🙁', '😕', '😐', '🙂', '😊', '😄', '🤩', '🥳']
export function dayScoreEmoji(score: number | string) { return emojis[Number(score)] ?? '—' }

export function monthCalendar(year: number, month: number): (string | null)[] {
  // month is zero-based, matching Date. Local dates avoid UTC day shifts.
  const first = new Date(year, month, 1)
  const offset = (first.getDay() + 6) % 7
  const length = new Date(year, month + 1, 0).getDate()
  return [...Array<null>(offset).fill(null), ...Array.from({ length }, (_, day) => toDateOnlyString(new Date(year, month, day + 1)))]
}
