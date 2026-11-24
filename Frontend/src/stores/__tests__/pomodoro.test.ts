import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { nextTick, ref } from 'vue'
import { getPomodoro, startPomodoro, type PomodoroState } from '@/api/PomodoroAPI'
import { usePomodoroStore } from '../pomodoro'

vi.mock('@/api/PomodoroAPI', () => ({
  getPomodoro: vi.fn(),
  startPomodoro: vi.fn(),
  controlPomodoro: vi.fn(),
  savePomodoroSettings: vi.fn(),
  savePomodoroEstimate: vi.fn(),
}))
const mocks = vi.hoisted(() => ({
  auth: null as unknown,
  tasks: {
    tasks: [] as { id: string; pomodoroEstimate: number; pomodoroCompleted: number }[],
    refreshCurrentDay: vi.fn(),
  },
}))
vi.mock('../auth', () => ({ useAuthStore: () => mocks.auth }))
vi.mock('../tasks', () => ({ useTasksStore: () => mocks.tasks }))
const snapshot = (patch: Partial<PomodoroState> = {}): PomodoroState => ({
  workMinutes: 25,
  breakMinutes: 5,
  serverNow: new Date().toISOString(),
  timer: {
    phase: 'focus',
    status: 'idle',
    taskId: null,
    taskTitle: null,
    startedAt: null,
    deadline: null,
    remainingSeconds: 1500,
    durationSeconds: 1500,
  },
  history: [],
  progress: [{ taskId: 'a', estimate: 2, completed: 1 }],
  ...patch,
})
let pinia: ReturnType<typeof createPinia>
let authenticated: ReturnType<typeof ref<boolean>>

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers()
  vi.stubGlobal('document', {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    hidden: false,
  })
  vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() })
  authenticated = ref(true)
  mocks.auth = {
    get isAuthenticated() {
      return authenticated.value
    },
  }
  mocks.tasks.tasks = [{ id: 'a', pomodoroEstimate: 0, pomodoroCompleted: 0 }]
  vi.mocked(getPomodoro).mockImplementation(async () => snapshot())
  pinia = createPinia()
  setActivePinia(pinia)
})
afterEach(() => {
  disposePinia(pinia)
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('shared Pomodoro timer', () => {
  it('loads persisted progress into the existing task store', async () => {
    const store = usePomodoroStore()
    await vi.advanceTimersByTimeAsync(0)
    expect(store.state?.workMinutes).toBe(25)
    expect(mocks.tasks.tasks[0]).toEqual({ id: 'a', pomodoroEstimate: 2, pomodoroCompleted: 1 })
  })
  it('requests reconciliation at the deadline without depending on a mounted view', async () => {
    const initial = snapshot()
    initial.timer = {
      ...initial.timer,
      status: 'running',
      taskId: 'a',
      deadline: new Date(Date.now() + 3000).toISOString(),
    }
    vi.mocked(getPomodoro).mockResolvedValueOnce(initial)
    const store = usePomodoroStore()
    await vi.advanceTimersByTimeAsync(3500)
    expect(getPomodoro).toHaveBeenCalledTimes(2)
    expect(store.state?.timer.status).toBe('idle')
  })
  it('resyncs after an uncertain mutation without claiming it succeeded', async () => {
    const store = usePomodoroStore()
    await vi.advanceTimersByTimeAsync(0)
    vi.mocked(startPomodoro).mockRejectedValueOnce(new Error('lost response'))
    const actual = snapshot()
    actual.timer.status = 'running'
    vi.mocked(getPomodoro).mockResolvedValueOnce(actual)
    expect(await store.start('a')).toBe(false)
    expect(store.state?.timer.status).toBe('running')
    expect(store.error).toBe('save')
    expect(store.busy).toBe(false)
  })
  it('does not expose a former user timer when a pending response arrives after logout', async () => {
    let resolve!: (value: PomodoroState) => void
    vi.mocked(getPomodoro).mockReturnValueOnce(
      new Promise((r) => {
        resolve = r
      }),
    )
    const store = usePomodoroStore()
    authenticated.value = false
    await nextTick()
    resolve(snapshot())
    await vi.advanceTimersByTimeAsync(0)
    expect(store.state).toBeNull()
    expect(store.busy).toBe(false)
    await vi.advanceTimersByTimeAsync(30000)
    expect(getPomodoro).toHaveBeenCalledTimes(1)
  })
})
