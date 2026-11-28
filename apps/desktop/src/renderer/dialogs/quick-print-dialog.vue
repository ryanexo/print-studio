<script setup lang="ts">
import { v7 as uuidv7 } from 'uuid'
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onBeforeUnmount,
  ref,
  shallowRef,
  useTemplateRef,
} from 'vue'

import type {
  DesktopDialogRequest,
  PreparedPrintPreview,
  PrintRequest,
} from '@/shared/contracts'

import { vInputAttributes } from '@/renderer/components/control-accessibility'
import {
  copiesValid,
  forPrintDevice,
  printFormValues,
  readPrintForm,
} from '@/renderer/components/printing/print-parameters'
import PrintParametersForm from '@/renderer/components/printing/print-parameters-form.vue'
import PrintTaskSummary from '@/renderer/components/printing/print-task-summary.vue'
import { trans } from '@/renderer/locales/runtime'
import { printerState } from '@/renderer/services/job-console'
import {
  parseQuickPrintInput,
  quickPrintRequest,
  QuickPrintRequestTooLargeError,
} from '@/renderer/services/quick-print'

import ClientDialog from './client-dialog.vue'

/** 本地模板快速打印引导：设置、预览和确认共用工作区弹层。 */
const props = defineProps<{
  request: Extract<DesktopDialogRequest, { kind: 'quick-print' }>['request']
}>()
const emit = defineEmits<{ complete: [result: null | true] }>()
const PrintSheetPreview = defineAsyncComponent(async () => {
  const module =
    await import('@/renderer/components/printing/print-sheet-preview.vue')
  return module.default
})
const inputSource = ref('')
const inputTouched = ref(false)
const printerName = ref(props.request.printerName)
const copies = ref<number | string>(1)
const values = ref(printFormValues())
const printers = shallowRef(props.request.printers)
const printersStatus = ref(props.request.printersStatus)
const refreshing = ref(false)
const submitting = ref(false)
const preparing = ref(false)
const error = ref('')
const preview = shallowRef<Extract<PreparedPrintPreview, { id: string }>>()
const previewReady = ref(false)
const previewFailed = ref(false)
const pageCount = ref<number>()
const stepHeading = useTemplateRef<HTMLElement>('stepHeading')
let disposed = false
let generation = 0
let draftRequest: PrintRequest | undefined
let submission: undefined | { fingerprint: string; id: string }

