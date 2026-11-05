<template>
  <div class="flex items-center gap-1">
    <input
      v-model.number="model"
      type="number"
      class="w-full rounded-sm border border-edge bg-panel-3 px-1.5 py-1 text-ink outline-none focus:border-accent"
      :min="min"
      :max="max"
      :step="step ?? 1"
      @change="$emit('commit')"
    />
    <span v-if="unit" class="shrink-0 text-[10px] text-ink-dim">
      {{ unit }}
    </span>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  max?: number
  min?: number
  step?: number
  unit?: string
}>()

defineEmits<{
  commit: []
}>()

const model = defineModel<number>()
</script>
