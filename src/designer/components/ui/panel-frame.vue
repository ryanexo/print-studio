<script setup lang="ts">
defineProps<{
  panelId: string
  title: string
}>()
</script>

<template>
  <section
    class="panel-frame flex min-h-0 min-w-0 flex-1 flex-col overflow-auto bg-panel"
    :data-panel-content="panelId"
    :aria-label="title"
  >
    <div
      v-if="$slots.actions"
      class="panel-frame__actions flex shrink-0 justify-end p-2"
    >
      <slot name="actions" />
    </div>
    <slot />
  </section>
</template>
