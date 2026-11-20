<script setup lang="ts">
import { computed } from 'vue'

import { designerFormProps } from './form-presentation'
import './form-presentation.css'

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
    class="designer-field"
    :label="label"
    :label-width="fieldLabelWidth"
    :label-align="stacked ? 'top' : designerFormProps.labelAlign"
    :help="help"
  >
    <div class="designer-field__body flex w-full min-w-0 items-start gap-2">
      <div class="designer-field__control"><slot /></div>
      <div v-if="$slots.actions" class="designer-field__actions">
        <slot name="actions" />
      </div>
    </div>
  </t-form-item>
</template>
