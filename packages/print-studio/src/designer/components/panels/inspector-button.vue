<script setup lang="ts">
import Icon from '../ui/icon.vue'

const props = defineProps<{
  active?: boolean
  disabled?: boolean
  icon: string
  label: string
  outlined?: boolean
  size?: 'medium'
  stopPropagation?: boolean
}>()

const emit = defineEmits<{ click: [event: MouseEvent] }>()

function onClick(event: MouseEvent): void {
  if (props.stopPropagation) {
    event.stopPropagation()
  }

  emit('click', event)
}
</script>

<template>
  <button
    type="button"
    class="inline-flex shrink-0 items-center justify-center focus-visible:[outline:2px_solid_var(--color-focus-border)] focus-visible:[outline-offset:-2px]! enabled:hover:bg-panel-3 enabled:hover:text-ink enabled:active:bg-accent-soft enabled:active:text-ink"
    :class="{
      'size-(--td-comp-size-m)': size === 'medium',
      'size-7': !size,
      'bg-accent-soft': active && !disabled,
      'cursor-pointer enabled:hover:border-edge-2 enabled:active:border-accent':
        outlined && !disabled,
      'rounded-md border': outlined,
      'border-accent/55': outlined && active && !disabled,
      'border-edge-2/70': outlined && (!active || disabled),
      'rounded-sm': !outlined,
      'bg-panel': outlined && !active,
      'text-ink': active && !disabled,
      'text-ink-dim': !active && !disabled,
      'text-ink-disabled': disabled,
    }"
    :title="label"
    :aria-label="label"
    :disabled="disabled"
    @click="onClick"
    @dblclick.stop
  >
    <icon :name="icon" class="size-4" />
  </button>
</template>
