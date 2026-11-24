<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Accordion from 'primevue/accordion'
import InputNumber from 'primevue/inputnumber'
import ProgressBar from 'primevue/progressbar'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseCard from '@/components/base/BaseCard.vue'
import TaskCard from '@/components/TaskCard.vue'
import TaskListSection from '@/components/TaskListSection.vue'
import type { TaskDTO } from '@/api/TasksAPI'
import { useTasksStore } from '@/stores/tasks'
import { usePomodoroStore } from '@/stores/pomodoro'
import { buildPomodoroSchedule, formatPomodoroClock, remainingIntervals } from '@/utils/pomodoro'
import { parseUtcIso, toDateOnlyString, toUtcDateOnlyIso } from '@/utils/dateOnly'

defineProps<{ dropIndex: number; dragging: boolean }>()
const emit = defineEmits<{
  (e: 'edit', task: TaskDTO): void
  (e: 'drag-start', index: number, event: PointerEvent): void
}>()
const { t, locale } = useI18n()
const tasks = useTasksStore()
const pomodoro = usePomodoroStore()
const openSections = ref(['today', 'inbox'])
const reordering = ref(false)
const listBusy = ref(false)
const listError = ref(false)
const settingsOpen = ref(false)
const draftWork = ref<number | null>(25)
const draftBreak = ref<number | null>(5)
const editingId = ref<string | null>(null)
const draftEstimate = ref<number | null>(1)
const timer = computed(() => pomodoro.state?.timer)
const work = computed(() => Number(pomodoro.state?.workMinutes ?? 25))
const rest = computed(() => Number(pomodoro.state?.breakMinutes ?? 5))
const today = computed(() => tasks.todayTasks)
const nextTask = computed(() => today.value.find((task) => remainingIntervals(task) > 0))
const focusTask = computed(() =>
  timer.value?.status !== 'idle'
    ? tasks.tasks.find((task) => task.id === timer.value?.taskId)
    : nextTask.value,
)
const isBreak = computed(() => timer.value?.phase === 'break')
const running = computed(() => timer.value?.status === 'running')
const idle = computed(() => !timer.value || timer.value.status === 'idle')
const controlsDisabled = computed(() => pomodoro.busy || !pomodoro.state)
const plan = computed(() =>
  buildPomodoroSchedule(today.value, work.value, rest.value, timer.value, pomodoro.now),
)
const phaseLabel = computed(() =>
  isBreak.value
    ? t('pomodoro.break')
    : running.value
      ? t('pomodoro.focusing')
      : !idle.value
        ? t('pomodoro.paused')
        : t('pomodoro.ready'),
)
const progress = computed(() =>
  !timer.value || idle.value
    ? 0
    : Math.min(
        100,
        Math.max(0, (1 - pomodoro.remaining / Number(timer.value.durationSeconds)) * 100),
      ),
)
const mainLabel = computed(() =>
  running.value ? t('pomodoro.pause') : !idle.value ? t('pomodoro.resume') : t('pomodoro.start'),
)
const history = computed(() => pomodoro.state?.history ?? [])
const historyMinutes = computed(() =>
  history.value.reduce((sum, interval) => sum + Number(interval.workMinutes), 0),
)
const estimateMinimum = computed(() => {
  const task = tasks.tasks.find((task) => task.id === editingId.value)
  return (
    Number(task?.pomodoroCompleted ?? 0) +
    (task && task.id === timer.value?.taskId && !idle.value && !isBreak.value ? 1 : 0)
  )
})
const validSettings = computed(
  () =>
    Number.isInteger(draftWork.value) &&
    Number.isInteger(draftBreak.value) &&
    Number(draftWork.value) >= 1 &&
    Number(draftWork.value) <= 120 &&
    Number(draftBreak.value) >= 1 &&
    Number(draftBreak.value) <= 60,
)
const validEstimate = computed(
  () =>
    Number.isInteger(draftEstimate.value) &&
    Number(draftEstimate.value) >= estimateMinimum.value &&
    Number(draftEstimate.value) <= 100,
)

function formatTime(timestamp: number) {
  const date = new Date(timestamp)
  const time = date.toLocaleTimeString(locale.value, { hour: '2-digit', minute: '2-digit' })
  return toDateOnlyString(date) === toDateOnlyString(new Date(pomodoro.now))
    ? time
    : `${date.toLocaleDateString(locale.value, { day: 'numeric', month: 'short' })}, ${time}`
}

function toggleSettings() {
  settingsOpen.value = !settingsOpen.value
  draftWork.value = work.value
  draftBreak.value = rest.value
}

