<script setup lang="ts">
import type { SFormValues } from '@printstack/print-studio/ui'

import { computed, ref } from 'vue'

import { ClientForm } from '../components'
import { trans } from '../locales/runtime'
import ClientDialog from './client-dialog.vue'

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
const schema = computed(() => [
  {
    field: 'value',
    props: {
      autofocus: true,
      onEnter: confirm,
      placeholder: props.placeholder,
    },
    type: 'input' as const,
  },
])

function confirm(): void {
  emit('confirm', value.value)
}
function update(values: SFormValues): void {
  value.value = String(values.value ?? '')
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
    <client-form
      :model-value="{ value }"
      :schema="schema"
      @update:model-value="update"
    />
  </client-dialog>
</template>
