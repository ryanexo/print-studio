<script setup lang="ts">
/** 元素设置预览：复用注册渲染器，管理示例数据、画布缩放与工作区区域标记。 */
import { useResizeObserver } from '@vueuse/core'
import { computed, nextTick, ref, watch } from 'vue'

import type { ElementNode } from '../../../core/types'

import { PopupLayerSelect } from '../../../components/popup-layer/popup-layer-select'
import { useClassPrefix } from '../../../composables/use-class-prefix'
import {
  createDataContext,
  resolveElementNode,
  WarningCollector,
} from '../../../core/data-context'
import { buildSampleInput } from '../../../core/data-source'
import { iterateElementContainers } from '../../../core/document-model'
import { PX_PER_MM } from '../../../core/units'
import { trans } from '../../../locales/runtime'
import { useEditorContext } from '../../context/editor-context'
import { useElementDefinition } from '../../context/use-element-definition'
import { previewWheelScale, previewZoomOffset } from './preview-zoom'

const props = defineProps<{
  cardsLayout: boolean
  highlight?: string
  node: ElementNode
}>()
const bem = useClassPrefix()
const ctx = useEditorContext()
const store = ctx.store()
const definition = useElementDefinition(() => props.node.type)
const mode = ref<'sample' | 'wireframe'>('sample')
const fit = ref(true)
const previewCanvas = ref<HTMLElement>()
const previewDimensions = ref({ height: 0, width: 0 })
const fitScale = ref(1)
const zoom = ref(100)
const previewPaper = ref<HTMLElement>()
const zoomOptions = computed(() => {
  const values = [50, 80, 100, 125]
  if (!values.includes(zoom.value)) {
    values.push(zoom.value)
    values.sort((first, second) => first - second)
  }
  const options: { label: string; value: number | string }[] = values.map(
    (value) => {
      return { label: `${Math.round(value)}%`, value }
    },
  )
  if (props.cardsLayout) {
    options.unshift({
      label: trans('designer.elementWorkspace.fitPreview'),
      value: 'fit',
    })
  }
  return options
})
const zoomValue = computed({
  get: () => (props.cardsLayout && fit.value ? 'fit' : zoom.value),
  set(value: number | string) {
    fit.value = value === 'fit'
    if (typeof value === 'number') {
      zoom.value = value
    }
  },
})
const preview = computed(() => {
  const warnings = new WarningCollector()
  const node = resolveElementNode(
    props.node,
    {
      ...createDataContext(buildSampleInput(store.document.data)),
      elements: ctx.elements,
    },
    warnings,
  )
  const page = iterateElementContainers(store.document.data).find((container) =>
    container.elements.some((element) => element.id === node.id),
  )
  let html = ''
  if (page && node.visible && definition.value) {
    const context = {
      document: store.document.data,
      node,
      onWarning: (message: string) => warnings.add(message),
      page,
      props: node.props,
    }
    html =
      definition.value.settingsDialog?.preview?.(context, mode.value) ??
      definition.value.toHtml(context)
  }

  return {
    height: node.height,
    html,
    warnings: warnings.list(),
    width: node.width,
  }
})

function measurePreview(): void {
  const canvas = previewCanvas.value
  if (!props.cardsLayout || !canvas) {
    return
  }
  const css = getComputedStyle(canvas)
  const width =
    canvas.clientWidth -
    parseFloat(css.paddingLeft) -
    parseFloat(css.paddingRight)
  const height =
    canvas.clientHeight -
    parseFloat(css.paddingTop) -
    parseFloat(css.paddingBottom)
  const radians = (props.node.rotation * Math.PI) / 180
  const cos = Math.abs(Math.cos(radians))
  const sin = Math.abs(Math.sin(radians))
  const paperWidth = preview.value.width * PX_PER_MM
  const paperHeight = preview.value.height * PX_PER_MM
  const bounds = {
    height: paperWidth * sin + paperHeight * cos,
    width: paperWidth * cos + paperHeight * sin,
  }
  previewDimensions.value = bounds
  fitScale.value = Math.min(
    1,
    Math.max(0, width) / (bounds.width || 1),
    Math.max(0, height) / (bounds.height || 1),
  )
}