async function applySettings() {
  if (
    validSettings.value &&
    (await pomodoro.saveSettings(Number(draftWork.value), Number(draftBreak.value)))
  )
    settingsOpen.value = false
}

function editEstimate(task: TaskDTO) {
  if (editingId.value === task.id) {
    editingId.value = null
    return
  }
  editingId.value = task.id
  draftEstimate.value = Number(task.pomodoroEstimate) || 1
}

async function applyEstimate() {
  if (
    editingId.value &&
    validEstimate.value &&
    (await pomodoro.saveEstimate(editingId.value, Number(draftEstimate.value)))
  )
    editingId.value = null
}

async function start(task: TaskDTO) {
  if (!remainingIntervals(task)) {
    editEstimate(task)
    return
  }
  await pomodoro.start(task.id)
}

async function mainAction() {
  if (!idle.value) await pomodoro.control(running.value ? 'pause' : 'resume')
  else if (nextTask.value) await start(nextTask.value)
}

async function taskAction(action: () => Promise<unknown>) {
  if (listBusy.value) return
  listBusy.value = true
  listError.value = false
  try {
    await action()
  } catch {
    listError.value = true
  } finally {
    listBusy.value = false
  }
}

function move(task: TaskDTO, direction: number) {
  const order = [...today.value],
    index = order.findIndex((item) => item.id === task.id),
    target = index + direction
  if (target < 0 || target >= order.length) return
  order.splice(index, 1)
  order.splice(target, 0, task)
  void taskAction(() => tasks.reorderTasksInList(order))
}

function addToday(task: TaskDTO) {
  void taskAction(() =>
    tasks.editTask(task.id, {
      ...task,
      dueDate: toUtcDateOnlyIso(new Date(pomodoro.now)),
      sortOrder: null,
    }),
  )
}

function complete(taskId: string, completed: boolean) {
  void taskAction(async () => {
    await tasks.toggleTaskCompletion(taskId, completed)
    if (taskId === timer.value?.taskId) await pomodoro.refresh()
  })
}
</script>

