<script setup lang="ts">
defineOptions({ name: 'MoreView' })
import { useI18n } from 'vue-i18n'
import { computed } from 'vue'
import { useNavigationStore } from '@/stores/navigation'
const { t } = useI18n()
const navigation = useNavigationStore()
const links = computed(() => navigation.moreTabs.filter(tab => tab.route !== null))
</script>

<template>
  <div class="more-view">
    <h1 class="ds-page-header">{{ t('navigation.more') }}</h1>
    <nav class="more-links" :aria-label="t('navigation.more')">
      <RouterLink v-for="tab in links" :key="tab.id" :to="tab.route" class="more-link">
        <i :class="tab.icon" aria-hidden="true" />
        <span>{{ t(tab.titleKey) }}</span>
        <i class="pi pi-chevron-right more-chevron" aria-hidden="true" />
      </RouterLink>
    </nav>
  </div>
</template>

<style scoped>
.more-view { max-width: 42rem; margin: 0 auto; padding: 0 var(--ds-space-3) var(--ds-space-4); }
.more-links { display: flex; flex-direction: column; gap: var(--ds-space-2); margin-top: var(--ds-space-4); }
.more-link { display: flex; align-items: center; gap: var(--ds-space-4); padding: var(--ds-space-4); min-height: 3.5rem; border: 1px solid var(--p-content-border-color); border-radius: var(--ds-radius-md); background: var(--p-card-background); color: var(--p-text-color); text-decoration: none; }
.more-link:hover { background: var(--p-content-hover-background); }
.more-link > .pi:first-child { color: var(--p-primary-color); font-size: var(--ds-font-size-lg); }
.more-chevron { margin-left: auto; color: var(--p-text-muted-color); }
</style>
