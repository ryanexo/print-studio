<script setup lang="ts">
import { computed } from 'vue'

import type { InspectorFieldOption } from '../../../core/types'

import Icon from '../ui/icon.vue'

const props = defineProps<{
  disabled?: boolean
  inheritance?: {
    effectiveValue?: number | string
    label: string
    value?: number | string
  }
  label: string
  mixed?: boolean
  options: InspectorFieldOption[]
  readonly?: boolean
  showLabels?: boolean
}>()
const model = defineModel<number | string>()
const emit = defineEmits<{
  change: [value: number | string]
  inherit: []
  'update:modelValue': [value: number | string | undefined]
}>()
const inherited = computed(() => {
  return (
    !props.mixed &&
    Boolean(props.inheritance) &&
    (model.value === undefined || model.value === props.inheritance?.value)
  )
})
const activeValue = computed(() => {
  if (props.mixed) {
    return undefined
  }
  return inherited.value ? props.inheritance?.effectiveValue : model.value
})

function optionVariant(
  option: InspectorFieldOption,
): 'base' | 'outline' | 'text' {
  if (activeValue.value === option.value) {
    return 'base'
  }
  return option.icon && !props.showLabels ? 'outline' : 'text'
}

function select(value: number | string | undefined): void {
  if (
    props.disabled ||
    props.readonly ||
    (!props.mixed && value === model.value)
  ) {
    return
  }
  if (props.mixed && value === model.value) {
    emit('update:modelValue', value)
  } else {
    model.value = value
  }
  if (value === undefined) {
    emit('inherit')
  } else {
    emit('change', value)
  }
}

function selectInherited(): void {
  if (props.inheritance && !inherited.value) {
    select(props.inheritance.value)
  }
}
</script>

<template>
  <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5">
    <div
      class="flex flex-wrap items-center gap-0.5"
      role="group"
      :aria-label="label"
    >
      <t-button
        v-for="option in options"
        :key="option.value"
        :aria-label="option.label"
        :aria-pressed="activeValue === option.value"
        :disabled="disabled || readonly"
        :shape="option.icon && !showLabels ? 'square' : 'rectangle'"
        :theme="activeValue === option.value ? 'primary' : 'default'"
        :title="option.label"
        :variant="optionVariant(option)"
        type="button"
        @click="select(option.value)"
      >
        <template v-if="option.icon" #icon>
          <icon :name="option.icon" class="h-4 w-4" />
        </template>
        <template v-if="showLabels || !option.icon">
          {{ option.label }}
        </template>
      </t-button>
    </div>
    <t-button
      v-if="inheritance"
      :aria-label="`${label}：${inheritance.label}`"
      :aria-pressed="inherited"
      :disabled="disabled || readonly"
      :theme="inherited ? 'primary' : 'default'"
      variant="outline"
      type="button"
      @click="selectInherited"
    >
      {{ inheritance.label }}
    </t-button>
  </div>
</template>
