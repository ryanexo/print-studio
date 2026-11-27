<script setup lang="ts">
import type { PrintSettings } from '@printstack/print-client/contracts'

import { DEFAULT_PRINT_LIMITS } from '@printstack/print-client/contracts'
import { v7 as uuidv7 } from 'uuid'
import { computed, ref, watch } from 'vue'

import type {
  DesktopDialogRequest,
  QuickPrintDialogResult,
} from '@/shared/contracts'

import { trans } from '@/renderer/locales/runtime'
import { ClientForm } from '@/renderer/ui'
import { vInputAttributes } from '@/renderer/ui/control-accessibility'
import { isListedPrinter, printerState } from '@/renderer/workspace/job-console'
import {
  describePrintSettings,
  settingLabel,
} from '@/renderer/workspace/print-settings-labels'
import {
  parseQuickPrintInput,
  quickPrintRequest,
  QuickPrintRequestTooLargeError,
} from '@/renderer/workspace/quick-print'

import ClientDialog from './client-dialog.vue'
import {
  printFormSchema,
  printFormValues,
  readPrintForm,
} from './print-parameters'

/** 以「输入数据 → 打印参数 → 确认打印」分步引导完成快速打印。 */
const props = defineProps<{
  request: Extract<DesktopDialogRequest, { kind: 'quick-print' }>['request']
}>()
const emit = defineEmits<{
  complete: [result: QuickPrintDialogResult]
}>()
const step = ref(0)
const inputLabel = ref<HTMLElement>()
const parametersHeading = ref<HTMLElement>()
const summaryHeading = ref<HTMLElement>()
const inputExample = '{"name": "Sample"}'
const inputSource = ref(props.request.inputSource)
const inputError = ref('')
const printerName = ref(props.request.printerName)
const copies = ref<number | string>(props.request.copies)
const values = ref(printFormValues(props.request.options))
const printers = ref(props.request.printers)
const printersStatus = ref(props.request.printersStatus)
const refreshing = ref(false)
const submitting = ref(false)
const error = ref('')
// 相同草稿和参数重试时保留去重键；只有确认才写入队列。
let submission: undefined | { fingerprint: string; id: string }
const inputValid = computed(() => {
  try {
    parseQuickPrintInput(inputSource.value)
    return true
  } catch {
    return false
  }
})
const printerOptions = computed(() =>
  printers.value.map((printer) => {
    const state = printerState(printer, true)
    const name = printer.displayName || printer.name
    return {
      label:
        state === 'available'
          ? name
          : `${name} · ${trans(`client.jobs.device.${state}`)}`,
      value: printer.name,
    }
  }),
)
const printerListed = computed(() =>
  isListedPrinter(
    printerName.value,
    printers.value,
    printersStatus.value === 'ready',
  ),
)
const validCopies = computed(
  () =>
    Number.isInteger(Number(copies.value)) &&
    Number(copies.value) >= 1 &&
    Number(copies.value) <= DEFAULT_PRINT_LIMITS.maxCopies,
)
const busy = computed(() => submitting.value || refreshing.value)
const schema = computed(() => printFormSchema(values.value, submitting.value))
const settings = computed<PrintSettings | undefined>(() => {
  try {
    return readPrintForm(values.value)
  } catch {
    return undefined
  }
})
const parameters = computed(() => describePrintSettings(settings.value))
const canAdvance = computed(() => {
  if (step.value === 0) {
    return inputValid.value
  }
  return (
    printerListed.value && validCopies.value && settings.value !== undefined
  )
})
const confirmLabel = computed(() => {
  if (submitting.value) {
    return trans('client.quickPrint.submitting')
  }
  if (step.value < 2) {
    return trans('client.quickPrint.next')
  }
  return trans(
    settings.value?.mode === 'silent'
      ? 'client.quickPrint.confirmPrint'
      : 'client.quickPrint.openPreview',
  )
})
const printerLabel = computed(() => {
  const printer = printers.value.find(({ name }) => name === printerName.value)
  return printer?.displayName || printer?.name || printerName.value
})
const inputPreview = computed(() => {
  try {
    return JSON.stringify(parseQuickPrintInput(inputSource.value), null, 2)
  } catch {
    return inputSource.value
  }
})

// 每步的内容重新挂载后，将焦点移到当前步骤的入口。
watch(
  step,
  (current) => {
    if (current === 0) {
      focusInput()
    } else if (current === 1) {
      parametersHeading.value?.focus()
    } else {
      summaryHeading.value?.focus()
    }
  },
  { flush: 'post' },
)

/** 聚焦已显示的数据输入框。 */
function focusInput(): void {
  inputLabel.value?.parentElement?.querySelector('textarea')?.focus()
}

