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
    <div
      v-if="$slots.actions"
      class="panel-frame__actions flex justify-end shrink-0"
    >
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
  padding: 4px 8px;
}
</style>