<template>
  <div class="pomodoro-view">
    <BaseCard class="pomodoro-timer" :class="{ 'is-break': isBreak }">
      <template #title>
        <div class="timer-heading">
          <span class="timer-phase" role="status"
            ><i class="pi" :class="isBreak ? 'pi-sun' : 'pi-stopwatch'" aria-hidden="true" />{{
              phaseLabel
            }}</span
          >
          <BaseButton
            icon="pi pi-sliders-h"
            ds-variant="text"
            :aria-label="t('pomodoro.settings')"
            :aria-expanded="settingsOpen"
            aria-controls="pomodoro-settings"
            @click="toggleSettings"
          />
        </div>
      </template>
      <template #content>
        <div v-if="settingsOpen" id="pomodoro-settings" class="timer-settings">
          <div class="timer-fields">
            <label for="pomodoro-work"
              >{{ t('pomodoro.workMinutes') }}
              <InputNumber
                v-model="draftWork"
                input-id="pomodoro-work"
                :min="1"
                :max="120"
                :max-fraction-digits="0"
                :use-grouping="false"
                fluid
              />
            </label>
            <label for="pomodoro-rest"
              >{{ t('pomodoro.breakMinutes') }}
              <InputNumber
                v-model="draftBreak"
                input-id="pomodoro-rest"
                :min="1"
                :max="60"
                :max-fraction-digits="0"
                :use-grouping="false"
                fluid
              />
            </label>
          </div>
          <div class="settings-footer">
            <span>{{ idle ? t('pomodoro.autoBreak') : t('pomodoro.nextIntervalSettings') }}</span>
            <BaseButton
              :label="t('pomodoro.apply')"
              ds-size="small"
              :disabled="controlsDisabled || !validSettings"
              @click="applySettings"
            />
          </div>
        </div>
        <div class="timer-display" role="timer" :aria-label="t('pomodoro.remainingTime')">
          {{ formatPomodoroClock(pomodoro.state ? pomodoro.remaining : work * 60) }}
        </div>
        <p class="timer-cycle">
          <template v-if="!isBreak && focusTask">{{
            t('pomodoro.cycle', {
              current: Number(focusTask.pomodoroCompleted) + 1,
              total: focusTask.pomodoroEstimate,
            })
          }}</template>
          <template v-else>{{
            t(isBreak ? 'pomodoro.autoBreak' : 'pomodoro.chooseTask')
          }}</template>
        </p>
        <ProgressBar
          :value="progress"
          :show-value="false"
          class="timer-progress"
          :aria-label="t('pomodoro.progress')"
        />
        <div class="timer-task">
          <span>{{ t(isBreak ? 'pomodoro.afterFocus' : 'pomodoro.inFocus') }}</span>
          <strong>{{
            !idle ? timer?.taskTitle : (nextTask?.title ?? t('pomodoro.chooseTask'))
          }}</strong>
        </div>
        <div class="timer-controls">
          <BaseButton
            :label="mainLabel"
            :icon="running ? 'pi pi-pause' : 'pi pi-play'"
            class="timer-main-action"
            :disabled="controlsDisabled || (idle && !nextTask)"
            @click="mainAction"
          />
          <BaseButton
            icon="pi pi-stop"
            ds-variant="outlined"
            :aria-label="t('pomodoro.stop')"
            :disabled="controlsDisabled || idle"
            @click="pomodoro.control('stop')"
          />
        </div>
        <div class="timer-footnote">
          <span>{{ t('pomodoro.rhythm', { work, rest }) }}</span
          ><span v-if="!idle && !running">{{ t('pomodoro.paused') }}</span>
        </div>
      </template>
    </BaseCard>

    <div v-if="pomodoro.error" class="pomodoro-error" role="alert">
      <span>{{ t(pomodoro.error === 'load' ? 'pomodoro.loadError' : 'pomodoro.saveError') }}</span>
      <BaseButton
        :label="t('tasks.retry')"
        ds-variant="text"
        :disabled="pomodoro.busy"
        @click="pomodoro.refresh"
      />
    </div>
    <p v-if="listError" class="pomodoro-error" role="alert">{{ t('pomodoro.taskError') }}</p>

    <Accordion v-model:value="openSections" multiple>
      <TaskListSection value="today" :title="t('tasks.list.today')" :count="today.length">
        <div class="plan-actions">
          <BaseButton
            :label="t(reordering ? 'pomodoro.done' : 'pomodoro.order')"
            :icon="reordering ? 'pi pi-check' : 'pi pi-sort-alt'"
            ds-variant="text"
            ds-size="small"
            :aria-pressed="reordering"
            @click="reordering = !reordering"
          />
        </div>
        <div class="plan-summary">
          <span>{{ t('pomodoro.remainingIntervals', { count: plan.count }) }}</span>
          <span v-if="plan.end">{{ t('pomodoro.finishAt', { time: formatTime(plan.end) }) }}</span>
        </div>
        <div data-draggable-list>
          <div v-for="(task, index) in today" :key="task.id" data-task-row>
            <div class="drop-indicator" :class="{ active: dragging && dropIndex === index }" />
            <TaskCard
              :task="task"
              compact
              hide-deadline
              hide-goal
              :draggable="reordering && !listBusy"
              @edit="emit('edit', $event)"
              @completion-change="complete"
              @drag-start="emit('drag-start', index, $event)"
            >
              <template #actions>
                <BaseButton
                  icon="pi pi-play"
                  ds-variant="text"
                  :aria-label="t('pomodoro.startTask', { title: task.title })"
                  :disabled="controlsDisabled || !idle || listBusy"
                  @click.stop="start(task)"
                />
              </template>
              <template #footer>
                <div class="task-plan-row">
                  <BaseButton
                    ds-variant="text"
                    ds-size="small"
                    icon="pi pi-stopwatch"
                    :disabled="controlsDisabled"
                    :aria-expanded="editingId === task.id"
                    :label="
                      Number(task.pomodoroEstimate)
                        ? t('pomodoro.estimate', {
                            completed: task.pomodoroCompleted,
                            total: task.pomodoroEstimate,
                          })
                        : t('pomodoro.setEstimate')
                    "
                    @click="editEstimate(task)"
                  />
                  <span v-if="plan.ranges[task.id]" class="task-schedule"
                    >{{ formatTime(plan.ranges[task.id]!.start) }}–{{
                      formatTime(plan.ranges[task.id]!.end)
                    }}</span
                  >
                  <span v-else class="task-schedule">{{
                    t(
                      Number(task.pomodoroEstimate)
                        ? 'pomodoro.planComplete'
                        : 'pomodoro.noEstimate',
                    )
                  }}</span>
                </div>
                <div v-if="editingId === task.id" class="estimate-editor">
                  <label :for="`pomodoro-estimate-${task.id}`">{{
                    t('pomodoro.intervalCount')
                  }}</label>
                  <InputNumber
                    v-model="draftEstimate"
                    :input-id="`pomodoro-estimate-${task.id}`"
                    show-buttons
                    :min="estimateMinimum"
                    :max="100"
                    :max-fraction-digits="0"
                    :use-grouping="false"
                  />
                  <BaseButton
                    :label="t('pomodoro.apply')"
                    ds-size="small"
                    :disabled="controlsDisabled || !validEstimate"
                    @click="applyEstimate"
                  />
                </div>
                <div v-if="reordering" class="reorder-controls">
                  <span>{{ t('pomodoro.move') }}</span>
                  <BaseButton
                    icon="pi pi-arrow-up"
                    ds-variant="text"
                    :aria-label="t('pomodoro.moveUp', { title: task.title })"
                    :disabled="listBusy || index === 0"
                    @click="move(task, -1)"
                  />
                  <BaseButton
                    icon="pi pi-arrow-down"
                    ds-variant="text"
                    :aria-label="t('pomodoro.moveDown', { title: task.title })"
                    :disabled="listBusy || index === today.length - 1"
                    @click="move(task, 1)"
                  />
                </div>
              </template>
            </TaskCard>
          </div>
          <div class="drop-indicator" :class="{ active: dragging && dropIndex === today.length }" />
        </div>
        <p v-if="!today.length" class="section-empty">{{ t('pomodoro.noTodayTasks') }}</p>
        <p class="plan-note">
          <i class="pi pi-clock" aria-hidden="true" />{{
            t(!idle && !running ? 'pomodoro.pausedPlanNote' : 'pomodoro.planNote')
          }}
        </p>
      </TaskListSection>

      <TaskListSection
        value="inbox"
        :title="t('tasks.list.inbox')"
        :count="tasks.inboxTasks.length"
      >
        <div v-for="task in tasks.inboxTasks" :key="task.id">
          <TaskCard
            :task="task"
            compact
            hide-goal
            @edit="emit('edit', $event)"
            @completion-change="complete"
          >
            <template #footer
              ><BaseButton
                :label="t('pomodoro.addToday')"
                icon="pi pi-plus"
                ds-variant="text"
                ds-size="small"
                :disabled="listBusy"
                @click="addToday(task)"
            /></template>
          </TaskCard>
        </div>
        <p v-if="!tasks.inboxTasks.length" class="section-empty">{{ t('pomodoro.emptyInbox') }}</p>
      </TaskListSection>

      <TaskListSection value="history" :title="t('pomodoro.history')" :count="history.length">
        <p class="history-summary">
          {{ t('pomodoro.historySummary', { count: history.length, minutes: historyMinutes }) }}
        </p>
        <div v-for="interval in history" :key="interval.id" class="history-interval">
          <i class="pi pi-check" aria-hidden="true" />
          <div>
            <strong>{{ interval.taskTitle }}</strong
            ><span
              >{{ formatTime(parseUtcIso(interval.startedAt).getTime()) }}–{{
                formatTime(parseUtcIso(interval.completedAt).getTime())
              }}</span
            >
          </div>
          <span>{{ t('pomodoro.minutes', { count: interval.workMinutes }) }}</span>
        </div>
        <p v-if="!history.length" class="section-empty">{{ t('pomodoro.emptyHistory') }}</p>
      </TaskListSection>
    </Accordion>
  </div>
