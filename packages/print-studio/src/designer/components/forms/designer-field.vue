<script setup lang="ts">
import { computed } from 'vue'

import { mergeStudioParts } from '@/composables/studio-part-attrs'
import { useClassPrefix } from '@/composables/use-class-prefix'

import { designerFormProps } from './form-presentation'
import './form-presentation.css'

defineOptions({ inheritAttrs: false })

const bem = useClassPrefix()

const props = defineProps<{
  help?: string
  label?: string
  labelWidth?: number | string
  stacked?: boolean
}>()

const fieldLabelWidth = computed(() => {
  if (!props.label) {
    return 0
  }

  if (props.stacked) {
    return '100%'
  }

  return props.labelWidth ?? designerFormProps.labelWidth
})
</script>

<template>
  <t-form-item
    v-bind="$attrs"
    :data-component="
      mergeStudioParts($attrs['data-component'], 'designer-field')
    "
    :class="bem('designer-field')"
    :label="label"
    :label-width="fieldLabelWidth"
    :label-align="stacked ? 'top' : designerFormProps.labelAlign"
    :help="help"
  >
    <div
      data-component="designer-field__body"
      class="flex w-full min-w-0 items-start gap-2"
      :class="bem('designer-field__body')"
    >
      <div
        data-component="designer-field__control"
        :class="bem('designer-field__control')"
      >
        <slot />
      </div>
      <div
        v-if="$slots.actions"
        data-component="designer-field__actions"
        :class="bem('designer-field__actions')"
      >
        <slot name="actions" />
      </div>
    </div>
  </t-form-item>
</template>
