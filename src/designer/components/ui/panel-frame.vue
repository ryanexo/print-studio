<script setup lang="ts">
defineProps<{
  panelId: string
  title: string
}>()
</script>

<template>
  <section
    class="panel-frame"
    :data-panel-content="panelId"
    :aria-label="title"
  >
    <div v-if="$slots.actions" class="panel-frame__actions">
      <slot name="actions" />
    </div>
    <slot />
  </section>
</template>

<style scoped>
.panel-frame {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  background: var(--color-panel);
}
.panel-frame__actions {
  display: flex;
  justify-content: flex-end;
  flex-shrink: 0;
  padding: 4px 8px;
}
</style>
