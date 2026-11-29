<script setup lang="ts">
import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  useTemplateRef,
  watch,
} from 'vue'

import { trans } from '@/renderer/locales/runtime'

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
const pageLabel = computed(() =>
  trans('client.printPreview.page', {
    page: String(page.value),
    total: String(props.pages),
  }),
)
const source = computed(() => {
  const protection = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'">`
  const selection = `<style>[data-print-sheet]:not([data-print-sheet="${page.value}"]) { display: none !important; }</style>`
  return props.html.replace(/<head>/iu, `<head>${protection}${selection}`)
})
let observer: ResizeObserver | undefined

/** 将页码限制在当前输出页范围内。 */
function selectPage(value: number | string): void {
  const number = Number(value)
  if (Number.isSafeInteger(number)) {
    page.value = Math.max(1, Math.min(props.pages, number))
  }
}

watch(
  () => props.pages,
  () => selectPage(page.value),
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
        class="relative overflow-hidden bg-paper shadow-md"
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
    <nav
      class="flex flex-wrap items-center justify-center gap-2"
      :aria-label="trans('client.printPreview.title')"
    >
      <t-button
        variant="text"
        :disabled="disabled || page <= 1"
        @click="selectPage(1)"
      >
        {{ trans('client.printPreview.firstPage') }}
      </t-button>
      <t-button
        variant="text"
        :disabled="disabled || page <= 1"
        @click="selectPage(page - 1)"
      >
        {{ trans('client.printPreview.previousPage') }}
      </t-button>
      <t-input-number
        :value="page"
        :min="1"
        :max="pages"
        :decimal-places="0"
        :disabled="disabled"
        :aria-label="pageLabel"
        @change="selectPage"
      />
      <span aria-live="polite">/ {{ pages }}</span>
      <t-button
        variant="text"
        :disabled="disabled || page >= pages"
        @click="selectPage(page + 1)"
      >
        {{ trans('client.printPreview.nextPage') }}
      </t-button>
      <t-button
        variant="text"
        :disabled="disabled || page >= pages"
        @click="selectPage(pages)"
      >
        {{ trans('client.printPreview.lastPage') }}
      </t-button>
    </nav>
  </div>
</template>
