<script setup lang="ts">
import type { SFormSchema, SFormValues } from '@/components/s-form'

import { SForm } from '@/components/s-form'

import { designerFormProps } from './form-presentation'
import './form-presentation.css'

defineProps<{
  formProps?: Record<string, unknown>
  schema: SFormSchema
}>()

const model = defineModel<SFormValues>({ required: true })
</script>

<template>
  <s-form
    v-model="model"
    class="designer-form"
    :schema="schema"
    :form-props="{ ...designerFormProps, ...formProps }"
  >
    <template v-for="(_, name) in $slots" #[name]="slotProps">
      <slot :name="name" v-bind="slotProps ?? {}" />
    </template>
  </s-form>
</template>
