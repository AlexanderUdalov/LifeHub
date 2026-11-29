import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useNavigationStore } from '../navigation'
import { defaultNavigation, navigationTabs, normalizeNavigation } from '@/utils/navigation'

const stored = new Map<string, string>()
beforeEach(() => {
  stored.clear()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  })
  setActivePinia(createPinia())
})

describe('navigation preferences', () => {
  it('recovers corrupt, duplicate and unknown entries without losing a section', () => {
    expect(normalizeNavigation(null)).toEqual(defaultNavigation())
    const config = normalizeNavigation({ panel: ['unknown', 'habits', 'habits'], more: ['habits', 'goals', 'unknown'] })
    expect(config.panel).toEqual(['habits'])
    expect([...config.panel, ...config.more].sort()).toEqual(navigationTabs.map(tab => tab.id).sort())
    expect(normalizeNavigation({ panel: [], more: [] }).panel).toEqual(['tasks'])
  })

  it('preserves order and placement after reopening the app', () => {
    const store = useNavigationStore()
    store.reorder('panel', 0, 3)
    store.transfer('habits', 'panel')
    store.transfer('goals', 'more')
    const config = JSON.parse(JSON.stringify(store.config))
    setActivePinia(createPinia())
    expect(useNavigationStore().config).toEqual(config)
  })

  it('enforces the maximum and minimum while keeping all sections reachable', () => {
    const store = useNavigationStore()
    store.transfer('goals', 'more')
    store.transfer('profile', 'more')
    expect(store.panelTabs).toHaveLength(4)
    expect(store.config.more).toContain('profile')
    for (const id of [...store.config.panel]) store.transfer(id, 'panel')
    expect(store.panelTabs).toHaveLength(1)
    expect(new Set([...store.config.panel, ...store.config.more]).size).toBe(navigationTabs.length)
  })

  it('reorders More and restores the initial panel on reset', () => {
    const store = useNavigationStore()
    store.reorder('more', store.config.more.indexOf('profile'), 0)
    expect(store.config.more[0]).toBe('profile')
    store.reset()
    expect(store.config).toEqual(defaultNavigation())
  })

  it('remains usable with unavailable browser storage', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw Error('blocked') }, setItem: () => { throw Error('blocked') } })
    const store = useNavigationStore()
    expect(() => store.transfer('goals', 'more')).not.toThrow()
    expect(store.config.panel).toContain('goals')
  })

  it('keeps a saved panel and adds newly available sections to More', () => {
    const config = normalizeNavigation({ panel: ['tasks', 'journal'], more: ['profile', 'habits', 'goals', 'addictions', 'lifeareas'] })
    expect(config.panel).toEqual(['tasks', 'journal'])
    expect(config.more[0]).toBe('profile')
    expect(config.more).toContain('dayReview')
    expect(config.more).toContain('create')
  })

  it('adds, reorders, persists and removes the create button like a tab', () => {
    const store = useNavigationStore()
    store.transfer('create', 'more')
    store.reorder('panel', store.config.panel.indexOf('create'), 1)
    expect(store.config.panel).toEqual(['tasks', 'create', 'habits', 'dayReview'])
    expect(store.panelTabs[1]?.icon).toBe('pi pi-plus')
    expect(store.config.more).not.toContain('create')

    setActivePinia(createPinia())
    const reopened = useNavigationStore()
    expect(reopened.config.panel).toEqual(['tasks', 'create', 'habits', 'dayReview'])
    reopened.transfer('create', 'panel')
    expect(reopened.config.panel).toEqual(['tasks', 'habits', 'dayReview'])
    expect(reopened.config.more).toContain('create')
  })
})
