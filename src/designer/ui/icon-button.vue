<script setup lang="ts">
import Icon from './icon.vue'

defineProps<{
  icon: string
  label: string
}>()

defineEmits<{
  click: []
}>()
</script>

<template>
  <button
    type="button"
    :title="label"
    class="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border border-edge bg-panel-3 text-ink-dim hover:border-accent hover:text-ink"
    @click="$emit('click')"
  >
    <icon :name="icon" class="h-4 w-4" />
  </button>
</template>