async function zoomPreview(event: WheelEvent): Promise<void> {
  const scale = previewWheelScale(
    event,
    props.cardsLayout && fit.value ? fitScale.value : zoom.value / 100,
  )
  const viewport = event.currentTarget
  const paper = previewPaper.value
  if (scale === undefined || !(viewport instanceof HTMLElement) || !paper) {
    return
  }
  event.preventDefault()
  const nextZoom = Math.round(scale * 10000) / 100
  if (!fit.value && nextZoom === zoom.value) {
    return
  }
  const previousScale = Number(paper.style.zoom)
  const pointer = { x: event.clientX, y: event.clientY }
  const previousRect = paper.getBoundingClientRect()
  fit.value = false
  zoom.value = nextZoom
  await nextTick()
  if (
    paper !== previewPaper.value ||
    zoom.value !== nextZoom ||
    !previousScale
  ) {
    return
  }
  const offset = previewZoomOffset(
    pointer,
    previousRect,
    paper.getBoundingClientRect(),
    zoom.value / 100 / previousScale,
  )
  viewport.scrollBy(offset.x, offset.y)
}

// 纸面尺寸由模型给出，观察视口边框盒，避免缩放或滚动条回写触发重复测量。
useResizeObserver(previewCanvas, measurePreview, { box: 'border-box' })
watch(
  [
    () => props.node.rotation,
    () => preview.value.width,
    () => preview.value.height,
    fit,
  ],
  measurePreview,
  { flush: 'post' },
)
</script>

<template>
  <aside
    data-component="settings-workspace__preview"
    :data-preview-layout="cardsLayout ? 'cards' : undefined"
    class="border-l border-edge flex flex-col min-w-0 min-h-0"
    :class="bem('settings-workspace__preview')"
  >
    <div
      data-component="settings-workspace__toolbar"
      class="flex items-center justify-between gap-2 border-b border-edge min-h-14 [padding:10px_16px]"
      :class="bem('settings-workspace__toolbar')"
    >
      <strong class="flex items-center gap-2">
        <span
          v-if="cardsLayout"
          aria-hidden="true"
          class="w-2 h-2 rounded-full bg-success"
        ></span>
        {{ trans('designer.elementWorkspace.preview') }}
      </strong>
      <div
        data-part="settings-workspace__preview-actions"
        class="flex min-w-0 flex-wrap items-center gap-2"
      >
        <t-radio-group
          v-if="cardsLayout && definition?.settingsDialog?.preview"
          v-model="mode"
          :aria-label="trans('designer.elementWorkspace.previewMode')"
          data-part="settings-workspace__preview-mode"
          size="medium"
          variant="primary-filled"
        >
          <t-radio-button value="sample">
            {{ trans('designer.elementWorkspace.sample') }}
          </t-radio-button>
          <t-radio-button value="wireframe">
            {{ trans('designer.elementWorkspace.wireframe') }}
          </t-radio-button>
        </t-radio-group>
        <popup-layer-select
          v-model="zoomValue"
          :auto-width="cardsLayout"
          size="medium"
          :options="zoomOptions"
          :aria-label="
            trans(
              cardsLayout
                ? 'designer.elementWorkspace.zoom'
                : 'designer.elementWorkspace.preview',
            )
          "
        />
      </div>
    </div>
    <p
      class="text-ink-dim flex flex-wrap justify-between gap-x-3 px-4 py-2"
      data-part="settings-workspace__preview-hint"
      :class="bem('settings-workspace__hint')"
    >
      <span>
        {{
          trans(
            cardsLayout
              ? 'designer.elementWorkspace.cardsPreviewHint'
              : 'designer.elementWorkspace.previewHint',
          )
        }}
      </span>
      <span v-if="cardsLayout" class="tabular-nums whitespace-nowrap">
        {{
          trans('designer.elementWorkspace.dimensions', {
            height: Number(preview.height.toFixed(2)),
            width: Number(preview.width.toFixed(2)),
          })
        }}
      </span>
    </p>
    <div
      ref="previewCanvas"
      data-component="settings-workspace__canvas"
      :data-fit="cardsLayout && fit"
      :data-preview-mode="cardsLayout ? mode : undefined"
      :data-highlight="highlight"
      class="flex-1 min-h-0 overflow-auto p-6 bg-(--td-bg-color-secondarycontainer)"
      :class="bem('settings-workspace__canvas')"
      @wheel="zoomPreview"
    >
      <!-- HTML 由注册的元素渲染器生成，与打印输出共用。 -->
      <!-- eslint-disable vue/no-v-html -->
      <div
        v-if="cardsLayout"
        class="relative grid place-items-center min-w-0 min-h-0"
        :style="{
          height: `${previewDimensions.height * (fit ? fitScale : zoom / 100)}px`,
          width: `${previewDimensions.width * (fit ? fitScale : zoom / 100)}px`,
        }"
      >
        <div
          ref="previewPaper"
          data-test-part="settings-workspace__paper"
          class="absolute bg-paper text-paper-ink [box-shadow:0_2px_12px_var(--color-shadow-soft)]"
          :class="bem('settings-workspace__paper')"
          :style="{
            width: `${preview.width * PX_PER_MM}px`,
            height: `${preview.height * PX_PER_MM}px`,
            opacity: mode === 'sample' ? node.opacity : 1,
            transform: `rotate(${node.rotation}deg)`,
            zoom: fit ? fitScale : zoom / 100,
          }"
          v-html="preview.html"
        ></div>
      </div>
      <div
        v-else
        ref="previewPaper"
        data-test-part="settings-workspace__paper"
        class="bg-paper text-paper-ink [box-shadow:0_2px_12px_var(--color-shadow-soft)]"
        :class="bem('settings-workspace__paper')"
        :style="{
          width: `${preview.width * PX_PER_MM}px`,
          minHeight: `${preview.height * PX_PER_MM}px`,
          zoom: zoom / 100,
        }"
        v-html="preview.html"
      ></div>
      <!-- eslint-enable vue/no-v-html -->
    </div>
    <ul
      v-if="preview.warnings.length"
      data-test-part="settings-workspace__warnings"
      class="max-h-35 overflow-auto text-compact [padding:12px_20px] [color:var(--td-warning-color)]"
      :class="bem('settings-workspace__warnings')"
      role="status"
    >
      <li v-for="warning in preview.warnings" :key="warning">
        {{ warning }}
      </li>
    </ul>
  </aside>
