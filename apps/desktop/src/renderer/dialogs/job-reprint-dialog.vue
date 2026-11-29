<script setup lang="ts">
import { DEFAULT_PRINT_LIMITS } from '@printstack/print-client/contracts'
import { computed, ref, watch } from 'vue'

import type { DesktopDialogRequest, PrinterInfo } from '@/shared/contracts'

import { copiesValid } from '../components/printing/print-parameters'
import { label } from '../pages/jobs/job-labels'
import { isListedPrinter } from '../services/job-console'
import ClientDialog from './client-dialog.vue'

/** 为一次重新打印选择目标与份数，并在同一弹层确认。 */
const props = defineProps<{
  printers: PrinterInfo[]
  printersReady: boolean
  request: Extract<DesktopDialogRequest, { kind: 'job-reprint' }>['request']
}>()
const emit = defineEmits<{
  close: []
  confirm: [settings: { copies: number; printerName: string }]
  refreshPrinters: []
}>()
const copies = ref<number | string>(props.request.job.copies ?? 1)
const destination = ref('')
const destinationTouched = ref(false)
const originalAvailable = computed(() =>
  isListedPrinter(
    props.request.job.printerName,
    props.printers,
    props.printersReady,
  ),
)
const validDestination = computed(() =>
  isListedPrinter(destination.value, props.printers, props.printersReady),
)
const validCopies = computed(() => copiesValid(copies.value))
const warning = computed(() => {
  if (!props.printersReady) {
    return 'printersUnverified'
  }
  if (!props.printers.length) {
    return 'noAvailablePrinters'
  }
  if (!originalAvailable.value && !validDestination.value) {
    return 'missingPrinterHint'
  }
  return validDestination.value ? undefined : 'chooseAvailablePrinter'
})

watch(
  originalAvailable,
  (available) => {
    if (!destinationTouched.value) {
      destination.value = available ? props.request.job.printerName : ''
    }
  },
  { immediate: true },
)

/** 仅提交当前设备列表中存在的目的地和有效份数。 */
function confirm(): void {
  if (validDestination.value && validCopies.value) {
    emit('confirm', {
      copies: Number(copies.value),
      printerName: destination.value,
    })
  }
}
</script>

<template>
  <client-dialog
    :title="label('actions.reprint')"
    :confirm-label="label('confirmReprint')"
    :cancel-label="label('cancel')"
    :confirm-disabled="!validDestination || !validCopies"
    @cancel="emit('close')"
    @confirm="confirm"
  >
    <p class="m-0 text-ink-dim">{{ label('reprintNote') }}</p>
    <t-alert
      v-if="request.job.status === 'unknown'"
      class="mt-3"
      theme="warning"
      :message="label('unknownReprintNote')"
    />
    <div class="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
      <div class="grid min-w-0 content-start gap-1">
        <label for="job-reprint-printer">{{ label('printTarget') }}</label>
        <t-select
          v-model="destination"
          :disabled="!printersReady || !printers.length"
          :status="printersReady && !validDestination ? 'error' : 'default'"
          :input-props="{
            id: 'job-reprint-printer',
            'aria-describedby': warning
              ? 'job-reprint-printer-hint'
              : undefined,
            'aria-invalid': printersReady && !validDestination,
          }"
          :placeholder="label('choosePrinter')"
          @change="destinationTouched = true"
        >
          <t-option
            v-for="printer in printers"
            :key="printer.name"
            :value="printer.name"
            :label="printer.displayName || printer.name"
          />
        </t-select>
      </div>
      <div class="grid min-w-0 content-start gap-1">
        <label for="job-reprint-copies">{{ label('copies') }}</label>
        <t-input-number
          v-model="copies"
          class="!w-full min-w-0"
          theme="normal"
          :input-props="{
            id: 'job-reprint-copies',
            name: 'job-copies',
            'aria-describedby': !validCopies
              ? 'job-reprint-copies-hint'
              : undefined,
            'aria-invalid': !validCopies,
          }"
          :min="1"
          :max="DEFAULT_PRINT_LIMITS.maxCopies"
          :step="1"
          :status="validCopies ? 'default' : 'error'"
          allow-input-over-limit
        />
      </div>
      <div
        v-if="warning"
        class="col-span-full flex flex-wrap items-center gap-x-2"
      >
        <p id="job-reprint-printer-hint" class="m-0 text-ink-dim" role="status">
          {{ label(warning) }}
        </p>
        <t-button
          v-if="!printersReady || !printers.length"
          size="small"
          variant="text"
          @click="emit('refreshPrinters')"
        >
          {{ label('refreshPrinters') }}
        </t-button>
      </div>
      <p
        v-if="!validCopies"
        id="job-reprint-copies-hint"
        class="col-span-full m-0 text-danger"
      >
        {{
          label('invalidCopies', {
            max: String(DEFAULT_PRINT_LIMITS.maxCopies),
          })
        }}
      </p>
    </div>
  </client-dialog>
</template>
