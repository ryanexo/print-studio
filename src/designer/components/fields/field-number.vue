<script setup lang="ts">
import { InputNumber } from 'tdesign-vue-next'

defineProps<{
  max?: number
  min?: number
  step?: number
  unit?: string
}>()

const emit = defineEmits<{
  blur: [value: unknown]
  commit: []
}>()

const model = defineModel<number>()
function commitBlur(value: unknown): void {
  emit('blur', value)
  emit('commit')
}
</script>

<template>
  <input-number
    v-model="model"
    theme="normal"
    :suffix="unit"
    :min="min"
    :max="max"
    :step="step ?? 1"
    @blur="commitBlur"
  />
</template>
