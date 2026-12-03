<script setup lang="ts">
import { validateNumber } from './number-validation'
import { useFieldDraft } from './use-field-draft'

const props = defineProps<{
  max?: number
  min?: number
  placeholder?: string
  step?: number
  suffix?: string
  theme?: 'column' | 'normal' | 'row'
}>()
const model = defineModel<number | undefined>()
const emit = defineEmits<{ blur: [] }>()
const { accept, error, finish, revision } = useFieldDraft()

function update(value: number | string | undefined): void {
  if (accept(validateNumber(value, props)) && typeof value === 'number') {
    model.value = value
  }
}

function commit(): void {
  finish()
  emit('blur')
}
</script>

<template>
  <t-form-item
    :status="error ? 'error' : undefined"
    :tips="error || undefined"
    label-width="0"
  >
    <t-input-number
      :key="revision"
      :model-value="model"
      :min="min"
      :max="max"
      :placeholder="placeholder"
      :step="step"
      :suffix="suffix"
      :theme="theme"
      allow-input-over-limit
      @update:model-value="update"
      @blur="commit"
    />
  </t-form-item>
</template>

<style scoped>
.t-form__item {
  margin-bottom: 0;
}
</style>
