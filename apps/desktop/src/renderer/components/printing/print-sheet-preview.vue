<script setup lang="ts">
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'

import { getDocument, PDFWorker } from 'pdfjs-dist'
import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker&inline'
import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  useTemplateRef,
  watch,
} from 'vue'

import { trans } from '@/renderer/locales/runtime'

/** 绘制一份已排版的 PDF，不嵌入查看器或暴露文档操作。数据变化时由调用方重新挂载。 */
const props = defineProps<{
  disabled?: boolean
  grayscale?: boolean
  pdf: string
}>()
const emit = defineEmits<{
  failure: []
  pages: [count: number]
  ready: [ready: boolean]
}>()
const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
const page = ref(1)
const total = ref(0)
const ready = ref(false)
const failed = ref(false)
const pageLabel = computed(() =>
  trans('client.printPreview.page', {
    page: String(page.value),
    total: String(total.value),
  }),
)
let document: PDFDocumentProxy | undefined
let loading: ReturnType<typeof getDocument> | undefined
let worker: undefined | Worker
let pdfWorker: PDFWorker | undefined
let task: RenderTask | undefined
let generation = 0
let disposed = false

/** 标记预览错误并通知宿主禁止确认。 */
function fail(error: unknown): void {
  console.error('Print preview failed', error)
  failed.value = true
  emit('failure')
}

/** 翻页时取消上一页的绘制，只显示当前页。 */
async function renderPage(): Promise<void> {
  const sheet = canvas.value
  if (!document || !sheet) {
    return
  }
  const current = ++generation
  ready.value = false
  emit('ready', false)
  task?.cancel()
  try {
    const view = await document.getPage(page.value)
    if (current !== generation) {
      return
    }
    const base = view.getViewport({ scale: 1 })
    const viewport = view.getViewport({
      scale: 1200 / Math.max(base.width, base.height),
    })
    sheet.width = Math.ceil(viewport.width)
    sheet.height = Math.ceil(viewport.height)
    task = view.render({ canvas: sheet, intent: 'print', viewport })
    await task.promise
    if (current === generation) {
      ready.value = true
      emit('ready', true)
    }
  } catch (error) {
    if (current === generation) {
      fail(error)
    }
  }
}

/** 使用独立 worker 载入 PDF，避免多个预览共用全局端口。 */
async function load(): Promise<void> {
  try {
    worker = new PdfWorker()
    pdfWorker = PDFWorker.create({ port: worker })
    loading = getDocument({
      data: Uint8Array.from(atob(props.pdf), (character) =>
        character.charCodeAt(0),
      ),
      useWasm: false,
      worker: pdfWorker,
    })
    document = await loading.promise
    if (disposed) {
      return
    }
    total.value = document.numPages
    emit('pages', total.value)
    await renderPage()
  } catch (error) {
    if (!disposed) {
      fail(error)
    }
  }
}

watch(page, renderPage)
onMounted(load)
onBeforeUnmount(() => {
  disposed = true
  generation++
  task?.cancel()
  void Promise.resolve(loading?.destroy())
    .catch((error: unknown) => {
      console.error('Failed to release print preview', error)
    })
    .finally(() => {
      pdfWorker?.destroy()
      worker?.terminate()
    })
})
</script>

<template>
  <div class="grid min-w-0 gap-2" :aria-busy="!ready && !failed">
    <header
      v-if="total > 0 && !failed"
      class="flex flex-wrap items-center justify-center gap-2"
    >
      <t-button
        variant="outline"
        :disabled="disabled || page <= 1"
        @click="page = 1"
      >
        {{ trans('client.printPreview.firstPage') }}
      </t-button>
      <t-button
        variant="outline"
        :disabled="disabled || page <= 1"
        @click="page--"
      >
        {{ trans('client.printPreview.previousPage') }}
      </t-button>
      <span aria-live="polite">{{ pageLabel }}</span>
      <t-button
        variant="outline"
        :disabled="disabled || page >= total"
        @click="page++"
      >
        {{ trans('client.printPreview.nextPage') }}
      </t-button>
      <t-button
        variant="outline"
        :disabled="disabled || page >= total"
        @click="page = total"
      >
        {{ trans('client.printPreview.lastPage') }}
      </t-button>
    </header>
    <section
      class="grid min-h-[min(20rem,40dvh)] place-items-center border border-edge bg-panel-2 p-3"
    >
      <t-alert
        v-if="failed"
        role="alert"
        theme="error"
        :message="trans('client.printPreview.loadError')"
      />
      <p v-else-if="!ready" role="status" class="m-0 text-ink-dim">
        {{ trans('client.printPreview.loading') }}
      </p>
      <canvas
        v-show="ready"
        ref="canvas"
        role="img"
        class="block max-h-[min(32rem,54dvh)] max-w-full object-contain"
        :aria-label="pageLabel"
        :class="{ grayscale }"
      ></canvas>
    </section>
  </div>
</template>
