<script setup lang="ts">
import type {
  SFormInstance,
  SFormLayoutConfig,
  SFormSchema,
  SFormValues,
} from '@printstack/print-studio/ui'

import { SForm } from '@printstack/print-studio/ui'
import { nextTick, onMounted, onUpdated, ref, useId } from 'vue'

/** 使用客户端标签样式渲染 SForm，并关联输入控件名称。 */
defineProps<{
  layout?: SFormLayoutConfig
  modelValue: SFormValues
  schema: SFormSchema
}>()
const emit = defineEmits<{ 'update:modelValue': [value: SFormValues] }>()
const root = ref<HTMLElement>()
const form = ref<SFormInstance>()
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

/** 校验后将焦点交给首个无效控件。 */
async function validate(): Promise<boolean> {
  const result = await form.value?.validate()
  if (result && !result.valid) {
    await nextTick()
    const fields =
      root.value?.querySelectorAll<HTMLElement>('[data-sform-field]')
    const invalid = Array.from(fields ?? []).find(
      (field) =>
        result.fields[field.dataset.sformField ?? '']?.errorMessages.length,
    )
    invalid
      ?.querySelector<HTMLElement>('input, textarea, select, [role="combobox"]')
      ?.focus()
  }
  return result?.valid ?? false
}

defineExpose({ validate })
onMounted(associateLabels)
onUpdated(associateLabels)
</script>

<template>
  <div ref="root">
    <s-form
      ref="form"
      :layout="layout"
      class="client__schema-form"
      :form-props="{ labelAlign: 'top' }"
      :model-value="modelValue"
      :schema="schema"
      @update:model-value="emit('update:modelValue', $event)"
    />
  </div>
</template>
