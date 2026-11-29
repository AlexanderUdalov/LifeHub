<script setup lang="ts">
defineOptions({ name: 'NavigationView' })
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Button from 'primevue/button'
import { useNavigationStore } from '@/stores/navigation'
import { MAX_PANEL_TABS, type NavigationGroup } from '@/utils/navigation'
import { usePointerReorder } from '@/composables/usePointerReorder'

const { t } = useI18n()
const navigation = useNavigationStore()
const { start, cancel, dropIndex } = usePointerReorder()
const dragGroup = ref<NavigationGroup | null>(null)
const groups = computed(() => [
  { id: 'panel' as const, tabs: navigation.panelTabs, title: t('navigation.inPanel') },
  { id: 'more' as const, tabs: navigation.moreTabs, title: t('navigation.inMore') },
])

function beginDrag(group: NavigationGroup, index: number, event: PointerEvent) {
  const container = (event.currentTarget as HTMLElement).closest('[data-navigation-list]')
  if (!container) return
  cancel()
  const started = start(event, {
    container, rowSelector: '[data-navigation-row]', fromIndex: index,
    onDrop: (from, insertion) => navigation.reorder(group, from, insertion),
    onFinish: () => { dragGroup.value = null },
  })
  if (started) dragGroup.value = group
}

function keyboardMove(group: NavigationGroup, index: number, event: KeyboardEvent) {
  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
  event.preventDefault()
  cancel()
  navigation.reorder(group, index, event.key === 'ArrowUp' ? index - 1 : index + 2)
}

function reset() { cancel(); navigation.reset() }
</script>

<template>
  <div class="navigation-view">
    <header class="navigation-header">
      <Button as="router-link" to="/profile" icon="pi pi-arrow-left" text rounded :aria-label="t('profile')" />
      <h1 class="ds-page-header">{{ t('navigation.settings') }}</h1>
    </header>
    <p class="navigation-hint">{{ t('navigation.dragHint') }}</p>
    <p class="navigation-hint">{{ t('navigation.createHint') }}</p>
    <section v-for="group in groups" :key="group.id" class="navigation-section">
      <div class="navigation-section-heading">
        <h2>{{ group.title }}</h2>
        <span class="navigation-hint">{{ group.id === 'panel' ? `${group.tabs.length} / ${MAX_PANEL_TABS}` : group.tabs.length }}</span>
      </div>
      <div data-navigation-list :aria-label="group.title" role="list">
        <div v-for="(tab, index) in group.tabs" :key="tab.id" data-navigation-row role="listitem">
          <div class="navigation-drop" :class="{ active: dragGroup === group.id && dropIndex === index }" />
          <div class="navigation-row">
            <i :class="tab.icon" class="navigation-icon" aria-hidden="true" />
            <span class="navigation-label">{{ t(tab.titleKey) }}</span>
            <Button :icon="group.id === 'panel' ? 'pi pi-minus' : 'pi pi-plus'" text rounded
              :disabled="group.id === 'panel' ? navigation.panelTabs.length <= 1 : navigation.panelTabs.length >= MAX_PANEL_TABS"
              :aria-label="t(group.id === 'panel' ? 'navigation.moveToMore' : 'navigation.moveToPanel', { section: t(tab.titleKey) })"
              @click="cancel(); navigation.transfer(tab.id, group.id)" />
            <Button icon="pi pi-bars" text rounded class="navigation-drag-handle"
              :aria-label="t('navigation.reorder', { section: t(tab.titleKey) })"
              @pointerdown.prevent.stop="beginDrag(group.id, index, $event)"
              @keydown="keyboardMove(group.id, index, $event)" />
          </div>
        </div>
        <div class="navigation-drop" :class="{ active: dragGroup === group.id && dropIndex === group.tabs.length }" />
      </div>
      <div v-if="group.id === 'panel'" class="navigation-row navigation-fixed">
        <i class="pi pi-ellipsis-h navigation-icon" aria-hidden="true" />
        <span class="navigation-label">{{ t('navigation.more') }}</span>
        <span class="navigation-hint">{{ t('navigation.alwaysLast') }}</span>
        <i class="pi pi-lock" aria-hidden="true" />
      </div>
      <p v-if="group.id === 'panel'" class="navigation-hint">{{ t('navigation.limitHint') }}</p>
    </section>
    <div class="navigation-footer">
      <span class="navigation-hint">{{ t('navigation.savedLocally') }}</span>
      <Button :label="t('navigation.reset')" icon="pi pi-refresh" text @click="reset" />
    </div>
    <p class="navigation-start">{{ t('navigation.startTasks') }}</p>
  </div>
</template>

<style scoped>
.navigation-view { max-width: 42rem; margin: 0 auto; padding: 0 var(--ds-space-3) var(--ds-space-5); }
.navigation-header { display: flex; align-items: center; gap: var(--ds-space-2); }
.navigation-header .ds-page-header { text-align: left; }
.navigation-section { margin-top: var(--ds-space-5); }
.navigation-section-heading { display: flex; align-items: center; justify-content: space-between; gap: var(--ds-space-3); }
.navigation-section-heading h2 { font-size: var(--ds-font-size-md); font-weight: 600; margin: 0 0 var(--ds-space-2); }
.navigation-row { display: flex; align-items: center; gap: var(--ds-space-2); padding: var(--ds-space-2) var(--ds-space-3); min-height: 3.5rem; border: 1px solid var(--p-content-border-color); border-radius: var(--ds-radius-md); background: var(--p-card-background); }
.navigation-label { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.navigation-icon { color: var(--p-primary-color); flex-shrink: 0; }
.navigation-row .p-button { width: 2.75rem; height: 2.75rem; flex: 0 0 2.75rem; }
.navigation-drag-handle { cursor: grab; touch-action: none; }
.navigation-fixed { color: var(--p-text-muted-color); margin-top: var(--ds-space-1); }
.navigation-drop { height: 4px; margin: 2px 0; border-radius: 2px; background: transparent; transition: background-color .15s; }
.navigation-drop.active { background: var(--p-primary-color); }
.navigation-hint { color: var(--p-text-muted-color); font-size: var(--ds-font-size-xs); }
.navigation-footer { display: flex; align-items: center; justify-content: space-between; gap: var(--ds-space-2); margin-top: var(--ds-space-4); flex-wrap: wrap; }
.navigation-start { border-top: 1px solid var(--p-content-border-color); margin-top: var(--ds-space-3); padding-top: var(--ds-space-3); font-size: var(--ds-font-size-sm); }
</style>
