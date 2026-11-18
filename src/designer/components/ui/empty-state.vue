<script setup lang="ts">
import Icon from './icon.vue'

defineProps<{
  icon: string
  message: string
}>()
</script>

<template>
  <div
    class="flex flex-col items-center justify-center gap-2 px-3 py-8 text-center text-xs text-ink-dim"
    role="status"
  >
    <icon :name="icon" class="h-8 w-8 opacity-50" />
    <span>{{ message }}</span>
  </div>
</template>
