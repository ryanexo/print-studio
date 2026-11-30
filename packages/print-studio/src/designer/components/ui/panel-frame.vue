<script setup lang="ts">
import { useClassPrefix } from '../../../composables/use-class-prefix'

const bem = useClassPrefix()

defineProps<{
  panelId: string
  title: string
}>()
</script>

<template>
  <section
    class="flex min-h-0 min-w-0 flex-1 flex-col overflow-auto bg-panel"
    :class="bem('panel-frame')"
    :data-panel-content="panelId"
    :aria-label="title"
  >
    <div
      v-if="$slots.actions"
      class="flex shrink-0 justify-end p-2"
      :class="bem('panel-frame__actions')"
    >
      <slot name="actions" />
    </div>
    <slot />
  </section>
</template>
