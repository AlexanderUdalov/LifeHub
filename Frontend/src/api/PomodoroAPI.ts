import { api } from './API'
import type { components } from './schema'

const requestOptions = { timeout: 10000 }

export type PomodoroState = components['schemas']['PomodoroStateDTO']
export type PomodoroTimer = components['schemas']['PomodoroTimerDTO']
export type PomodoroInterval = components['schemas']['PomodoroIntervalDTO']

export async function getPomodoro(): Promise<PomodoroState> {
  return (await api.get<PomodoroState>('/pomodoro', requestOptions)).data
}

export async function savePomodoroSettings(
  workMinutes: number,
  breakMinutes: number,
): Promise<PomodoroState> {
  return (
    await api.put<PomodoroState>(
      '/pomodoro/settings',
      { workMinutes, breakMinutes },
      requestOptions,
    )
  ).data
}

export async function savePomodoroEstimate(id: string, intervals: number): Promise<PomodoroState> {
  return (
    await api.put<PomodoroState>(`/pomodoro/tasks/${id}/estimate`, { intervals }, requestOptions)
  ).data
}

export async function startPomodoro(taskId: string): Promise<PomodoroState> {
  return (await api.post<PomodoroState>('/pomodoro/start', { taskId }, requestOptions)).data
}

export async function controlPomodoro(action: 'pause' | 'resume' | 'stop'): Promise<PomodoroState> {
  return (await api.post<PomodoroState>(`/pomodoro/${action}`, undefined, requestOptions)).data
}
