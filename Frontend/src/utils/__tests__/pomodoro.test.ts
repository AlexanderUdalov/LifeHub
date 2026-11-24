import { describe, expect, it } from 'vitest'
import type { TaskDTO } from '@/api/TasksAPI'
import type { PomodoroTimer } from '@/api/PomodoroAPI'
import { buildPomodoroSchedule, formatPomodoroClock, timerRemaining } from '../pomodoro'

const start = Date.parse('2026-11-24T10:00:00Z')
const task = (id: string, estimate: number, completed = 0) =>
  ({ id, pomodoroEstimate: estimate, pomodoroCompleted: completed }) as TaskDTO
const timer = (patch: Partial<PomodoroTimer> = {}): PomodoroTimer => ({
  phase: 'focus',
  status: 'running',
  taskId: 'a',
  taskTitle: 'Task',
  startedAt: new Date(start).toISOString(),
  deadline: new Date(start + 25 * 60000).toISOString(),
  remainingSeconds: 1500,
  durationSeconds: 1500,
  ...patch,
})

describe('Pomodoro scheduling', () => {
  it('schedules remaining work with internal and inter-task breaks, without a trailing break', () => {
    const plan = buildPomodoroSchedule(
      [task('a', 3, 1), task('b', 2), task('c', 0)],
      25,
      5,
      undefined,
      start,
    )
    expect(plan.count).toBe(4)
    expect(plan.ranges.a).toEqual({ start, end: start + 55 * 60000 })
    expect(plan.ranges.b).toEqual({ start: start + 60 * 60000, end: start + 115 * 60000 })
    expect(plan.ranges.c).toBeUndefined()
    expect(plan.end).toBe(start + 115 * 60000)
  })
  it('recalculates times when the task order changes', () => {
    const plan = buildPomodoroSchedule([task('b', 1), task('a', 3, 1)], 25, 5, undefined, start)
    expect(plan.ranges.b?.start).toBe(start)
    expect(plan.ranges.a?.start).toBe(start + 30 * 60000)
  })
  it('pins an active focus first and uses its remaining duration even after settings change', () => {
    const now = start + 10 * 60000
    const plan = buildPomodoroSchedule([task('b', 1), task('a', 2)], 50, 10, timer(), now)
    expect(plan.ranges.a).toEqual({ start, end: start + 85 * 60000 })
    expect(plan.ranges.b?.start).toBe(start + 95 * 60000)
  })
  it('shifts the plan during pauses without decrementing the paused timer', () => {
    const paused = timer({ status: 'paused', deadline: null, remainingSeconds: 600 })
    const before = buildPomodoroSchedule([task('a', 1), task('b', 1)], 25, 5, paused, start)
    const after = buildPomodoroSchedule([task('a', 1), task('b', 1)], 25, 5, paused, start + 60000)
    expect(after.end! - before.end!).toBe(60000)
    expect(timerRemaining(paused, start + 86400000)).toBe(600)
  })
  it('reserves the remainder of a break before scheduling the next focus', () => {
    const plan = buildPomodoroSchedule(
      [task('a', 1)],
      25,
      5,
      timer({
        phase: 'break',
        remainingSeconds: 120,
        deadline: new Date(start + 120000).toISOString(),
      }),
      start,
    )
    expect(plan.ranges.a?.start).toBe(start + 120000)
    expect(plan.end).toBe(start + 27 * 60000)
  })
  it('does not assign times to tasks whose estimate is completed', () => {
    expect(buildPomodoroSchedule([task('a', 2, 2)], 25, 5, undefined, start)).toEqual({
      ranges: {},
      count: 0,
      end: null,
    })
  })
  it('reserves a running focus even when its task was moved out of today', () => {
    const plan = buildPomodoroSchedule([task('b', 1)], 25, 5, timer(), start)
    expect(plan.ranges.b?.start).toBe(start + 30 * 60000)
  })
  it('formats boundaries without negative time or premature zero', () => {
    expect(formatPomodoroClock(0.1)).toBe('00:01')
    expect(formatPomodoroClock(-1)).toBe('00:00')
    expect(formatPomodoroClock(1500)).toBe('25:00')
    expect(timerRemaining(timer(), start + 3600000)).toBe(0)
  })
})
