<script setup lang="ts">
import type { SFormValues } from '@printstack/print-studio/ui'

import { computed } from 'vue'

import type { PrinterSelection } from '../../shared/contracts'

import { ClientForm, ClientHint } from '../components'
import { trans } from '../locales/runtime'
import ClientDialog from './client-dialog.vue'

const props = defineProps<{ request: PrinterSelection; selectedName: string }>()
const emit = defineEmits<{
  complete: [name: null | string]
  select: [name: string]
}>()
const schema = computed(() => [
  {
    field: 'printer',
    label: trans('client.printers.printer'),
    props: {
      options: props.request.printers.map((printer) => {
        return {
          label: printer.displayName || printer.name,
          value: printer.name,
        }
      }),
      placeholder: trans('client.printers.select'),
    },
    type: 'select' as const,
  },
])

function select(values: SFormValues): void {
  if (typeof values.printer === 'string') {
    emit('select', values.printer)
  }
}
</script>

<template>
  <client-dialog
    :cancel-label="trans('client.selection.cancel')"
    :confirm-disabled="!selectedName"
    :confirm-label="trans('client.selection.confirm')"
    :title="trans('client.selection.title')"
    @cancel="emit('complete', null)"
    @confirm="emit('complete', selectedName)"
  >
    <p class="whitespace-pre-line [overflow-wrap:anywhere]">
      {{ trans('client.selection.origin', { origin: request.origin }) }}
    </p>
    <p
      v-if="request.account"
      class="whitespace-pre-line [overflow-wrap:anywhere]"
    >
      {{ trans('client.selection.account', { account: request.account }) }}
    </p>
    <p
      v-if="request.unavailableTarget !== undefined"
      role="alert"
      class="text-danger [overflow-wrap:anywhere]"
    >
      {{
        request.unavailableTarget === null
          ? trans('client.selection.silentTargetMissing')
          : trans('client.selection.silentTargetUnavailable', {
              name: request.unavailableTarget,
            })
      }}
    </p>
    <client-form
      :model-value="{ printer: selectedName }"
      :schema="schema"
      @update:model-value="select"
    />
    <client-hint
      v-if="!request.printers.length"
      class="whitespace-pre-line [overflow-wrap:anywhere]"
    >
      {{ trans('client.selection.empty') }}
    </client-hint>
  </client-dialog>
</template>
