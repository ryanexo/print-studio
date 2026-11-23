<script setup lang="ts">
import type { ComputedRef, Slots } from 'vue'

import { computed, useSlots } from 'vue'

import type { SFormSchema, SFormValues } from '@/components/s-form'

import { SForm } from '@/components/s-form'
import { useClassPrefix } from '@/composables/use-class-prefix'

import { designerFormProps } from './form-presentation'
import './form-presentation.css'

const bem = useClassPrefix()

const props = defineProps<{
  formProps?: Record<string, unknown>
  schema: SFormSchema
}>()

const model = defineModel<SFormValues>({ required: true })
const slots: Slots = useSlots()
const slotNames: ComputedRef<string[]> = computed((): string[] =>
  Object.keys(slots),
)
const mergedFormProps = computed(() => {
  return { ...designerFormProps, ...props.formProps }
})
</script>

<template>
  <s-form
    v-model="model"
    :class="bem('designer-form')"
    :schema="schema"
    :form-props="mergedFormProps"
  >
    <template v-for="name in slotNames" #[name]="slotProps">
      <slot :name="name" v-bind="slotProps ?? {}" />
    </template>
  </s-form>
</template>