</template>

<style scoped>
.pomodoro-view {
  display: flex;
  flex-direction: column;
  gap: var(--ds-space-4);
  margin: var(--ds-space-4) auto;
  padding: 0;
}
.pomodoro-timer {
  margin: 0 var(--ds-space-3);
  background: color-mix(in srgb, var(--p-primary-color) 10%, var(--p-card-background));
  border-radius: var(--ds-radius-lg);
}
.pomodoro-timer.is-break {
  background: color-mix(in srgb, var(--p-green-500) 10%, var(--p-card-background));
}
.plan-actions {
  display: flex;
  justify-content: flex-end;
}
.timer-heading,
.timer-controls,
.settings-footer,
.task-plan-row,
.reorder-controls {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--ds-space-2);
}
.timer-phase {
  display: inline-flex;
  align-items: center;
  gap: var(--ds-space-2);
  font-size: var(--ds-font-size-sm);
  font-weight: 600;
}
.timer-phase i {
  color: var(--p-primary-color);
}
.is-break .timer-phase i {
  color: var(--p-green-500);
}
.timer-display {
  text-align: center;
  font-size: 4rem;
  letter-spacing: -0.15rem;
  line-height: 1.2;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  margin-top: var(--ds-space-2);
}
.timer-cycle {
  margin: var(--ds-space-2) 0 var(--ds-space-5);
  font-size: var(--ds-font-size-xs);
  color: var(--p-text-muted-color);
  text-align: center;
}
.timer-progress {
  height: 0.25rem;
}
.is-break .timer-progress :deep(.p-progressbar-value) {
  background: var(--p-green-500);
}
.timer-task {
  display: flex;
  flex-direction: column;
  gap: var(--ds-space-1);
  text-align: center;
  padding: var(--ds-space-4) 0;
  overflow-wrap: anywhere;
}
.timer-task span {
  color: var(--p-text-muted-color);
  font-size: var(--ds-font-size-xs);
}
.timer-task strong {
  font-size: var(--ds-font-size-md);
}
.timer-controls {
  align-items: stretch;
}
.timer-main-action {
  flex: 1;
  min-height: 2.75rem;
}
.timer-footnote {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--ds-space-2);
  font-size: var(--ds-font-size-2xs);
  color: var(--p-text-muted-color);
  margin-top: var(--ds-space-3);
}
.timer-settings {
  border-bottom: 1px solid var(--p-content-border-color);
  padding-bottom: var(--ds-space-4);
  margin-bottom: var(--ds-space-4);
}
.timer-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--ds-space-3);
}
.timer-fields label {
  display: flex;
  flex-direction: column;
  gap: var(--ds-space-2);
  font-size: var(--ds-font-size-sm);
  min-width: 0;
}
.settings-footer {
  margin-top: var(--ds-space-3);
  font-size: var(--ds-font-size-2xs);
  color: var(--p-text-muted-color);
}
.plan-summary {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--ds-space-2);
  margin: var(--ds-space-2) 0 var(--ds-space-3);
  color: var(--p-text-muted-color);
  font-size: var(--ds-font-size-xs);
}
.task-plan-row {
  flex-wrap: wrap;
}
.task-schedule {
  color: var(--p-text-muted-color);
  font-size: var(--ds-font-size-2xs);
  font-variant-numeric: tabular-nums;
}
.estimate-editor {
  display: flex;
  flex-wrap: wrap;
  gap: var(--ds-space-2);
  align-items: center;
  margin-top: var(--ds-space-2);
}
.estimate-editor label {
  flex-basis: 100%;
  font-size: var(--ds-font-size-xs);
}
.estimate-editor :deep(.p-inputnumber) {
  flex: 1;
  min-width: 4rem;
  max-width: 10rem;
}
.estimate-editor :deep(input) {
  width: 100%;
  min-width: 0;
}
.reorder-controls {
  margin-top: var(--ds-space-2);
}
.reorder-controls span {
  margin-right: auto;
  font-size: var(--ds-font-size-xs);
  color: var(--p-text-muted-color);
}
.plan-note {
  display: flex;
  align-items: baseline;
  gap: var(--ds-space-2);
  color: var(--p-text-muted-color);
  font-size: var(--ds-font-size-2xs);
  margin: var(--ds-space-3) 0 0;
}
.section-empty {
  font-size: var(--ds-font-size-sm);
  color: var(--p-text-muted-color);
  margin: var(--ds-space-3) 0;
}
.history-interval > i {
  color: var(--p-green-500);
}
.history-summary {
  font-size: var(--ds-font-size-2xs);
  color: var(--p-text-muted-color);
  margin: 0 0 var(--ds-space-2);
}
.history-interval {
  display: flex;
  align-items: center;
  gap: var(--ds-space-3);
  border-bottom: 1px solid var(--p-content-border-color);
  padding: var(--ds-space-3) 0;
  font-size: var(--ds-font-size-xs);
}
.history-interval > div {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.history-interval strong {
  display: block;
  font-weight: 500;
}
.history-interval span {
  color: var(--p-text-muted-color);
  font-size: var(--ds-font-size-2xs);
}
.history-interval > span {
  flex-shrink: 0;
}
.pomodoro-error {
  color: var(--p-red-500);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--ds-space-2);
  font-size: var(--ds-font-size-sm);
}
.drop-indicator {
  height: 0.125rem;
  background: transparent;
}
.drop-indicator.active {
  background: var(--p-primary-color);
}
@media (min-width: 900px) {
  .pomodoro-timer {
    margin: 0;
  }
}
@media (pointer: coarse) {
  .pomodoro-view :deep(.p-button) {
    min-height: 2.75rem;
  }
}
@media (max-width: 360px) {
  .timer-display {
    font-size: 3.5rem;
  }
}
</style>
