export const navigationTabs = [
  { id: 'tasks', titleKey: 'tasks.tasks', icon: 'pi pi-check-square', route: '/tasks' },
  { id: 'habits', titleKey: 'habits.habits', icon: 'pi pi-calendar', route: '/habits' },
  { id: 'dayReview', titleKey: 'dayReview.title', icon: 'pi pi-face-smile', route: '/day-review' },
  { id: 'goals', titleKey: 'goals.title', icon: 'pi pi-bullseye', route: '/goals' },
  { id: 'journal', titleKey: 'journal.title', icon: 'pi pi-book', route: '/journal' },
  { id: 'addictions', titleKey: 'addictions.addictions', icon: 'pi pi-ban', route: '/addictions' },
  { id: 'lifeareas', titleKey: 'lifeareas.title', icon: 'pi pi-compass', route: '/lifeareas' },
  { id: 'profile', titleKey: 'profile', icon: 'pi pi-user', route: '/profile' },
  { id: 'create', titleKey: 'navigation.create', icon: 'pi pi-plus', route: null },
] as const

export type NavigationTabId = typeof navigationTabs[number]['id']
export type NavigationGroup = 'panel' | 'more'
export type NavigationConfig = Record<NavigationGroup, NavigationTabId[]>
export const MAX_PANEL_TABS = 4

export function defaultNavigation(): NavigationConfig {
  return { panel: ['tasks', 'habits', 'dayReview'], more: ['goals', 'journal', 'addictions', 'lifeareas', 'profile', 'create'] }
}

// Every available section must remain reachable, even after a corrupt or older preference.
export function normalizeNavigation(value: unknown): NavigationConfig {
  if (!value || typeof value !== 'object') return defaultNavigation()
  const config = value as Partial<Record<NavigationGroup, unknown>>
  if (!Array.isArray(config.panel) || !Array.isArray(config.more)) return defaultNavigation()
  const isTab = (id: unknown): id is NavigationTabId => navigationTabs.some(tab => tab.id === id)
  const panel = [...new Set(config.panel.filter(isTab))].slice(0, MAX_PANEL_TABS)
  if (!panel.length) panel.push('tasks')
  const more = [...new Set([...config.more.filter(isTab), ...navigationTabs.map(tab => tab.id)])]
    .filter(id => !panel.includes(id))
  return { panel, more }
}
