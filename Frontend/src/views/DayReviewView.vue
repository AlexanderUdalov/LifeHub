<script setup lang="ts">
defineOptions({ name: 'DayReviewView' })
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Button from 'primevue/button'
import Message from 'primevue/message'
import BaseDrawer from '@/components/base/BaseDrawer.vue'
import DayFeedbackCard from '@/components/DayFeedbackCard.vue'
import { getDayFeedbackMonth, type DayFeedbackDTO } from '@/api/DayFeedbackAPI'
import { fromDateOnlyString, toDateOnlyString } from '@/utils/dateOnly'
import { canEditDayFeedback, dayScoreEmoji, monthCalendar, previousDay } from '@/utils/dayReview'

const { t, locale } = useI18n()
const now = new Date()
const today = ref(toDateOnlyString(now))
const selectedDate = ref(today.value)
const year = ref(now.getFullYear())
const month = ref(now.getMonth())
const entries = ref<Record<string, DayFeedbackDTO>>({})
const loading = ref(false)
const loadError = ref(false)
const editorOpen = ref(false)
const noteFocus = ref(false)
let version = 0
let active = false
let timer: ReturnType<typeof setInterval> | undefined

const cells = computed(() => monthCalendar(year.value, month.value))
const monthLabel = computed(() => new Intl.DateTimeFormat(locale.value, { month: 'long', year: 'numeric' }).format(new Date(year.value, month.value, 1)))
const weekdays = computed(() => Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(locale.value, { weekday: 'short' }).format(new Date(2026, 10, 23 + i))))
const selected = computed(() => entries.value[selectedDate.value])
const selectedToday = computed(() => selectedDate.value === today.value)
const yesterday = computed(() => previousDay(today.value))
const selectedEditable = computed(() => canEditDayFeedback(selectedDate.value, today.value))
const selectedHeading = computed(() => selectedToday.value ? t('dayReview.today')
  : selectedDate.value === yesterday.value ? t('dayReview.yesterday') : selectedLabel.value)
const selectedLabel = computed(() => new Intl.DateTimeFormat(locale.value, { day: 'numeric', month: 'long' }).format(fromDateOnlyString(selectedDate.value)))
const selectedWeekday = computed(() => new Intl.DateTimeFormat(locale.value, { weekday: 'long' }).format(fromDateOnlyString(selectedDate.value)))
const previousDisabled = computed(() => year.value === 1900 && month.value === 0)
const nextDisabled = computed(() => year.value === 9999 && month.value === 11)

async function loadMonth() {
  const requestVersion = ++version
  loading.value = true
  loadError.value = false
  const prefix = `${year.value}-${String(month.value + 1).padStart(2, '0')}-`
  entries.value = Object.fromEntries(Object.entries(entries.value).filter(([date]) => date.startsWith(prefix)))
  try {
    const result = await getDayFeedbackMonth(year.value, month.value + 1)
    if (requestVersion !== version) return
    entries.value = Object.fromEntries(result.map(entry => [entry.date!, entry]))
  } catch {
    if (requestVersion === version) loadError.value = true
  } finally {
    if (requestVersion === version) loading.value = false
  }
}

function refreshToday() {
  const current = toDateOnlyString(new Date())
  if (current === today.value) return
  const followToday = selectedDate.value === today.value
  today.value = current
  editorOpen.value = false
  if (followToday) goToday()
}

function goToday() {
  goDate(today.value)
}

function goDate(value: string) {
  const date = fromDateOnlyString(value)
  selectedDate.value = value
  year.value = date.getFullYear()
  month.value = date.getMonth()
}

function changeMonth(delta: number) {
  if ((delta < 0 && previousDisabled.value) || (delta > 0 && nextDisabled.value)) return
  const date = new Date(year.value, month.value + delta, 1)
  year.value = date.getFullYear()
  month.value = date.getMonth()
  const todayDate = fromDateOnlyString(today.value)
  selectedDate.value = todayDate.getFullYear() === year.value && todayDate.getMonth() === month.value
    ? today.value : toDateOnlyString(date)
}

function edit(focusNote = false) {
  refreshToday()
  if (!selectedEditable.value || loading.value || loadError.value) return
  editorOpen.value = true
  noteFocus.value = focusNote
}

function saved(entry: DayFeedbackDTO) {
  // A month request started before this save must not replace the new value.
  ++version
  loading.value = false
  entries.value = { ...entries.value, [entry.date!]: entry }
  editorOpen.value = false
}

