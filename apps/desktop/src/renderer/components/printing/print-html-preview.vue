<script setup lang="ts">
import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  useTemplateRef,
  watch,
} from 'vue'

import {
  readPrintPreviewHtml,
  serializePrintPreview,
} from '../../services/print-preview-html'
import { previewPageLabel, resolvePreviewPage } from './preview-pages'
import PrintPreviewPagination from './print-preview-pagination.vue'

/** 使用隔离的 HTML 页面预览实际打印版面。 */
const props = defineProps<{
  disabled?: boolean
  grayscale?: boolean
  html: string
  pages: number
  sheet: { height: number; width: number }
}>()
const emit = defineEmits<{ ready: [ready: boolean] }>()
const viewport = useTemplateRef<HTMLElement>('viewport')
const page = ref(1)
const available = ref({ height: 500, width: 400 })
const width = computed(() => (props.sheet.width * 96) / 72)
const height = computed(() => (props.sheet.height * 96) / 72)
const scale = computed(() =>
  Math.min(
    available.value.width / width.value,
    available.value.height / height.value,
    1.5,
  ),
)
const pageLabel = computed(() => previewPageLabel(page.value, props.pages))
const source = computed(() => {
  const preview = readPrintPreviewHtml(props.html)
  const selection = `[data-print-sheet]:not([data-print-sheet="${page.value}"]) { display: none !important; }`
  return serializePrintPreview(
    preview,
    `${selection}\n* { -webkit-user-drag: none; user-select: none; }`,
  )
})
let observer: ResizeObserver | undefined

watch(
  () => props.pages,
  (pages) => {
    page.value = resolvePreviewPage(page.value, pages) ?? 1
  },
)
watch(source, () => emit('ready', false))
onMounted(() => {
  if (!viewport.value) {
    return
  }
  observer = new ResizeObserver(([entry]) => {
    if (entry) {
      available.value = {
        height: Math.max(1, entry.contentRect.height - 24),
        width: Math.max(1, entry.contentRect.width - 24),
      }
    }
  })
  observer.observe(viewport.value)
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <div class="grid min-h-0 min-w-0 grid-rows-[minmax(0,1fr)_auto] gap-3">
    <div
      ref="viewport"
      class="grid min-h-64 min-w-0 place-items-center overflow-hidden bg-panel-2 p-3"
    >
      <div
        class="relative overflow-hidden bg-paper shadow-md outline outline-1 outline-edge"
        :style="{ width: `${width * scale}px`, height: `${height * scale}px` }"
      >
        <iframe
          :key="source"
          class="absolute left-0 top-0 block border-0"
          :class="{ grayscale }"
          sandbox=""
          :title="pageLabel"
          :srcdoc="source"
          :style="{
            width: `${width}px`,
            height: `${height}px`,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
          }"
          @load="emit('ready', true)"
        ></iframe>
      </div>
    </div>
    <print-preview-pagination
      :disabled="disabled"
      editable
      :page="page"
      :pages="pages"
      @update:page="page = $event"
    />
  </div>
</template>
