<script setup lang="ts">
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'

import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker&inline'
import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  useTemplateRef,
  watch,
} from 'vue'

import type { PrintPreviewData } from '@/shared/contracts'
import type { PrintPreviewApi } from '@/shared/print-preview'

import { trans } from '../locales/runtime'
import { describePrintSettings } from '../workspace/print-settings-labels'

/** 查看已排版的纸面，并明确确认后才允许提交给打印机。 */
const api: PrintPreviewApi = window.printPreview
const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
const preview = ref<PrintPreviewData>()
const page = ref(1)
const total = ref(0)
const ready = ref(false)
const failed = ref(false)
const confirming = ref(false)
const confirmationError = ref(false)
const parameters = computed(() =>
  describePrintSettings(preview.value?.settings),
)
const pageLabel = computed(() =>
  trans('client.printPreview.page', {
    page: String(page.value),
    total: String(total.value),
  }),
)
let pdf: PDFDocumentProxy | undefined
let loading: ReturnType<typeof getDocument> | undefined
let worker: undefined | Worker
let task: RenderTask | undefined
let generation = 0
let disposed = false

/** 预览无法完成时结束队列等待；IPC 不可用时保留本地错误提示。 */
function reportFailure(message: string, error: unknown): void {
  console.error(message, error)
  failed.value = true
  void api.fail().catch((cause: unknown) => {
    if (!disposed) {
      console.error('Failed to report print preview error', cause)
    }
  })
}

/** 绘制当前页，浏览时取消过期的渲染任务。 */
async function renderPage(): Promise<void> {
  if (!pdf || !canvas.value) {
    return
  }
  const current = ++generation
  ready.value = false
  task?.cancel()
  try {
    const view = await pdf.getPage(page.value)
    if (current !== generation || !canvas.value) {
      return
    }
    const sheet = canvas.value
    const base = view.getViewport({ scale: 1 })
    const scale = 1200 / Math.max(base.width, base.height)
    const viewport = view.getViewport({ scale })
    sheet.width = Math.ceil(viewport.width)
    sheet.height = Math.ceil(viewport.height)
    task = view.render({ canvas: sheet, intent: 'print', viewport })
    await task.promise
    if (current === generation) {
      ready.value = true
    }
  } catch (error) {
    if (current === generation) {
      reportFailure('Failed to render print preview', error)
    }
  }
}

/** 载入预览字节，PDF 仅绘制至画布，不执行文档链接或脚本。 */
async function loadPreview(): Promise<void> {
  try {
    const data = await api.getData()
    if (disposed) {
      return
    }
    preview.value = data
    worker = new PdfWorker()
    GlobalWorkerOptions.workerPort = worker
    const bytes = Uint8Array.from(atob(data.pdf), (character) =>
      character.charCodeAt(0),
    )
    loading = getDocument({ data: bytes, useWasm: false })
    const document = await loading.promise
    if (disposed) {
      return
    }
    pdf = document
    total.value = document.numPages
    await renderPage()
  } catch (error) {
    if (!disposed) {
      reportFailure('Failed to load print preview', error)
    }
  }
}

/** 将本窗口的确认发送给队列；未确认时可直接关闭。 */
async function confirm(): Promise<void> {
  if (!ready.value || confirming.value) {
    return
  }
  confirming.value = true
  confirmationError.value = false
  try {
    await api.confirm()
  } catch (error) {
    if (!disposed) {
      console.error('Failed to confirm print preview', error)
      confirmationError.value = true
      confirming.value = false
    }
  }
}

/** 关闭预览窗口，使队列结束等待。 */
function close(): void {
  window.close()
}

watch(page, renderPage)
onMounted(loadPreview)
onBeforeUnmount(() => {
  disposed = true
  generation++
  task?.cancel()
  if (!loading) {
    worker?.terminate()
    return
  }
  void loading
    .destroy()
    .catch((error: unknown) => {
      console.error('Failed to release print preview', error)
    })
    .finally(() => worker?.terminate())
})
</script>

<template>
  <main class="grid h-dvh grid-rows-[auto_minmax(0,1fr)_auto] bg-app text-ink">
    <header
      class="flex flex-wrap items-center justify-between gap-3 border-b border-edge p-4"
    >
      <div class="min-w-0">
        <h1 class="m-0 text-lg font-semibold">
          {{ trans('client.printPreview.title') }}
        </h1>
        <p v-if="preview" class="m-0 break-all text-sm text-ink-dim">
          {{
            trans('client.printPreview.target', {
              copies: String(preview.copies),
              printer: preview.printerName,
            })
          }}
        </p>
      </div>
      <div v-if="total" class="flex items-center gap-3">
        <t-button
          variant="outline"
          :disabled="page <= 1 || failed"
          @click="page--"
        >
          {{ trans('client.printPreview.previousPage') }}
        </t-button>
        <span aria-live="polite">{{ pageLabel }}</span>
        <t-button
          variant="outline"
          :disabled="page >= total || failed"
          @click="page++"
        >
          {{ trans('client.printPreview.nextPage') }}
        </t-button>
      </div>
    </header>
    <section class="overflow-auto p-4" :aria-busy="!ready && !failed">
      <t-alert
        v-if="failed"
        theme="error"
        :message="trans('client.printPreview.loadError')"
      />
      <p v-else-if="!ready" role="status" class="text-center text-ink-dim">
        {{ trans('client.printPreview.loading') }}
      </p>
      <canvas
        v-show="ready && !failed"
        ref="canvas"
        role="img"
        :aria-label="pageLabel"
        :class="{ grayscale: preview?.settings?.grayscale }"
        class="mx-auto block h-auto w-auto max-w-full bg-white shadow"
      ></canvas>
    </section>
    <footer class="border-t border-edge p-4">
      <dl
        v-if="preview"
        class="mb-3 grid grid-cols-2 gap-2 text-sm @min-[600px]:grid-cols-4"
      >
        <div
          v-for="parameter in parameters"
          :key="parameter.label"
          class="min-w-0"
        >
          <dt class="text-ink-dim">{{ parameter.label }}</dt>
          <dd class="m-0 break-words">{{ parameter.value }}</dd>
        </div>
      </dl>
      <div class="flex flex-wrap items-center justify-end gap-3">
        <p
          v-if="confirmationError"
          role="alert"
          class="mr-auto text-client-danger"
        >
          {{ trans('client.printPreview.confirmError') }}
        </p>
        <t-button variant="outline" :disabled="confirming" @click="close">
          {{ trans('client.selection.cancel') }}
        </t-button>
        <t-button
          theme="primary"
          :disabled="!ready || failed"
          :loading="confirming"
          @click="confirm"
        >
          {{ trans('client.quickPrint.confirmPrint') }}
        </t-button>
      </div>
    </footer>
  </main>
</template>
