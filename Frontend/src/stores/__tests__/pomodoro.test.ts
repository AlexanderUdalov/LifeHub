import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { nextTick, ref } from 'vue'
import { controlPomodoro, getPomodoro, startPomodoro, type PomodoroState } from '@/api/PomodoroAPI'
import { i18n } from '@/i18n'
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
let notify: ReturnType<typeof vi.fn>
let requestPermission: ReturnType<typeof vi.fn>
let closeNotification: ReturnType<typeof vi.fn>

function runningSnapshot(phase = 'focus', seconds = 3): PomodoroState {
  const result = snapshot()
  result.timer = {
    ...result.timer,
    phase,
    status: 'running',
    taskId: 'a',
    startedAt: new Date(Date.now() - 1000).toISOString(),
    deadline: new Date(Date.now() + seconds * 1000).toISOString(),
  }
  return result
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers()
  vi.stubGlobal('document', {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    hidden: false,
  })
  vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() })
  closeNotification = vi.fn()
  notify = vi.fn(function () {
    return { close: closeNotification, onclick: null }
  })
  requestPermission = vi.fn().mockResolvedValue('granted')
  vi.stubGlobal('Notification', Object.assign(notify, { permission: 'granted', requestPermission }))
  i18n.global.locale.value = 'ru'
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

describe('Pomodoro browser notifications', () => {
  it('notifies once for focus and once for break, even with the tab hidden', async () => {
    document.hidden = true
    vi.mocked(getPomodoro).mockResolvedValueOnce(runningSnapshot())
    const store = usePomodoroStore()
    await vi.advanceTimersByTimeAsync(0)
    vi.mocked(getPomodoro).mockImplementation(async () => runningSnapshot('break', 3))
    await vi.advanceTimersByTimeAsync(3250)
    expect(notify).toHaveBeenCalledTimes(1)
    expect(notify).toHaveBeenLastCalledWith(
      i18n.global.t('pomodoro.focusFinished'),
      expect.any(Object),
    )
    vi.mocked(getPomodoro).mockImplementation(async () => snapshot())
    await vi.advanceTimersByTimeAsync(4000)
    expect(notify).toHaveBeenCalledTimes(2)
    expect(notify).toHaveBeenLastCalledWith(
      i18n.global.t('pomodoro.breakFinished'),
      expect.any(Object),
    )
    expect(store.state?.timer.status).toBe('idle')
    await vi.advanceTimersByTimeAsync(30000)
    expect(notify).toHaveBeenCalledTimes(2)
  })

  it('notifies at the deadline even when reconciliation fails, without repeating on retries', async () => {
    vi.mocked(getPomodoro).mockResolvedValueOnce(runningSnapshot())
    const store = usePomodoroStore()
    await vi.advanceTimersByTimeAsync(0)
    vi.mocked(getPomodoro).mockRejectedValue(new Error('offline'))
    await vi.advanceTimersByTimeAsync(12000)
    expect(notify).toHaveBeenCalledTimes(1)
    expect(store.error).toBe('load')
  })

  it('catches expiration when a response advances the phase between clock ticks', async () => {
    vi.mocked(getPomodoro).mockResolvedValueOnce(runningSnapshot('focus', 0.1))
    const store = usePomodoroStore()
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(100)
    vi.mocked(getPomodoro).mockResolvedValueOnce(runningSnapshot('break'))
    await store.refresh()
    expect(notify).toHaveBeenCalledTimes(1)
    expect(notify).toHaveBeenLastCalledWith(
      i18n.global.t('pomodoro.focusFinished'),
      expect.any(Object),
    )
    await vi.advanceTimersByTimeAsync(250)
    expect(notify).toHaveBeenCalledTimes(1)
  })

  it.each(['pause', 'stop'] as const)(
    'does not notify for a timer that was %s before expiration',
    async (action) => {
      const running = runningSnapshot()
      vi.mocked(getPomodoro).mockResolvedValueOnce(running)
      const store = usePomodoroStore()
      await vi.advanceTimersByTimeAsync(0)
      const next =
        action === 'stop'
          ? snapshot()
          : snapshot({
              timer: { ...running.timer, status: 'paused', deadline: null },
            })
      vi.mocked(controlPomodoro).mockResolvedValueOnce(next)
      await store.control(action)
      await vi.advanceTimersByTimeAsync(5000)
      expect(notify).not.toHaveBeenCalled()
    },
  )

  it('does not notify after logout', async () => {
    vi.mocked(getPomodoro).mockResolvedValueOnce(runningSnapshot())
    usePomodoroStore()
    await vi.advanceTimersByTimeAsync(0)
    authenticated.value = false
    await nextTick()
    await vi.advanceTimersByTimeAsync(5000)
    expect(notify).not.toHaveBeenCalled()
  })

  it.each(['default', 'denied'] as const)(
    'does not send or automatically request notifications with permission %s',
    async (permission) => {
      Object.assign(Notification, { permission })
      vi.mocked(getPomodoro).mockResolvedValueOnce(runningSnapshot())
      usePomodoroStore()
      await vi.advanceTimersByTimeAsync(5000)
      expect(notify).not.toHaveBeenCalled()
      expect(requestPermission).not.toHaveBeenCalled()
    },
  )

  it('requests permission only when explicitly enabled', async () => {
    Object.assign(Notification, { permission: 'default' })
    const store = usePomodoroStore()
    expect(requestPermission).not.toHaveBeenCalled()
    await store.enableNotifications()
    expect(requestPermission).toHaveBeenCalledTimes(1)
    expect(store.notificationPermission).toBe('granted')
  })

  it('handles unsupported browsers and permission request failures', async () => {
    Object.assign(Notification, { permission: 'default' })
    requestPermission.mockRejectedValueOnce(new Error('blocked'))
    const store = usePomodoroStore()
    await store.enableNotifications()
    expect(store.notificationError).toBe(true)
    expect(store.notificationBusy).toBe(false)
    vi.stubGlobal('Notification', undefined)
    await store.enableNotifications()
    expect(store.notificationPermission).toBe('unsupported')
    expect(requestPermission).toHaveBeenCalledTimes(1)
  })

  it('keeps the timer working if the browser cannot display notifications', async () => {
    notify.mockImplementationOnce(function () {
      throw new TypeError('unsupported')
    })
    vi.mocked(getPomodoro).mockResolvedValueOnce(runningSnapshot())
    const store = usePomodoroStore()
    await vi.advanceTimersByTimeAsync(4000)
    expect(store.notificationError).toBe(true)
    expect(store.state?.timer.status).toBe('idle')
  })

  it('uses the current app language and focuses the tab when clicked', async () => {
    vi.mocked(getPomodoro).mockResolvedValueOnce(runningSnapshot())
    usePomodoroStore()
    await vi.advanceTimersByTimeAsync(0)
    i18n.global.locale.value = 'en'
    window.focus = vi.fn()
    await vi.advanceTimersByTimeAsync(4000)
    expect(notify).toHaveBeenCalledWith(
      'LifeHub · Focus interval complete',
      expect.objectContaining({
        body: 'Time to rest! Your break has started automatically.',
        tag: expect.stringContaining('lifehub-pomodoro:'),
      }),
    )
    notify.mock.results[0]!.value.onclick()
    expect(window.focus).toHaveBeenCalledOnce()
    expect(closeNotification).toHaveBeenCalledOnce()
  })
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
