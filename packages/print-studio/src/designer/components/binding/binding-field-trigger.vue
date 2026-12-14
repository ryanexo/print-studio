<script setup lang="ts">
import Icon from '../ui/icon.vue'

defineProps<{
  active?: boolean
  disabled?: boolean
  expanded?: boolean
  label: string
}>()
</script>

<template>
  <button
    type="button"
    class="grid size-full place-items-center border-0 bg-transparent p-0 enabled:cursor-pointer disabled:text-ink-disabled"
    :class="active ? 'text-accent' : 'text-inherit'"
    :aria-label="label"
    :aria-expanded="expanded"
    aria-haspopup="dialog"
    :disabled="disabled"
  >
    <icon name="link" class="size-3.5" />
  </button>
</template>
