import { computed, onScopeDispose, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import {
  controlPomodoro,
  getPomodoro,
  savePomodoroEstimate,
  savePomodoroSettings,
  startPomodoro,
  type PomodoroState,
  type PomodoroTimer,
} from '@/api/PomodoroAPI'
import { i18n } from '@/i18n'
import { parseUtcIso } from '@/utils/dateOnly'
import { timerRemaining } from '@/utils/pomodoro'
import { useAuthStore } from './auth'
import { useTasksStore } from './tasks'

export const usePomodoroStore = defineStore('pomodoro', () => {
  const auth = useAuthStore()
  const tasks = useTasksStore()
  const state = ref<PomodoroState | null>(null)
  const now = ref(Date.now())
  const busy = ref(false)
  const error = ref<'load' | 'save' | null>(null)
  const notificationPermission = ref<NotificationPermission | 'unsupported'>(
    getNotificationPermission(),
  )
  const notificationBusy = ref(false)
  const notificationError = ref(false)
  let notifiedPhase: string | null = null
  let clockOffset = 0
  let generation = 0
  let lastRefresh = 0
  let lastAttempt = 0
  const remaining = computed(() => (state.value ? timerRemaining(state.value.timer, now.value) : 0))

  function getNotificationPermission() {
    return typeof Notification === 'undefined' || window.isSecureContext === false
      ? 'unsupported'
      : Notification.permission
  }

  // Called only from the enable button, while the browser still has a user gesture.
  async function enableNotifications() {
    notificationPermission.value = getNotificationPermission()
    if (notificationPermission.value !== 'default' || notificationBusy.value) return
    notificationBusy.value = true
    notificationError.value = false
    try {
      notificationPermission.value = await Notification.requestPermission()
    } catch {
      notificationError.value = true
    } finally {
      notificationBusy.value = false
    }
  }

  function notifyExpired(timer: PomodoroTimer | undefined, timestamp: number) {
    if (!timer || timer.status !== 'running' || !timer.deadline) return
    if (parseUtcIso(timer.deadline).getTime() > timestamp) return
    const key = `${timer.taskId}:${timer.startedAt ?? timer.deadline}:${timer.phase}`
    if (notifiedPhase === key) return
    notifiedPhase = key
    if (getNotificationPermission() !== 'granted') return
    try {
      const isBreak = timer.phase === 'break'
      const notification = new Notification(
        i18n.global.t(isBreak ? 'pomodoro.breakFinished' : 'pomodoro.focusFinished'),
        {
          body: i18n.global.t(
            isBreak ? 'pomodoro.breakFinishedBody' : 'pomodoro.focusFinishedBody',
          ),
          icon: '/favicon-96x96.png',
          tag: `lifehub-pomodoro:${key}`,
        },
      )
      notification.onclick = () => {
        window.focus()
        notification.close()
      }
    } catch {
      // Browser/OS notification restrictions must never interrupt the timer.
      notificationError.value = true
    }
  }

  function apply(next: PomodoroState) {
    clockOffset = parseUtcIso(next.serverNow).getTime() - Date.now()
    now.value = Date.now() + clockOffset
    // A response can advance the phase before the next clock tick runs.
    notifyExpired(state.value?.timer, now.value)
    state.value = next
    // Apply only Pomodoro fields; task edits and list membership stay in the existing task store.
    for (const progress of next.progress) {
      const task = tasks.tasks.find((task) => task.id === progress.taskId)
      if (task) {
        task.pomodoroEstimate = progress.estimate
        task.pomodoroCompleted = progress.completed
      }
    }
    lastRefresh = Date.now()
  }

  async function refresh() {
    if (busy.value || !auth.isAuthenticated) return
    const requestGeneration = generation
    busy.value = true
    lastAttempt = Date.now()
    try {
      const next = await getPomodoro()
      if (requestGeneration !== generation) return
      apply(next)
      error.value = null
    } catch {
      if (requestGeneration === generation) error.value = 'load'
    } finally {
      if (requestGeneration === generation) busy.value = false
    }
  }

  async function change(request: () => Promise<PomodoroState>) {
    if (busy.value || !auth.isAuthenticated) return false
    const requestGeneration = generation
    busy.value = true
    try {
      const next = await request()
      if (requestGeneration !== generation) return false
      apply(next)
      error.value = null
      return true
    } catch {
      if (requestGeneration === generation) {
        // A concurrent tab may have already performed the action, or the reply may have been lost.
        try {
          const latest = await getPomodoro()
          if (requestGeneration === generation) apply(latest)
        } catch {
          /* Retain the last known state and offer a retry. */
        }
        if (requestGeneration === generation) error.value = 'save'
      }
      return false
    } finally {
      if (requestGeneration === generation) busy.value = false
    }
  }

  watch(
    () => auth.isAuthenticated,
    () => {
      generation++
      state.value = null
      busy.value = false
      error.value = null
      clockOffset = 0
      notifiedPhase = null
      if (auth.isAuthenticated) void refresh()
    },
    { immediate: true },
  )

  // A store-scoped ticker survives changing list views and routes. The server owns transitions.
  const ticker = setInterval(() => {
    now.value = Date.now() + clockOffset
    tasks.refreshCurrentDay()
    if (auth.isAuthenticated) notifyExpired(state.value?.timer, now.value)
    if (!auth.isAuthenticated || busy.value) return
    const overdue = state.value?.timer.status === 'running' && remaining.value <= 0
    if (
      (overdue && Date.now() - lastAttempt > 2000) ||
      (Date.now() - lastRefresh > 15000 && Date.now() - lastAttempt > 15000)
    )
      void refresh()
  }, 250)
  const onVisible = () => {
    notificationPermission.value = getNotificationPermission()
    if (!document.hidden) void refresh()
  }
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('focus', onVisible)
  onScopeDispose(() => {
    clearInterval(ticker)
    document.removeEventListener('visibilitychange', onVisible)
    window.removeEventListener('focus', onVisible)
  })

  return {
    state,
    now,
    busy,
    error,
    remaining,
    notificationPermission,
    notificationBusy,
    notificationError,
    enableNotifications,
    refresh,
    start: (id: string) => change(() => startPomodoro(id)),
    control: (action: 'pause' | 'resume' | 'stop') => change(() => controlPomodoro(action)),
    saveSettings: (work: number, rest: number) => change(() => savePomodoroSettings(work, rest)),
    saveEstimate: (id: string, intervals: number) =>
      change(() => savePomodoroEstimate(id, intervals)),
  }
})