</template>

<style scoped>
[data-component='settings-workspace__preview']:not(
    [data-preview-layout='cards']
  )
  [data-component='settings-workspace__toolbar']
  :deep(.t-select__wrap) {
  width: var(--designer-control-width-short);
}

:global(
  :root[theme-mode='light'] [data-component='settings-workspace__canvas']
) {
  background: var(--color-preview-canvas);
}

[data-preview-layout='cards'] {
  background: var(--color-panel);
}
[data-preview-layout='cards'] [data-component='settings-workspace__toolbar'] {
  flex-wrap: wrap;
}
[data-part='settings-workspace__preview-hint'] {
  font: var(--td-font-body-medium);
}
[data-preview-layout='cards']
  [data-part='settings-workspace__preview-actions']
  :deep(.t-select__wrap) {
  inline-size: auto;
  max-inline-size: 100%;
}
[data-preview-layout='cards'] [data-component='settings-workspace__canvas'] {
  border-top: 1px solid var(--color-edge);
  background-color: var(--color-preview-canvas);
  background-image: radial-gradient(var(--color-grid) 1px, transparent 1px);
  background-size: calc(var(--spacing) * 4) calc(var(--spacing) * 4);
}
[data-preview-layout='cards'] [data-fit='true'] {
  display: grid;
  place-items: center;
  overflow: clip;
}
[data-preview-layout='cards'] [data-highlight='table'] :deep(table) {
  outline: 2px solid var(--color-accent-solid);
  outline-offset: -2px;
}
[data-preview-layout='cards']
  [data-highlight='header']
  :deep([data-settings-row='header'] > *),
[data-preview-layout='cards']
  [data-highlight='body']
  :deep([data-settings-row='body'] > *),
[data-preview-layout='cards']
  [data-highlight='summary']
  :deep([data-settings-row='summary'] > *),
[data-preview-layout='cards']
  [data-highlight='empty']
  :deep([data-settings-empty='true']) {
  box-shadow: inset 0 0 0 2px var(--color-accent-solid);
}
[data-preview-mode='wireframe'] :deep(table),
[data-preview-mode='wireframe'] :deep(:is(td, th)) {
  background: var(--color-panel) !important;
  color: var(--color-ink) !important;
}
[data-preview-mode='wireframe'] :deep(:is(td, th)) {
  border: 1px dashed var(--color-edge-2) !important;
}
[data-preview-mode='wireframe'] :deep([data-settings-row='header'] > *),
[data-preview-mode='wireframe'] :deep([data-settings-row='summary'] > *) {
  background: var(--color-panel-2) !important;
}
</style>
