<script setup lang="ts">
import AccordionPanel from 'primevue/accordionpanel'
import AccordionHeader from 'primevue/accordionheader'
import AccordionContent from 'primevue/accordioncontent'
import Badge from 'primevue/badge'

defineProps<{ value: string; title: string; count: number }>()
</script>

<template>
  <AccordionPanel :value="value" class="tasks-list">
    <AccordionHeader>
      <div class="tasks-list-header">
        <span>{{ title }}</span
        ><Badge :value="count" />
      </div>
    </AccordionHeader>
    <AccordionContent><slot /></AccordionContent>
  </AccordionPanel>
</template>

<style scoped>
.tasks-list {
  font-size: var(--ds-font-size-lg);
}
.tasks-list-header {
  display: flex;
  gap: 0.75rem;
  justify-content: space-between;
  margin-right: 0.625rem;
  width: 100%;
}
:deep(.p-accordioncontent-wrapper) {
  max-width: 100%;
  overflow-x: hidden;
}
@media (max-width: 899px) {
  :deep(.p-accordioncontent-content) {
    padding-left: 0.75rem;
    padding-right: 0.75rem;
  }
}
@media (min-width: 900px) {
  .tasks-list {
    border: 1px solid var(--p-content-border-color);
    border-radius: var(--ds-radius-lg);
    overflow: hidden;
    margin-bottom: 0.75rem;
    background: var(--p-card-background);
  }
}
</style>
