import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { defaultNavigation, MAX_PANEL_TABS, navigationTabs, normalizeNavigation,
  type NavigationGroup, type NavigationTabId } from '@/utils/navigation'

const STORAGE_KEY = 'lifehub-navigation-v1'

function readPreferences() {
  try { return normalizeNavigation(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')) }
  catch { return defaultNavigation() }
}

export const useNavigationStore = defineStore('navigation', () => {
  const config = ref(readPreferences())
  const panelTabs = computed(() => config.value.panel.map(id => navigationTabs.find(tab => tab.id === id)!))
  const moreTabs = computed(() => config.value.more.map(id => navigationTabs.find(tab => tab.id === id)!))

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(config.value)) }
    catch { /* Keep the current session usable when browser storage is unavailable. */ }
  }

  function transfer(id: NavigationTabId, from: NavigationGroup) {
    if (!config.value[from].includes(id)) return
    if (from === 'more' && config.value.panel.length >= MAX_PANEL_TABS) return
    if (from === 'panel' && config.value.panel.length <= 1) return
    const to = from === 'panel' ? 'more' : 'panel'
    config.value[from] = config.value[from].filter(tab => tab !== id)
    config.value[to].push(id)
    save()
  }

  function reorder(group: NavigationGroup, from: number, insertion: number) {
    const list = config.value[group]
    if (!Number.isInteger(from) || !Number.isInteger(insertion) || from < 0 || from >= list.length || insertion < 0 || insertion > list.length) return
    const [id] = list.splice(from, 1)
    list.splice(from < insertion ? insertion - 1 : insertion, 0, id!)
    save()
  }

  function reset() { config.value = defaultNavigation(); save() }

  return { config, panelTabs, moreTabs, transfer, reorder, reset }
})