function focus() { refreshToday(); if (active) void loadMonth() }
watch([year, month], () => { editorOpen.value = false; if (active) void loadMonth() })
watch(selectedDate, () => { editorOpen.value = false })
onMounted(() => {
  timer = setInterval(refreshToday, 60_000)
  window.addEventListener('focus', focus)
})
onActivated(() => { active = true; refreshToday(); void loadMonth() })
onDeactivated(() => { active = false; ++version; editorOpen.value = false })
onBeforeUnmount(() => { ++version; clearInterval(timer); window.removeEventListener('focus', focus) })
</script>

<template>
  <div class="day-review">
    <header class="day-review-header">
      <div>
        <h1 class="ds-page-header">{{ t('dayReview.title') }}</h1>
        <p class="day-review-hint">{{ t('dayReview.subtitle') }}</p>
      </div>
      <div class="day-review-shortcuts">
        <Button :label="t('dayReview.yesterday')" text @click="goDate(yesterday)" />
        <Button :label="t('dayReview.today')" text @click="goToday" />
      </div>
    </header>

    <section class="day-calendar" :aria-label="t('dayReview.calendar')" :aria-busy="loading">
      <div class="day-calendar-month">
        <Button icon="pi pi-chevron-left" text rounded :disabled="previousDisabled" :aria-label="t('dayReview.previousMonth')" @click="changeMonth(-1)" />
        <h2>{{ monthLabel }}</h2>
        <Button icon="pi pi-chevron-right" text rounded :disabled="nextDisabled" :aria-label="t('dayReview.nextMonth')" @click="changeMonth(1)" />
      </div>
      <div class="day-calendar-grid">
        <span v-for="(weekday, index) in weekdays" :key="index" class="day-calendar-weekday">{{ weekday }}</span>
        <template v-for="(date, index) in cells" :key="date ?? `blank-${index}`">
          <span v-if="!date" aria-hidden="true" />
          <button v-else type="button" class="day-cell"
            :class="{ 'day-cell-today': date === today, 'day-cell-selected': date === selectedDate,
              'day-cell-high': entries[date] && Number(entries[date]!.score) >= 6,
              'day-cell-mid': entries[date] && Number(entries[date]!.score) >= 4 && Number(entries[date]!.score) < 6,
              'day-cell-low': entries[date] && Number(entries[date]!.score) < 4 }"
            :disabled="date > today || loading || loadError"
            :aria-pressed="date === selectedDate"
            :aria-current="date === today ? 'date' : undefined"
            :aria-label="`${date}, ${entries[date] ? t('dayReview.ratingLabel', { score: entries[date]!.score }) : t('dayReview.noScore')}${entries[date]?.note ? `, ${t('dayReview.hasNote')}` : ''}`"
            @click="selectedDate = date">
            <span class="day-cell-date">{{ Number(date.slice(-2)) }}</span>
            <span class="day-cell-emoji" aria-hidden="true">{{ entries[date] ? dayScoreEmoji(entries[date]!.score!) : '—' }}</span>
            <span class="day-cell-score">{{ entries[date] ? `${entries[date]!.score}/10` : '' }}</span>
            <span v-if="entries[date]?.note" class="day-cell-note" aria-hidden="true" />
          </button>
        </template>
      </div>
      <div class="day-calendar-legend">
        <span role="status">{{ loading ? t('dayReview.loading') : t('dayReview.scale') }}</span>
        <span><span class="day-note-symbol" aria-hidden="true">•</span> {{ t('dayReview.hasNote') }}</span>
      </div>
    </section>

    <Message v-if="loadError" severity="error" :closable="false">
      {{ t('dayReview.loadError') }}
      <Button :label="t('dayFeedback.retry')" text @click="loadMonth" />
    </Message>
    <section v-else-if="!loading" class="day-detail" aria-live="polite">
      <div class="day-detail-heading">
        <div>
          <h2>{{ selectedHeading }}</h2>
          <p class="day-review-hint">{{ selectedEditable ? `${selectedLabel} · ${selectedWeekday}` : selectedWeekday }}</p>
        </div>
        <span v-if="selected" class="day-detail-score"><span aria-hidden="true">{{ dayScoreEmoji(selected.score!) }}</span> {{ selected.score }} / 10</span>
      </div>
      <p v-if="selected?.note" class="day-detail-note">{{ selected.note }}</p>
      <div v-else-if="selectedEditable" class="day-detail-actions">
        <Button v-if="!selected" :label="t('dayReview.rate')" icon="pi pi-face-smile" @click="edit()" />
        <Button :label="t('dayReview.addNote')" icon="pi pi-pencil" severity="secondary" outlined @click="edit(true)" />
      </div>
      <p v-else class="day-detail-placeholder"><i class="pi pi-book" aria-hidden="true" />{{ selectedDate > today ? t('dayReview.future') : t('dayReview.noNote') }}</p>
      <Button v-if="selectedEditable && selected" :label="t('dayReview.edit')" text class="day-detail-edit" @click="edit()" />
    </section>

    <BaseDrawer v-if="editorOpen" v-model:visible="editorOpen">
      <template #header><span>{{ selectedHeading }} · {{ selectedLabel }}</span></template>
      <DayFeedbackCard :date="selectedDate" :show-discuss="false" :focus-note="noteFocus" @saved="saved" />
    </BaseDrawer>
  </div>
