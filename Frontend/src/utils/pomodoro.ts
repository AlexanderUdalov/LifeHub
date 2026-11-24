import type { TaskDTO } from '@/api/TasksAPI'
import type { PomodoroTimer } from '@/api/PomodoroAPI'
import { parseUtcIso } from './dateOnly'

export const remainingIntervals = (task: TaskDTO) =>
  Math.max(0, Number(task.pomodoroEstimate ?? 0) - Number(task.pomodoroCompleted ?? 0))

export function timerRemaining(timer: PomodoroTimer, now: number): number {
  return timer.status === 'running' && timer.deadline
    ? Math.max(0, (parseUtcIso(timer.deadline).getTime() - now) / 1000)
    : Number(timer.remainingSeconds)
}

export function formatPomodoroClock(seconds: number): string {
  const rounded = Math.max(0, Math.ceil(seconds))
  return `${String(Math.floor(rounded / 60)).padStart(2, '0')}:${String(rounded % 60).padStart(2, '0')}`
}

/** Remaining work only; one break between intervals, none after the final planned focus. */
export function buildPomodoroSchedule(
  tasks: readonly TaskDTO[],
  workMinutes: number,
  breakMinutes: number,
  timer: PomodoroTimer | undefined,
  now: number,
) {
  const ranges: Record<string, { start: number; end: number }> = {}
  const active = timer?.phase === 'focus' && timer.status !== 'idle' ? timer.taskId : null
  let ordered = tasks.filter((task) => remainingIntervals(task) > 0)
  const activeTask = ordered.find((task) => task.id === active)
  if (activeTask) ordered = [activeTask, ...ordered.filter((task) => task.id !== active)]
  let cursor = now
  if (active && !activeTask && timer)
    cursor += (timerRemaining(timer, now) + breakMinutes * 60) * 1000
  if (timer?.phase === 'break' && timer.status !== 'idle')
    cursor += timerRemaining(timer, now) * 1000
  let count = 0
  ordered.forEach((task, index) => {
    const n = remainingIntervals(task)
    count += n
    const current = task.id === active && timer
    const work = current
      ? timerRemaining(timer, now) * 1000 + (n - 1) * workMinutes * 60000
      : n * workMinutes * 60000
    const end = cursor + work + (n - 1) * breakMinutes * 60000
    ranges[task.id] = {
      start: current && timer.startedAt ? parseUtcIso(timer.startedAt).getTime() : cursor,
      end,
    }
    cursor = end + (index < ordered.length - 1 ? breakMinutes * 60000 : 0)
  })
  return { ranges, count, end: ordered.length ? cursor : null }
}
