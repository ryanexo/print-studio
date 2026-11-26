<script setup lang="ts">
import type { SFormSchema, SFormValues } from '@printstack/print-studio/ui'

import { SForm } from '@printstack/print-studio/ui'
import { onMounted, onUpdated, ref, useId } from 'vue'

defineProps<{ modelValue: SFormValues; schema: SFormSchema }>()
const emit = defineEmits<{ 'update:modelValue': [value: SFormValues] }>()
const root = ref<HTMLElement>()
const id = useId()

function associateLabels(): void {
  root.value
    ?.querySelectorAll<HTMLElement>('[data-sform-field]')
    .forEach((item, index) => {
      const label = item.querySelector<HTMLElement>('.t-form__label label')
      const control = item.querySelector<HTMLElement>(
        'input, textarea, select, [role="combobox"]',
      )
      if (label && control) {
        label.id = `${id}-label-${index}`
        control.setAttribute('aria-labelledby', label.id)
      }
    })
}

onMounted(associateLabels)
onUpdated(associateLabels)
</script>

<template>
  <div ref="root">
    <s-form
      class="client__schema-form"
      :form-props="{ labelAlign: 'top' }"
      :model-value="modelValue"
      :schema="schema"
      @update:model-value="emit('update:modelValue', $event)"
    />
  </div>
</template>
