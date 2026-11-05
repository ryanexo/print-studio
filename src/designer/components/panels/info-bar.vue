<script setup lang="ts">
import { computed } from 'vue'

import { isPointNode, pointsSpanLength } from '@/core/geometry'
import { clamp } from '@/core/units'
import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

defineEmits<{
  fit: []
}>()

const store = useEditorContext().store()
const { commands } = useEditorContext()
const pageLayoutMode = computed({
  get: function () {
    return store.view.settings.pageLayoutMode
  },
  set: function (value) {
    void commands.execute(`view.pageLayout.${value}`)
  },
})

const activePageIndex = computed(function () {
  return store.page.activeIndex
})

const cursorPage = computed<{ x: null | number; y: null | number }>(
  function () {
    const cursor = store.view.cursorContent
    const layout = store.view.getLayout(store.page.activeId)
    if (!cursor || !layout) {
      return { x: null, y: null }
    }
    return { x: cursor.x - layout.x, y: cursor.y - layout.y }
  },
)

const selectionSummary = computed(function () {
  const bounds = store.selection.bounds
  if (!bounds || store.selection.nodes.length === 0) {
    return { key: 'designer.infoBar.unavailableValue', parameters: {} }
  }
  if (store.selection.nodes.length === 1) {
    const node = store.selection.nodes[0]
    // 点驱动元素（线）：显示线长而非宽×高
    if (isPointNode(node) && node.points && node.points.length >= 2) {
      return {
        key: 'designer.infoBar.lineLength',
        parameters: { length: pointsSpanLength(node.points).toFixed(1) },
      }
    }
    return {
      key: 'designer.infoBar.dimensions',
      parameters: {
        height: node.height.toFixed(1),
        width: node.width.toFixed(1),
      },
    }
  }
  return {
    key: 'designer.infoBar.selectionDimensions',
    parameters: {
      count: store.selection.nodes.length,
      height: bounds.height.toFixed(0),
      width: bounds.width.toFixed(0),
    },
  }
})

function zoomIn(): void {
  store.view.setZoom(clamp(store.view.zoom * 1.25, 0.05, 8))
}

function zoomOut(): void {
  store.view.setZoom(clamp(store.view.zoom / 1.25, 0.05, 8))
}
</script>

<template>
  <!-- 状态栏：左侧读数区宽度不足时裁剪（clip），右侧缩放控件始终可见 -->
  <footer
    class="flex h-7 shrink-0 flex-nowrap items-center border-t border-edge bg-panel pl-3 pr-2 text-[11px] text-ink-dim"
  >
    <div
      class="flex min-w-0 flex-1 flex-nowrap items-center gap-4 overflow-hidden whitespace-nowrap"
    >
      <!-- 光标位置（相对当前页面，mm） -->
      <div class="flex shrink-0 items-center gap-2">
        <span class="text-ink-dim/70">
          {{ trans('designer.infoBar.xLabel') }}
        </span>
        <span class="w-14 tabular-nums">
          {{
            cursorPage.x === null
              ? trans('designer.infoBar.unavailableValue')
              : cursorPage.x.toFixed(1)
          }}
        </span>
        <span class="text-ink-dim/70">
          {{ trans('designer.infoBar.yLabel') }}
        </span>
        <span class="w-14 tabular-nums">
          {{
            cursorPage.y === null
              ? trans('designer.infoBar.unavailableValue')
              : cursorPage.y.toFixed(1)
          }}
        </span>
        <span class="text-ink-dim/60">
          {{ trans('designer.infoBar.distanceUnit') }}
        </span>
      </div>

      <div class="h-3.5 w-px shrink-0 bg-edge"></div>

      <!-- 选区尺寸 -->
      <div
        class="flex shrink-0 items-center gap-2"
        :title="trans('designer.infoBar.selectionDimensionsTitle')"
      >
        <span class="w-16 tabular-nums">
          {{ trans(selectionSummary.key, selectionSummary.parameters) }}
        </span>
      </div>

      <div class="h-3.5 w-px shrink-0 bg-edge"></div>

      <!-- 页面序号 -->
      <div class="flex shrink-0 items-center gap-1">
        <span>
          {{
            trans('designer.infoBar.pageProgress', {
              pageNumber: activePageIndex + 1,
              pageCount: store.document.data.pages.length,
            })
          }}
        </span>
      </div>
    </div>

    <!-- 页面排列方式 -->
    <label
      class="ml-2 flex shrink-0 items-center gap-1.5"
      :title="trans('designer.infoBar.pageLayoutTitle')"
    >
      <span class="text-ink-dim/70">
        {{ trans('designer.infoBar.pageLayoutLabel') }}
      </span>
      <select v-model="pageLayoutMode" class="layout-select">
        <option value="vertical">
          {{ trans('designer.infoBar.verticalLayoutOption') }}
        </option>
        <option value="horizontal">
          {{ trans('designer.infoBar.horizontalLayoutOption') }}
        </option>
        <option value="grid">
          {{ trans('designer.infoBar.gridLayoutOption') }}
        </option>
      </select>
    </label>

    <div class="mx-2 h-3.5 w-px shrink-0 bg-edge"></div>

    <!-- 缩放控制 -->
    <div class="flex shrink-0 items-center gap-1">
      <button
        class="zoom-btn"
        :title="trans('designer.infoBar.zoomOutTitle')"
        @click="zoomOut"
      >
        {{ trans('designer.infoBar.zoomOutSymbol') }}
      </button>
      <button
        class="w-14 tabular-nums text-center hover:text-ink"
        :title="trans('designer.infoBar.resetZoomTitle')"
        @click="store.view.setZoom(1)"
      >
        {{
          trans('designer.infoBar.zoomPercentage', {
            percent: Math.round(store.view.zoom * 100),
          })
        }}
      </button>
      <button
        class="zoom-btn"
        :title="trans('designer.infoBar.zoomInTitle')"
        @click="zoomIn"
      >
        {{ trans('designer.infoBar.zoomInSymbol') }}
      </button>
      <button
        class="zoom-btn px-1.5"
        :title="trans('designer.infoBar.fitToWindowTitle')"
        @click="$emit('fit')"
      >
        {{ trans('designer.infoBar.fitToWindowButton') }}
      </button>
      <button
        class="zoom-btn px-1.5"
        :title="trans('designer.infoBar.actualSizeTitle')"
        @click="store.view.setZoom(1)"
      >
        {{ trans('designer.infoBar.actualSizeButton') }}
      </button>
    </div>
  </footer>
</template>

<style scoped>
.layout-select {
  height: 20px;
  border-radius: 3px;
  border: 1px solid var(--color-edge);
  background: var(--color-panel-3);
  padding: 0 2px;
  color: var(--color-ink);
  outline: none;
}

.layout-select:focus {
  border-color: var(--color-accent);
}

.zoom-btn {
  display: flex;
  height: 20px;
  min-width: 20px;
  align-items: center;
  justify-content: center;
  border-radius: 3px;
  border: 1px solid var(--color-edge);
  background: var(--color-panel-3);
  padding: 0 4px;
}

.zoom-btn:hover {
  border-color: var(--color-accent);
  color: var(--color-ink);
}
</style>
