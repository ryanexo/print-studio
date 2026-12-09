<script setup lang="ts">
import { ref } from 'vue'

import { vInputAttributes } from '../components/control-accessibility'
import { trans } from '../locales/runtime'
import ClientDialog from './client-dialog.vue'

/** 采集可为空的单行输入，确认后原样返回。 */
const props = withDefaults(
  defineProps<{
    cancelLabel?: string
    confirmLabel?: string
    defaultValue?: string
    message?: string
    placeholder?: string
    title: string
  }>(),
  {
    cancelLabel: '',
    confirmLabel: '',
    defaultValue: '',
    message: '',
    placeholder: '',
  },
)
const emit = defineEmits<{ close: []; confirm: [value: string] }>()
const value = ref(props.defaultValue)
/** 保留输入原值，空字符串不代表取消。 */
function confirm(): void {
  emit('confirm', value.value)
}
</script>

<template>
  <client-dialog
    :cancel-label="cancelLabel || trans('client.selection.cancel')"
    :confirm-label="confirmLabel"
    :title="title"
    @cancel="emit('close')"
    @confirm="confirm"
  >
    <p v-if="message" class="whitespace-pre-line [overflow-wrap:anywhere]">
      {{ message }}
    </p>
    <t-input
      v-model="value"
      v-input-attributes="{ 'aria-label': title }"
      autofocus
      :placeholder="placeholder"
      @enter="confirm"
    />
  </client-dialog>
</template>
