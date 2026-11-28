<script setup lang="ts">
import type { PrintSettings } from '@printstack/print-client/contracts'

import { DEFAULT_PRINT_LIMITS } from '@printstack/print-client/contracts'
import { v7 as uuidv7 } from 'uuid'
import { computed, ref } from 'vue'

import type {
  DesktopDialogRequest,
  QuickPrintDialogResult,
} from '@/shared/contracts'

import { trans } from '@/renderer/locales/runtime'
import { vInputAttributes } from '@/renderer/ui/control-accessibility'
import { isListedPrinter } from '@/renderer/workspace/job-console'
import {
  parseQuickPrintInput,
  quickPrintRequest,
  QuickPrintRequestTooLargeError,
} from '@/renderer/workspace/quick-print'

import ClientDialog from './client-dialog.vue'
import { printFormValues, readPrintForm } from './print-parameters'
import PrintParametersForm from './print-parameters-form.vue'

/** 单屏完成快速打印：左侧输入数据与打印参数，右侧实时摘要生效结果。 */
const props = defineProps<{
  request: Extract<DesktopDialogRequest, { kind: 'quick-print' }>['request']
}>()
const emit = defineEmits<{
  complete: [result: QuickPrintDialogResult]
}>()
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
const settings = computed<PrintSettings | undefined>(() => {
  try {
    return readPrintForm(values.value)
  } catch {
    return undefined
  }
})
const canSubmit = computed(
  () =>
    inputValid.value &&
    printerListed.value &&
    validCopies.value &&
    settings.value !== undefined,
)
const confirmLabel = computed(() => {
  if (submitting.value) {
    return trans('client.quickPrint.submitting')
  }
  return trans(
    settings.value?.mode === 'silent'
      ? 'client.quickPrint.confirmPrint'
      : 'client.quickPrint.openPreview',
  )
})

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
  if (!printSettings || !canSubmit.value || submitting.value) {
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
    :cancel-label="trans('client.selection.cancel')"
    :cancel-disabled="submitting"
    :confirm-disabled="!canSubmit || busy"
    :confirm-label="confirmLabel"
    :confirm-loading="submitting"
    :title="trans('client.quickPrint.title')"
    wide
    @cancel="cancel"
    @confirm="submit"
  >
    <div class="qp-dialog">
      <t-alert v-if="error" role="alert" theme="error" :message="error" />
      <print-parameters-form
        v-model:copies="copies"
        v-model:printer-name="printerName"
        v-model:values="values"
        :disabled="submitting"
        :printers="printers"
        :printers-status="printersStatus"
        :refreshing="refreshing"
        :template-name="props.request.template.name"
        :template-pages="props.request.template.document.pages.length"
        @refresh="refreshDevices"
      >
        <template #prepend>
          <section class="qp-dialog__input">
            <label class="qp-dialog__title" for="client-quick-input">
              {{ trans('client.quickPrint.input') }}
            </label>
            <t-textarea
              v-model="inputSource"
              v-input-attributes="{
                id: 'client-quick-input',
                'aria-invalid': inputError ? 'true' : undefined,
                'aria-describedby': 'client-quick-input-hint',
              }"
              :autosize="{ minRows: 3, maxRows: 6 }"
              :disabled="submitting"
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
                inputError ||
                trans('client.quickPrint.inputHint', { empty: '{}' })
              }}
            </p>
          </section>
        </template>
      </print-parameters-form>
    </div>
  </client-dialog>
</template>

<style scoped>
.qp-dialog {
  display: grid;
  min-inline-size: 0;
  gap: var(--td-comp-margin-m);
}

/* 输入数据作为参数表单的首个分组，与后续分组保持相同的分隔节奏。 */
.qp-dialog__input {
  display: grid;
  gap: var(--td-comp-margin-s);
  min-inline-size: 0;
  padding-block-end: var(--td-comp-margin-l);
  border-block-end: 1px dashed var(--td-border-level-1-color);
}

.qp-dialog__title {
  color: var(--td-text-color-primary);
  font-size: var(--td-font-size-body-large);
  font-weight: 600;
}
</style>
