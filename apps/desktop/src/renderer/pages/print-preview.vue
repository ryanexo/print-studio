<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'

import type { PrintPreviewData } from '../../shared/contracts'
import type { PageWindowAction } from '../../shared/interaction'
import type { PrintPreviewApi } from '../../shared/print-preview'
import type { PrintParameterDraft } from '../components/printing/print-parameters'

import ClientIcon from '../components/client-icon.vue'
import PrintHtmlPreview from '../components/printing/print-html-preview.vue'
import {
  copiesValid,
  forPrintDevice,
  printFormValues,
  readPrintForm,
} from '../components/printing/print-parameters'
import PrintParametersForm from '../components/printing/print-parameters-form.vue'
import PrintSheetPreview from '../components/printing/print-sheet-preview.vue'
import WindowTitlebar from '../components/window-titlebar.vue'
import { trans } from '../locales/runtime'

/** 独立模态打印窗口：左侧参数、右侧 HTML 矢量预览。 */
const api: PrintPreviewApi = window.printPreview
const isMac = /Mac|iPhone|iPad/.test(navigator.platform)
const maximized = ref(false)
const preview = shallowRef<PrintPreviewData>()
const previewVersion = ref(0)
const printers = ref<Awaited<ReturnType<typeof api.listPrinters>>>([])
const printersStatus = ref<'loading' | 'ready' | 'unavailable'>('loading')
const printerName = ref('')
const copies = ref<number | string>(1)
const values = ref<PrintParameterDraft>(printFormValues())
const loading = ref(true)
const updating = ref(false)
const confirming = ref(false)
const openingPreferences = ref(false)
const ready = ref(false)
const error = ref('')
const warnings = ref<string[]>([])
let disposed = false
let revision = 0
let updateTimer: number | undefined
let unsubscribeWindowState: (() => void) | undefined

const selectedPrinter = computed(() =>
  printers.value.find((printer) => printer.name === printerName.value),
)
const deviceValues = computed(() =>
  forPrintDevice(values.value, selectedPrinter.value),
)
const settings = computed(() => {
  try {
    return readPrintForm({ ...deviceValues.value, mode: 'preview' })
  } catch {
    return undefined
  }
})
const canConfirm = computed(() =>
  Boolean(
    preview.value &&
    ready.value &&
    settings.value &&
    selectedPrinter.value &&
    copiesValid(copies.value) &&
    !openingPreferences.value &&
    !updating.value,
  ),
)

/** 从主进程读取当前打印窗口会话。 */
async function load(): Promise<void> {
  try {
    const [initial, listed] = await Promise.all([
      api.getData(),
      api.listPrinters(),
    ])
    if (disposed) {
      return
    }
    preview.value = initial.preview
    printerName.value = initial.printerName
    copies.value = initial.copies
    values.value = printFormValues(initial.settings)
    warnings.value = initial.warnings
    printers.value = listed
    printersStatus.value = 'ready'
    if (!preview.value) {
      scheduleUpdate()
    }
  } catch (cause) {
    console.error('Failed to load print window', cause)
    error.value = trans('client.printPreview.loadError')
    printersStatus.value = 'unavailable'
  } finally {
    loading.value = false
  }
}

/** 将当前设置发送到主进程，生成新的 HTML 版面。 */
async function updatePreview(current: number): Promise<void> {
  if (!settings.value || !copiesValid(copies.value)) {
    updating.value = false
    return
  }
  updating.value = true
  ready.value = false
  error.value = ''
  try {
    const result = await api.update({
      copies: Number(copies.value),
      options: settings.value,
      printerName: printerName.value,
    })
    if (disposed || current !== revision) {
      return
    }
    if ('error' in result) {
      if (result.error === 'page-limit') {
        error.value = trans('client.quickPrint.previewFailure.pageLimit', {
          max: String(result.maxPages),
          pages: String(result.pages),
        })
      } else {
        error.value = trans(
          result.error === 'pages'
            ? 'client.quickPrint.previewFailure.pages'
            : 'client.quickPrint.previewFailure.render',
        )
      }
      preview.value = undefined
      return
    }
    ready.value = false
    preview.value = result.preview
    previewVersion.value++
    warnings.value = result.warnings
  } catch (cause) {
    if (!disposed && current === revision) {
      console.error('Failed to update print preview', cause)
      error.value = trans('client.quickPrint.previewError')
    }
  } finally {
    if (current === revision) {
      updating.value = false
    }
  }
}

/** 刷新打印机并保持当前草稿。 */
async function refreshPrinters(): Promise<void> {
  printersStatus.value = 'loading'
  try {
    printers.value = await api.listPrinters(true)
    printersStatus.value = 'ready'
  } catch (cause) {
    console.error('Failed to refresh print window printers', cause)
    printersStatus.value = 'unavailable'
  }
}

/** 调用系统打印首选项；关闭后刷新设备能力。 */
async function openPreferences(): Promise<void> {
  if (openingPreferences.value) {
    return
  }
  openingPreferences.value = true
  try {
    await api.openPrinterPreferences(printerName.value)
    await refreshPrinters()
  } catch (cause) {
    console.error('Failed to open printer preferences', cause)
    error.value = trans('client.printPreview.preferencesError')
  } finally {
    openingPreferences.value = false
  }
}

/** 变更参数后重新生成 HTML 预览。 */
function scheduleUpdate(): void {
  const current = ++revision
  ready.value = false
  updating.value = true
  window.clearTimeout(updateTimer)
  updateTimer = window.setTimeout(() => void updatePreview(current), 200)
}

function updateValues(value: PrintParameterDraft): void {
  values.value = value
  scheduleUpdate()
}

