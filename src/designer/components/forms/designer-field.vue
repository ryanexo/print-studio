<script setup lang="ts">
import { FormItem } from 'tdesign-vue-next'

import { designerFormProps } from './form-presentation'
import './form-presentation.css'

defineProps<{
  help?: string
  label?: string
  labelWidth?: number | string
  stacked?: boolean
}>()
</script>

<template>
  <form-item
    class="designer-field"
    :label="label"
    :label-width="
      stacked ? '100%' : (labelWidth ?? designerFormProps.labelWidth)
    "
    :label-align="stacked ? 'top' : designerFormProps.labelAlign"
    :help="help"
  >
    <div class="designer-field__body">
      <div class="designer-field__control"><slot /></div>
      <div v-if="$slots.actions" class="designer-field__actions">
        <slot name="actions" />
      </div>
    </div>
  </form-item>
</template>