const input = computed(() => {
  try {
    return parseQuickPrintInput(inputSource.value)
  } catch {
    return undefined
  }
})
const inputError = computed(() =>
  (inputTouched.value || inputSource.value.trim()) && !input.value
    ? trans('client.quickPrint.invalidInput')
    : '',
)
const selectedPrinter = computed(() =>
  printers.value.find(({ name }) => name === printerName.value),
)
const state = computed(() =>
  printerState(selectedPrinter.value, printersStatus.value === 'ready'),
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
const validCopies = computed(() => copiesValid(copies.value))
const canProceed = computed(() =>
  Boolean(
    input.value &&
    state.value === 'available' &&
    validCopies.value &&
    settings.value,
  ),
)
const onPreview = computed(
  () => preparing.value || Boolean(preview.value) || previewFailed.value,
)
const confirmLabel = computed(() => {
  let key = 'client.quickPrint.openPreview'
  if (onPreview.value) {
    key = previewFailed.value
      ? 'client.quickPrint.retryPreview'
      : 'client.quickPrint.confirmPrint'
  } else if (values.value.mode === 'silent') {
    key = 'client.quickPrint.startPrint'
  }
  return trans(key)
})

/** 将输入整理为可编辑的两空格缩进 JSON。 */
function formatInput(): void {
  if (input.value) {
    inputSource.value = JSON.stringify(input.value, null, 2)
  }
  inputTouched.value = true
}

/** 刷新设备状态，保留其他设置。 */
async function refreshDevices(): Promise<void> {
  if (refreshing.value) {
    return
  }
  refreshing.value = true
  try {
    const next = await props.request.refreshPrinters()
    printers.value = next.printers
    printersStatus.value = next.printersStatus
  } catch (cause) {
    console.error('Quick print device refresh failed', cause)
    printersStatus.value = 'unavailable'
  } finally {
    refreshing.value = false
  }
}

/** 相同的参数和数据重试时继续使用原去重键。 */
function buildRequest(): PrintRequest | undefined {
  if (!canProceed.value || !settings.value || !input.value) {
    return undefined
  }
  const count = Number(copies.value)
  const fingerprint = JSON.stringify([
    count,
    printerName.value,
    settings.value,
    input.value,
  ])
  if (submission?.fingerprint !== fingerprint) {
    submission = { fingerprint, id: uuidv7() }
  }
  return quickPrintRequest(
    props.request.template.document,
    input.value,
    printerName.value,
    count,
    submission.id,
    settings.value,
  )
}

/** 释放已离开的预览，不影响之后的请求。 */
function discard(id: string): void {
  try {
    void Promise.resolve(props.request.discardPreview(id)).catch(
      (cause: unknown) => {
        console.error('Failed to release quick print preview', cause)
      },
    )
  } catch (cause) {
    console.error('Failed to release quick print preview', cause)
  }
}

/** 打开弹层内预览；生成失败时提供重试或返回设置。 */
async function openPreview(): Promise<void> {
  if (preparing.value || refreshing.value || submitting.value) {
    return
  }
  error.value = ''
  let request: PrintRequest | undefined
  try {
    request = buildRequest()
  } catch (cause) {
    showError(cause, 'previewError')
    return
  }
  if (!request) {
    return
  }
  const version = ++generation
  const previous = preview.value
  if (previous) {
    discard(previous.id)
  }
  preview.value = undefined
  previewReady.value = false
  previewFailed.value = false
  pageCount.value = undefined
  preparing.value = true
  draftRequest = request
  void nextTick(() => stepHeading.value?.focus())
  try {
    const result = await props.request.prepare(request)
    if (disposed || version !== generation) {
      if ('id' in result) {
        discard(result.id)
      }
      return
    }
    if ('error' in result) {
      previewFailed.value = true
      error.value = trans(`client.quickPrint.previewFailure.${result.error}`)
    } else {
      preview.value = result
    }
  } catch (cause) {
    if (!disposed && version === generation) {
      previewFailed.value = true
      showError(cause, 'previewError')
    }
  } finally {
    if (version === generation) {
      preparing.value = false
    }
  }
}

/** 展示可修正的错误，不把宿主异常或堆栈当作界面文案。 */
function showError(
  cause: unknown,
  fallback: 'previewError' | 'submitError',
): void {
  if (cause instanceof QuickPrintRequestTooLargeError) {
    error.value = cause.message
  } else {
    console.error(`Quick print ${fallback}`, cause)
    error.value = trans(`client.quickPrint.${fallback}`)
  }
}

/** 预览确认复用已经绘制的产物；静默打印直接入队。 */
async function submit(): Promise<void> {
  if (
    submitting.value ||
    refreshing.value ||
    (onPreview.value && !previewReady.value)
  ) {
    return
  }
  submitting.value = true
  error.value = ''
  try {
    const request = preview.value ? draftRequest : buildRequest()
    if (!request) {
      return
    }
    await props.request.submit(request, preview.value?.id)
    emit('complete', true)
  } catch (cause) {
    showError(cause, 'submitError')
  } finally {
    submitting.value = false
  }
}

/** 主操作始终对应当前步骤和打印方式。 */
function confirm(): void {
  if (
    previewFailed.value ||
    (!onPreview.value && values.value.mode === 'preview')
  ) {
    void openPreview()
  } else {
    void submit()
  }
}

/** 从预览返回时不提交，保留原设置和输入。 */
function backToSettings(): void {
  generation++
  if (preview.value) {
    discard(preview.value.id)
  }
  preview.value = undefined
  preparing.value = false
  previewFailed.value = false
  error.value = ''
  draftRequest = undefined
  void nextTick(() => stepHeading.value?.focus())
}

/** 关闭设置并放弃本次输入；在预览中则返回设置。 */
function cancel(): void {
  if (submitting.value) {
    return
  }
  if (onPreview.value) {
    backToSettings()
    return
  }
  emit('complete', null)
}

onBeforeUnmount(() => {
  disposed = true
  if (preview.value) {
    discard(preview.value.id)
  }
})
</script>

<template>
  <client-dialog
    :cancel-label="
      onPreview
        ? trans('client.quickPrint.backToSettings')
        : trans('client.selection.cancel')
    "
    :cancel-disabled="submitting"
    :confirm-disabled="
      refreshing ||
      preparing ||
      (onPreview ? !previewFailed && !previewReady : !canProceed)
    "
    :confirm-label="confirmLabel"
    :confirm-loading="submitting || preparing"
    :title="trans('client.quickPrint.title')"
    wide
    @cancel="cancel"
    @confirm="confirm"
  >
    <div class="qp-dialog min-w-0">
      <h3 ref="stepHeading" class="m-0 mb-3 text-client-body-lg" tabindex="-1">
        {{
          onPreview
            ? trans('client.quickPrint.previewStep')
            : trans('client.quickPrint.settingsStep')
        }}
      </h3>
      <t-alert v-if="error" role="alert" theme="error" :message="error" />
      <div class="qp-dialog mt-2 grid gap-3">
        <div class="min-w-0">
          <template v-if="onPreview">
            <p v-if="preparing" role="status" class="text-ink-dim">
              {{ trans('client.printPreview.loading') }}
            </p>
            <print-sheet-preview
              v-if="preview"
              :key="preview.id"
              :pdf="preview.preview.pdf"
              :grayscale="preview.preview.settings?.grayscale"
              :disabled="submitting"
              @ready="previewReady = $event"
              @pages="pageCount = $event"
              @failure="previewFailed = true"
            />
          </template>
          <print-parameters-form
            v-else
            v-model:copies="copies"
            v-model:printer-name="printerName"
            :values="deviceValues"
            :printers="printers"
            :printers-status="printersStatus"
            :refreshing="refreshing"
            :disabled="submitting"
            @update:values="values = $event"
            @refresh="refreshDevices"
          >
            <template #prepend>
              <section class="grid gap-2 border-b border-edge pb-3">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <label
                    class="text-client-body-lg font-semibold"
                    for="client-quick-input"
                  >
                    {{ trans('client.quickPrint.input') }}
                  </label>
                  <t-button
                    variant="outline"
                    :disabled="!input || submitting"
                    @click="formatInput"
                  >
                    {{ trans('client.quickPrint.formatInput') }}
                  </t-button>
                </div>
                <t-textarea
                  v-model="inputSource"
                  v-input-attributes="{
                    id: 'client-quick-input',
                    'aria-invalid': inputError ? 'true' : undefined,
                    'aria-describedby': 'client-quick-input-hint',
                    spellcheck: 'false',
                  }"
                  class="qp-dialog__json"
                  :autosize="{ minRows: 3, maxRows: 5 }"
                  :status="inputError ? 'error' : 'default'"
                  :disabled="submitting"
                  placeholder='{ "name": "Sample" }'
                  @blur="inputTouched = true"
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
        <print-task-summary
          class="qp-dialog__summary"
          :name="request.template.name"
          :format="trans('client.quickPrint.templateFormat')"
          :pages="
            onPreview ? pageCount : request.template.document.pages.length
          "
          :actual-pages="onPreview"
          :copies="copies"
          :printer-name="printerName"
          :printer="selectedPrinter"
          :verified="printersStatus === 'ready'"
          :settings="settings"
          :invalid="!settings || !validCopies"
        >
          <template v-if="preview?.warnings.length" #default>
            <t-alert
              theme="error"
              :message="trans('client.quickPrint.renderWarnings')"
            />
          </template>
        </print-task-summary>
      </div>
    </div>
  </client-dialog>
</template>

<style scoped>
.qp-dialog {
  container: quick-print / inline-size;
}

/* 弹层宽度足够时切换为双栏，摘要侧固定吸附顶部。 */
@container quick-print (min-width: 45rem) {
  .qp-dialog__layout {
    grid-template-columns: minmax(0, 1fr) 16.5rem;
    align-items: start;
  }
  .qp-dialog__summary {
    position: sticky;
    top: 0;
  }
}

.qp-dialog__json :deep(textarea) {
  font-family: ui-monospace, Consolas, monospace;
}
</style>
