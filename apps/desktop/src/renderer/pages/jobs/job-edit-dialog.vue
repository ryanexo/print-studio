<script setup lang="ts">
import stringify from 'fast-json-stable-stringify'
import { computed, ref, watch } from 'vue'

import type {
  DesktopJob,
  JobEditInput,
  PrinterInfo,
} from '../../../shared/contracts'

import {
  copiesValid,
  forPrintDevice,
  printFormValues,
  readPrintForm,
} from '../../components/printing/print-parameters'
import PrintParametersForm from '../../components/printing/print-parameters-form.vue'
import { isListedPrinter, printerState } from '../../services/job-console'
import { label } from './job-labels'

/** 编辑等待中任务的打印参数；模板与数据保持只读。 */
const props = defineProps<{
  busy: boolean
  job: DesktopJob | undefined
  printers: PrinterInfo[]
  printersStatus: 'loading' | 'ready' | 'unavailable'
  stale: boolean
}>()
const emit = defineEmits<{
  cancel: []
  confirm: [update: JobEditInput]
  refreshPrinters: []
}>()
const copies = ref<number | string>(1)
const destination = ref('')
const values = ref(printFormValues())

const selectedPrinter = computed(() =>
  props.printers.find(({ name }) => name === destination.value),
)
const deviceState = computed(() =>
  printerState(selectedPrinter.value, props.printersStatus === 'ready'),
)
const deviceValues = computed(() =>
  forPrintDevice(values.value, selectedPrinter.value),
)
const settings = computed(() => {
  try {
    return readPrintForm(deviceValues.value)
  } catch {
    return undefined
  }
})
const validDestination = computed(() =>
  isListedPrinter(
    destination.value,
    props.printers,
    props.printersStatus === 'ready',
  ),
)
const validCopies = computed(() => copiesValid(copies.value))
const valid = computed(
  () => validDestination.value && validCopies.value && Boolean(settings.value),
)
/** 无修改时不提供可执行的保存。 */
const changed = computed(() => {
  const job = props.job
  if (!job || !settings.value) {
    return false
  }
  return (
    Number(copies.value) !== (job.copies ?? 1) ||
    destination.value !== job.printerName ||
    stringify(settings.value) !== stringify(job.options ?? {})
  )
})

watch(
  () => props.job?.id,
  () => {
    const job = props.job
    copies.value = job?.copies ?? 1
    destination.value =
      job &&
      isListedPrinter(
        job.printerName,
        props.printers,
        props.printersStatus === 'ready',
      )
        ? job.printerName
        : ''
    values.value = printFormValues(job?.options)
  },
  { immediate: true },
)

/** 保存经过校验的参数；无效输入不提交。 */
function confirm(): void {
  const job = props.job
  if (
    !job ||
    props.stale ||
    !valid.value ||
    !changed.value ||
    !settings.value
  ) {
    return
  }
  emit('confirm', {
    copies: Number(copies.value),
    options: settings.value,
    printerName: destination.value,
  })
}
</script>

<template>
  <t-dialog
    v-if="job"
    attach="body"
    :aria-label="label('editTitle')"
    aria-modal="true"
    class="client-dialog"
    close-on-esc-keydown
    :close-on-overlay-click="false"
    :close-btn="false"
    dialog-class-name="client-dialog-card client-dialog-card--wide"
    :draggable="false"
    :footer="true"
    placement="center"
    role="dialog"
    tabindex="-1"
    :visible="true"
    @close="emit('cancel')"
  >
    <template #header>
      <h2 class="m-0 [overflow-wrap:anywhere]" tabindex="-1">
        {{ label('editTitle') }}
      </h2>
    </template>
    <div class="grid min-w-0 gap-3 text-sm">
      <p class="m-0 text-ink-dim">{{ label('editReadonlyHint') }}</p>
      <t-alert
        v-if="stale"
        theme="warning"
        :message="label('editUnavailable')"
      />
      <print-parameters-form
        v-model:copies="copies"
        v-model:printer-name="destination"
        :values="deviceValues"
        :printers="printers"
        :printers-status="printersStatus"
        :disabled="busy || stale"
        @update:values="values = $event"
        @refresh="emit('refreshPrinters')"
      />
      <t-descriptions
        :title="label('contentInfo')"
        :column="1"
        table-layout="fixed"
      >
        <t-descriptions-item :label="label('contentName')">
          <span data-selectable-text class="font-mono">
            {{ job.name || label('unnamed', { id: job.id.slice(-8) }) }}
          </span>
        </t-descriptions-item>
        <t-descriptions-item :label="label('format')">
          {{ job.format ? label(`formats.${job.format}`) : '' }}
        </t-descriptions-item>
        <t-descriptions-item :label="label('pages')">
          <span class="tabular-nums">{{ job.pages }}</span>
        </t-descriptions-item>
      </t-descriptions>
      <t-alert
        v-if="printersStatus === 'ready' && !validDestination"
        theme="warning"
        :message="
          label(
            printers.length ? 'chooseAvailablePrinter' : 'noAvailablePrinters',
          )
        "
      />
      <t-alert
        v-else-if="deviceState !== 'available' && deviceState !== 'unverified'"
        theme="warning"
        :message="label(`device.${deviceState}`)"
      />
    </div>
    <template #footer>
      <div class="flex flex-wrap justify-end gap-2">
        <t-button
          :disabled="busy"
          theme="default"
          variant="outline"
          @click="emit('cancel')"
        >
          {{ label('cancel') }}
        </t-button>
        <t-button
          :disabled="busy || stale || !valid || !changed"
          :loading="busy"
          theme="primary"
          variant="base"
          @click="confirm"
        >
          {{ label('editSave') }}
        </t-button>
      </div>
    </template>
  </t-dialog>
</template>
