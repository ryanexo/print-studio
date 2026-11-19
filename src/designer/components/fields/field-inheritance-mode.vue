<script setup lang="ts">
import { trans } from '@/locales/runtime'

defineProps<{ inheritLabel: string }>()
const model = defineModel<boolean>({ required: true })

function setMode(value: unknown): void {
  model.value = value === 'inherit'
}
</script>

<template>
  <t-radio-group
    :aria-label="inheritLabel"
    :model-value="model ? 'inherit' : 'custom'"
    variant="default-filled"
    size="small"
    @update:model-value="setMode"
  >
    <t-radio-button value="inherit">{{ inheritLabel }}</t-radio-button>
    <t-radio-button value="custom">
      {{ trans('designer.elementWorkspace.customize') }}
    </t-radio-button>
  </t-radio-group>
</template>