function updateCopies(value: number | string): void {
  copies.value = value
  scheduleUpdate()
}

function updatePrinter(value: string): void {
  printerName.value = value
  scheduleUpdate()
}

function reportFailure(): void {
  ready.value = false
  void api.fail().catch((cause: unknown) => {
    if (!disposed) {
      console.error('Failed to report print preview error', cause)
    }
  })
}

/** 确认当前 HTML 版面并关闭打印窗口。 */
async function confirm(): Promise<void> {
  if (!canConfirm.value || confirming.value) {
    return
  }
  confirming.value = true
  try {
    await api.confirm()
  } catch (cause) {
    console.error('Failed to confirm print window', cause)
    error.value = trans('client.printPreview.confirmError')
    confirming.value = false
  }
}

/** 对当前打印窗口执行标题栏操作。 */
function windowAction(action: PageWindowAction): void {
  void api.action(action).catch((cause: unknown) => {
    console.error('Print window action failed', cause)
  })
}

onMounted(() => {
  unsubscribeWindowState = api.onState((value) => {
    maximized.value = value
  })
  void load()
})
onBeforeUnmount(() => {
  disposed = true
  unsubscribeWindowState?.()
  window.clearTimeout(updateTimer)
})
</script>

<template>
  <main
    class="grid h-dvh min-h-0 grid-rows-[auto_minmax(0,1fr)_auto] bg-app text-ink"
  >
    <window-titlebar
      :mac="isMac"
      :maximized="maximized"
      @close="windowAction('close')"
      @maximize="windowAction('maximize')"
      @minimize="windowAction('minimize')"
    >
      <h1 class="m-0 truncate px-6 text-[14px] leading-[1.35] font-[650]">
        {{ trans('client.printPreview.title') }}
      </h1>
    </window-titlebar>
    <section
      class="grid min-h-0 min-w-0 grid-cols-[minmax(19rem,27rem)_minmax(0,1fr)] gap-4 overflow-hidden p-4"
    >
      <aside class="min-h-0 overflow-auto pr-1">
        <t-alert
          v-if="error"
          class="mb-3"
          role="alert"
          theme="error"
          :message="error"
        />
        <print-parameters-form
          :copies="copies"
          :printer-name="printerName"
          :hide-mode="true"
          :show-preferences="true"
          :values="deviceValues"
          :printers="printers"
          :printers-status="printersStatus"
          :refreshing="printersStatus === 'loading'"
          :disabled="loading || confirming || openingPreferences"
          @preferences="openPreferences"
          @refresh="refreshPrinters"
          @update:values="updateValues"
          @update:copies="updateCopies"
          @update:printer-name="updatePrinter"
        />
      </aside>
      <section
        class="grid min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)] gap-2"
      >
        <div class="grid gap-2">
          <h2 class="m-0 text-client-body-lg font-semibold">
            {{ trans('client.printPreview.preview') }}
          </h2>
          <details
            v-if="warnings.length"
            class="pp-warnings min-h-0 overflow-hidden rounded-client-control border border-edge bg-warning-surface text-warning"
          >
            <summary
              class="flex cursor-pointer select-none items-center gap-1.5 px-3 py-1.5 text-client-body-sm"
            >
              <client-icon class="size-3.5 shrink-0" name="alert" />
              <span class="min-w-0 flex-1 truncate">
                {{
                  trans('client.printPreview.warningCount', {
                    count: String(warnings.length),
                  })
                }}
              </span>
              <client-icon
                class="pp-warnings__chevron size-3.5 shrink-0"
                name="chevron-down"
              />
            </summary>
            <ol
              class="m-0 grid max-h-32 list-decimal gap-1 overflow-auto px-3 pb-2 pl-8 text-client-body-sm"
            >
              <li
                v-for="(warning, index) in warnings"
                :key="index"
                class="[overflow-wrap:anywhere]"
              >
                {{ warning }}
              </li>
            </ol>
          </details>
        </div>
        <print-html-preview
          v-if="preview?.html && preview.pages && preview.sheet"
          :key="previewVersion"
          :html="preview.html"
          :pages="preview.pages"
          :sheet="preview.sheet"
          :grayscale="preview.settings?.grayscale"
          :disabled="confirming || updating"
          @ready="ready = $event"
        />
        <print-sheet-preview
          v-else-if="preview?.pdf"
          :key="previewVersion"
          :pdf="preview.pdf"
          :grayscale="preview.settings?.grayscale"
          :disabled="confirming || updating"
          @ready="ready = $event"
          @failure="reportFailure"
        />
        <p
          v-else
          role="status"
          class="m-0 grid place-items-center text-ink-dim"
        >
          {{ trans('client.printPreview.loading') }}
        </p>
      </section>
    </section>
    <footer
      class="flex items-center justify-end gap-3 border-t border-edge px-5 py-3"
    >
      <t-button
        variant="outline"
        :disabled="confirming || openingPreferences"
        @click="windowAction('close')"
      >
        {{ trans('client.selection.cancel') }}
      </t-button>
      <t-button
        theme="primary"
        :disabled="!canConfirm"
        :loading="confirming"
        @click="confirm"
      >
        {{ trans('client.quickPrint.confirmPrint') }}
      </t-button>
    </footer>
  </main>
</template>

<style scoped>
/* details 的展开态和 summary 默认三角标记无法用 Tailwind 任意变体表达。 */
.pp-warnings summary {
  list-style: none;
}
.pp-warnings summary::-webkit-details-marker {
  display: none;
}
.pp-warnings[open] .pp-warnings__chevron {
  transform: rotate(180deg);
}
.pp-warnings__chevron {
  transition: transform 0.15s;
}
</style>