/** 失焦或修改后校验输入数据；留空时不提示，等待继续输入。 */
function validateInput(): void {
  if (!inputSource.value.trim()) {
    inputError.value = ''
    return
  }
  try {
    parseQuickPrintInput(inputSource.value)
    inputError.value = ''
  } catch {
    inputError.value = trans('client.quickPrint.invalidInput')
  }
}

/** 上一步返回编辑，不改动已填内容。 */
function previous(): void {
  if (step.value > 0 && !busy.value) {
    error.value = ''
    step.value--
  }
}

/** 下一步推进引导；最后一步确认提交。 */
function advance(): void {
  if (!canAdvance.value || busy.value) {
    return
  }
  if (step.value < 2) {
    step.value++
    return
  }
  void submit()
}

/** 手动刷新打印机；失败时保留当前列表并在消息中说明。 */
async function refreshDevices(): Promise<void> {
  if (refreshing.value) {
    return
  }
  refreshing.value = true
  try {
    const next = await props.request.refreshPrinters()
    printers.value = next.printers
    printersStatus.value = next.printersStatus
  } finally {
    refreshing.value = false
  }
}

/** 相同草稿和参数重试时保留去重键。 */
async function submit(): Promise<void> {
  const printSettings = settings.value
  if (!printSettings || !canAdvance.value || submitting.value) {
    return
  }
  error.value = ''
  const name = printerName.value
  const count = Number(copies.value)
  const fingerprint = JSON.stringify({
    count,
    name,
    printSettings,
    source: inputSource.value,
  })
  if (submission?.fingerprint !== fingerprint) {
    submission = { fingerprint, id: uuidv7() }
  }
  submitting.value = true
  try {
    const input = parseQuickPrintInput(inputSource.value)
    const request = quickPrintRequest(
      props.request.template.document,
      input,
      name,
      count,
      submission.id,
      printSettings,
    )
    await props.request.submit(request)
    emit('complete', {
      copies: count,
      inputSource: '',
      options: printSettings,
      printerName: name,
      submitted: true,
    })
  } catch (cause) {
    if (cause instanceof QuickPrintRequestTooLargeError) {
      error.value = cause.message
    } else {
      console.error('Quick print submission failed', cause)
      error.value = trans('client.quickPrint.submitError')
    }
  } finally {
    submitting.value = false
  }
}

/** 关闭弹层时保留最近有效的参数和当前输入。 */
function cancel(): void {
  if (submitting.value) {
    return
  }
  emit('complete', {
    copies: validCopies.value ? Number(copies.value) : props.request.copies,
    inputSource: inputSource.value,
    options: settings.value ?? props.request.options,
    printerName: printerName.value,
    submitted: false,
  })
}
</script>

