<template>
  <select
    v-model="model"
    class="w-full rounded-sm border border-edge bg-panel-3 px-1 py-1 text-ink outline-none focus:border-accent"
    @change="$emit('commit')"
  >
    <option
      v-for="option in options"
      :key="String(option.value)"
      :value="option.value"
    >
      {{ option.label }}
    </option>
  </select>
</template>

<script setup lang="ts">
import type { InspectorFieldOption } from '@/core/types'

defineProps<{
  options: InspectorFieldOption[]
}>()

defineEmits<{
  commit: []
}>()

const model = defineModel<number | string>()
</script>
