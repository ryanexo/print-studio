<script setup lang="ts">
import { computed, useId } from 'vue'

import type { PrinterSelection } from '../../shared/contracts'

import { ClientHint } from '../components'
import { trans } from '../locales/runtime'
import ClientDialog from './client-dialog.vue'

/** 在宿主提供的打印机中选择一次性打印目标。 */
const props = defineProps<{ request: PrinterSelection; selectedName: string }>()
const emit = defineEmits<{
  complete: [name: null | string]
  select: [name: string]
}>()
const printerId = useId()
const printers = computed(() =>
  props.request.printers.map((printer) => {
    return {
      label: printer.displayName || printer.name,
      value: printer.name,
    }
  }),
)

/** 单选打印机时只接受字符串形式的设备名。 */
function select(value: unknown): void {
  if (typeof value === 'string') {
    emit('select', value)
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
    <div class="grid gap-client-gutter-s">
      <label :for="printerId">{{ trans('client.printers.printer') }}</label>
      <t-select
        :value="selectedName"
        :input-props="{ id: printerId }"
        :options="printers"
        :placeholder="trans('client.printers.select')"
        @change="select"
      />
    </div>
    <client-hint
      v-if="!request.printers.length"
      class="whitespace-pre-line [overflow-wrap:anywhere]"
    >
      {{ trans('client.selection.empty') }}
    </client-hint>
  </client-dialog>
</template>