<template>
  <client-dialog
    :actions="
      step > 0
        ? [
            {
              id: 'prev',
              text: trans('client.quickPrint.previous'),
              variant: 'outline',
              disabled: busy,
            },
          ]
        : []
    "
    :cancel-label="trans('client.selection.cancel')"
    :cancel-disabled="submitting"
    :confirm-disabled="!canAdvance || busy"
    :confirm-label="confirmLabel"
    :confirm-loading="submitting"
    :title="trans('client.quickPrint.dialogTitle')"
    @action="previous"
    @cancel="cancel"
    @confirm="advance"
  >
    <div class="qp-dialog">
      <t-steps :current="step">
        <t-step-item :title="trans('client.quickPrint.stepInput')" />
        <t-step-item :title="trans('client.quickPrint.stepParams')" />
        <t-step-item :title="trans('client.quickPrint.stepConfirm')" />
      </t-steps>
      <t-alert v-if="error" role="alert" theme="error" :message="error" />
      <div v-if="step === 0" class="grid gap-2">
        <label ref="inputLabel" for="client-quick-input" class="font-medium">
          {{ trans('client.quickPrint.input') }}
        </label>
        <t-textarea
          v-model="inputSource"
          v-input-attributes="{
            id: 'client-quick-input',
            'aria-invalid': inputError ? 'true' : undefined,
            'aria-describedby': 'client-quick-input-hint',
          }"
          :autosize="{ minRows: 4, maxRows: 8 }"
          :status="inputError ? 'error' : 'default'"
          :placeholder="inputExample"
          @change="validateInput"
          @blur="validateInput"
        />
        <p
          id="client-quick-input-hint"
          class="m-0 text-sm"
          :class="inputError ? 'text-danger' : 'text-ink-dim'"
          aria-live="polite"
        >
          {{
            inputError || trans('client.quickPrint.inputHint', { empty: '{}' })
          }}
        </p>
      </div>
      <div v-else-if="step === 1" class="grid min-w-0 gap-4">
        <h3 ref="parametersHeading" class="sr-only" tabindex="-1">
          {{ trans('client.quickPrint.stepParams') }}
        </h3>
        <t-alert
          v-if="printersStatus !== 'ready' || !printers.length"
          theme="warning"
          :message="
            trans(
              printersStatus === 'ready'
                ? 'client.devices.empty'
                : 'client.jobs.printersUnavailable',
            )
          "
        >
          <template #operation>
            <t-button
              :loading="refreshing"
              variant="text"
              @click="refreshDevices"
            >
              {{ trans('client.printers.refresh') }}
            </t-button>
          </template>
        </t-alert>
        <div class="qp-dialog__fields">
          <div class="grid min-w-0 gap-1">
            <label for="client-quick-printer" class="font-medium">
              {{ trans('client.jobs.printer') }}
            </label>
            <t-select
              v-model="printerName"
              v-input-attributes="{ id: 'client-quick-printer' }"
              :options="printerOptions"
              :disabled="printersStatus !== 'ready'"
              :placeholder="trans('client.quickPrint.printer')"
            />
          </div>
          <div class="grid min-w-0 gap-1">
            <label for="client-quick-copies" class="font-medium">
              {{ trans('client.quickPrint.copies') }}
            </label>
            <t-input-number
              v-model="copies"
              v-input-attributes="{ id: 'client-quick-copies' }"
              :min="1"
              :max="DEFAULT_PRINT_LIMITS.maxCopies"
            />
          </div>
        </div>
        <fieldset class="m-0 min-w-0 border-0 p-0">
          <legend class="mb-1 font-medium">{{ settingLabel('mode') }}</legend>
          <t-radio-group v-model="values.mode">
            <t-radio value="preview">
              {{ settingLabel('modes.preview') }}
            </t-radio>
            <t-radio value="silent">{{ settingLabel('modes.silent') }}</t-radio>
          </t-radio-group>
        </fieldset>
        <client-form
          v-model="values"
          :layout="{ type: 'grid', cols: { xs: 1, sm: 2 } }"
          :schema="schema"
        />
        <p v-if="!settings" role="alert" class="m-0 text-sm text-danger">
          {{ settingLabel('invalid') }}
        </p>
      </div>
      <div v-else class="grid min-w-0 gap-2">
        <h3 ref="summaryHeading" class="sr-only" tabindex="-1">
          {{ trans('client.quickPrint.stepConfirm') }}
        </h3>
        <dl class="qp-dialog__summary">
          <div>
            <dt>{{ trans('client.quickPrint.template') }}</dt>
            <dd :title="props.request.template.name">
              {{ props.request.template.name }}
            </dd>
          </div>
          <div>
            <dt>{{ trans('client.jobs.printer') }}</dt>
            <dd :title="printerLabel">{{ printerLabel }}</dd>
          </div>
          <div>
            <dt>{{ trans('client.quickPrint.copies') }}</dt>
            <dd>{{ copies }}</dd>
          </div>
          <div v-for="parameter in parameters" :key="parameter.label">
            <dt>{{ parameter.label }}</dt>
            <dd :title="parameter.value">{{ parameter.value }}</dd>
          </div>
        </dl>
        <p class="m-0 text-sm text-ink-dim">
          {{ trans('client.quickPrint.input') }}
        </p>
        <pre class="qp-dialog__input" data-selectable-text>{{
          inputPreview
        }}</pre>
      </div>
    </div>
  </client-dialog>
</template>

<style scoped>
.qp-dialog {
  container: qp-dialog / inline-size;
  display: grid;
  min-inline-size: 0;
  gap: var(--td-comp-margin-m);
}
.qp-dialog__fields {
  display: grid;
  gap: var(--td-comp-margin-m);
}
@container qp-dialog (min-width: 24rem) {
  .qp-dialog__fields {
    grid-template-columns: minmax(0, 1fr) 8rem;
  }
}
.qp-dialog__summary {
  display: grid;
  margin: 0;
}
.qp-dialog__summary > div {
  display: flex;
  justify-content: space-between;
  gap: var(--td-comp-margin-s);
  padding-block: var(--td-comp-margin-xs);
}
.qp-dialog__summary > div + div {
  border-block-start: 1px dashed var(--td-border-level-1-color);
}
.qp-dialog__summary dd {
  min-inline-size: 0;
  margin: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.qp-dialog__input {
  max-block-size: 8rem;
  margin: 0;
  overflow: auto;
  padding: var(--td-comp-paddingTB-s) var(--td-comp-paddingLR-m);
  background: var(--td-bg-color-secondarycontainer);
  border: 1px solid var(--td-border-level-1-color);
  border-radius: var(--td-radius-default);
  color: var(--td-text-color-secondary);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
