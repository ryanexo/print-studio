<script setup lang="ts">
import type { InspectorFieldOption } from '../../../core/types'

import Icon from '../ui/icon.vue'

const props = defineProps<{
  disabled?: boolean
  label: string
  options: InspectorFieldOption[]
  readonly?: boolean
  showLabels?: boolean
}>()
const model = defineModel<number | string>()
const emit = defineEmits<{ change: [value: number | string] }>()

function select(value: number | string): void {
  if (props.disabled || props.readonly || value === model.value) {
    return
  }
  model.value = value
  emit('change', value)
}
</script>

<template>
  <div
    class="flex flex-wrap items-center gap-0.5"
    role="group"
    :aria-label="label"
  >
    <t-button
      v-for="option in options"
      :key="option.value"
      :aria-label="option.label"
      :aria-pressed="model === option.value"
      :disabled="disabled || readonly"
      :shape="option.icon && !showLabels ? 'square' : 'rectangle'"
      :theme="model === option.value ? 'primary' : 'default'"
      :title="option.label"
      :variant="model === option.value ? 'base' : 'text'"
      type="button"
      @click="select(option.value)"
    >
      <template v-if="option.icon" #icon>
        <icon :name="option.icon" class="h-4 w-4" />
      </template>
      <template v-if="showLabels || !option.icon">{{ option.label }}</template>
    </t-button>
  </div>
</template>
