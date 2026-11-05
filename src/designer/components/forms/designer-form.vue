<script setup lang="ts">
import { computed } from 'vue'

import type { SFormSchema, SFormValues } from '@/components/s-form'

import { SForm } from '@/components/s-form'

import { designerFormProps } from './form-presentation'
import './form-presentation.css'

const props = defineProps<{
  formProps?: Record<string, unknown>
  schema: SFormSchema
}>()

const model = defineModel<SFormValues>({ required: true })
const mergedFormProps = computed(function () {
  return { ...designerFormProps, ...props.formProps }
})
</script>

<template>
  <s-form
    v-model="model"
    class="designer-form"
    :schema="schema"
    :form-props="mergedFormProps"
  >
    <template v-for="(_, name) in $slots" #[name]="slotProps">
      <slot :name="name" v-bind="slotProps ?? {}" />
    </template>
  </s-form>
</template>