</template>

<style scoped>
.day-review { max-width: 42rem; margin: 0 auto; padding: 0 var(--ds-space-3) var(--ds-space-5); }
.day-review-header { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: var(--ds-space-2); margin-bottom: var(--ds-space-4); }
.day-review-shortcuts { display: flex; gap: var(--ds-space-1); }
.day-review-header h1 { text-align: left; margin-bottom: var(--ds-space-1); }
.day-review-hint { color: var(--p-text-muted-color); font-size: var(--ds-font-size-xs); margin: 0; }
.day-calendar { padding: var(--ds-space-2); border: 1px solid var(--p-content-border-color); border-radius: var(--ds-radius-lg); background: var(--p-card-background); }
.day-calendar-month { display: flex; align-items: center; justify-content: space-between; gap: var(--ds-space-1); margin-bottom: var(--ds-space-3); }
.day-calendar-month h2 { margin: 0; font-size: var(--ds-font-size-md); font-weight: 600; text-transform: capitalize; }
.day-calendar-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px 2px; }
.day-calendar-weekday { text-align: center; color: var(--p-text-muted-color); font-size: .6875rem; padding-bottom: var(--ds-space-2); }
.day-cell { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; height: 66px; padding: 3px 0; border: 1px solid transparent; border-radius: var(--ds-radius-md); background: var(--p-content-hover-background); color: var(--p-text-color); cursor: pointer; font-family: inherit; }
.day-cell-high { background: color-mix(in srgb, var(--p-green-500) 11%, var(--p-card-background)); }
.day-cell-mid { background: color-mix(in srgb, var(--p-yellow-500) 11%, var(--p-card-background)); }
.day-cell-low { background: color-mix(in srgb, var(--p-orange-500) 11%, var(--p-card-background)); }
.day-cell-today { border-color: var(--p-primary-color); }
.day-cell-selected { border-color: var(--p-primary-color); box-shadow: inset 0 0 0 1px var(--p-primary-color); }
.day-cell:disabled { cursor: default; opacity: .45; }
.day-cell:focus-visible { outline: 2px solid var(--p-primary-color); outline-offset: 1px; }
.day-cell-date { position: absolute; top: 4px; left: 5px; font-size: .6875rem; color: var(--p-text-muted-color); }
.day-cell-emoji { font-size: 1.125rem; line-height: 1.35; }
.day-cell-score { font-size: .6875rem; font-weight: 600; min-height: 15px; font-variant-numeric: tabular-nums; }
.day-cell-note { position: absolute; top: 6px; right: 4px; width: 4px; height: 4px; background: var(--p-primary-color); border-radius: 50%; }
.day-calendar-legend { display: flex; justify-content: space-between; flex-wrap: wrap; gap: var(--ds-space-2); font-size: .6875rem; color: var(--p-text-muted-color); margin: var(--ds-space-3) var(--ds-space-1) var(--ds-space-1); }
.day-note-symbol { color: var(--p-primary-color); }
.day-detail { padding: var(--ds-space-5) var(--ds-space-1) 0; }
.day-detail-heading { display: flex; align-items: center; justify-content: space-between; gap: var(--ds-space-2); margin-bottom: var(--ds-space-3); }
.day-detail-heading h2 { font-size: var(--ds-font-size-md); margin: 0 0 var(--ds-space-1); font-weight: 600; }
.day-detail-score { white-space: nowrap; padding: var(--ds-space-2); border-radius: var(--ds-radius-md); background: color-mix(in srgb, var(--p-primary-color) 12%, var(--p-card-background)); font-size: var(--ds-font-size-sm); }
.day-detail-note { white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.65; margin: 0; }
.day-detail-actions { display: flex; gap: var(--ds-space-2); flex-wrap: wrap; }
.day-detail-actions .p-button { font-size: var(--ds-font-size-sm); }
.day-detail-placeholder { display: flex; align-items: center; gap: var(--ds-space-3); border: 1px dashed var(--p-content-border-color); border-radius: var(--ds-radius-md); padding: var(--ds-space-5) var(--ds-space-3); color: var(--p-text-muted-color); font-size: var(--ds-font-size-sm); }
.day-detail-edit { margin-top: var(--ds-space-2); }
</style>
