<script setup lang="ts">
import { computed, h } from 'vue'

import type { ActionProps } from '@/components/button-group'

import { ButtonGroup } from '@/components/button-group'
import { usePopupLayer } from '@/components/popup-layer/use-popup-layer'
import { isPointNode, pointsSpanLength } from '@/core/geometry'
import { clamp } from '@/core/units'
import Icon from '@/designer/components/ui/icon.vue'
import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

const emit = defineEmits<{
  fit: []
}>()

const { onVisibleChange, popupProps } = usePopupLayer({}, 'popup')
const store = useEditorContext().store()
const { commands } = useEditorContext()
const pageLayoutMode = computed({
  get: function () {
    return store.view.settings.pageLayoutMode
  },
  set: function (value) {
    void commands.dispatch(`view.pageLayout.${value}`)
  },
})

const activePageIndex = computed(() => {
  return store.page.activeIndex
})

const cursorPage = computed<{ x: null | number; y: null | number }>(() => {
  const cursor = store.view.cursorContent
  const layout = store.view.getLayout(store.page.activeId)
  if (!cursor || !layout) {
    return { x: null, y: null }
  }
  return { x: cursor.x - layout.x, y: cursor.y - layout.y }
})

const selectionSummary = computed(() => {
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

const layoutOptions = computed(() => {
  return [
    {
      label: trans('designer.infoBar.verticalLayoutOption'),
      value: 'vertical',
    },
    {
      label: trans('designer.infoBar.horizontalLayoutOption'),
      value: 'horizontal',
    },
    { label: trans('designer.infoBar.gridLayoutOption'), value: 'grid' },
  ]
})

const zoomActions = computed<ActionProps[]>(() => {
  return [
    {
      id: 'zoom-out',
      onClick: zoomOut,
      shape: 'square',
      slots: { icon: () => [h(Icon, { class: 'h-3.5 w-3.5', name: 'minus' })] },
      title: trans('designer.infoBar.zoomOutTitle'),
      variant: 'outline',
    },
    {
      class: 'min-w-20 tabular-nums text-center hover:text-ink',
      id: 'zoom-reset',
      onClick: resetZoom,
      slots: { icon: () => [h(Icon, { class: 'h-3.5 w-3.5', name: 'zoom' })] },
      text: trans('designer.infoBar.zoomPercentage', {
        percent: Math.round(store.view.zoom * 100),
      }),
      title: trans('designer.infoBar.resetZoomTitle'),
      variant: 'outline',
    },
    {
      id: 'zoom-in',
      onClick: zoomIn,
      shape: 'square',
      slots: { icon: () => [h(Icon, { class: 'h-3.5 w-3.5', name: 'plus' })] },
      title: trans('designer.infoBar.zoomInTitle'),
      variant: 'outline',
    },
    {
      id: 'zoom-fit',
      onClick: function () {
        emit('fit')
      },
      slots: { icon: () => [h(Icon, { class: 'h-3.5 w-3.5', name: 'fit' })] },
      text: trans('designer.infoBar.fitToWindowButton'),
      title: trans('designer.infoBar.fitToWindowTitle'),
      variant: 'outline',
    },
    {
      id: 'zoom-actual',
      onClick: resetZoom,
      slots: { icon: () => [h(Icon, { class: 'h-3.5 w-3.5', name: 'zoom' })] },
      text: trans('designer.infoBar.actualSizeButton'),
      title: trans('designer.infoBar.actualSizeTitle'),
      variant: 'outline',
    },
  ]
})

function zoomIn(): void {
  store.view.setZoom(clamp(store.view.zoom * 1.25, 0.05, 8))
}

function zoomOut(): void {
  store.view.setZoom(clamp(store.view.zoom / 1.25, 0.05, 8))
}

function resetZoom(): void {
  store.view.setZoom(1)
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

      <!-- 页面序号 / 模板编辑态标识 -->
      <div class="flex shrink-0 items-center gap-1">
        <template v-if="store.template.editingTemplate">
          <icon name="template" class="h-3.5 w-3.5 text-accent" />
          <span class="text-accent">
            {{
              trans('designer.infoBar.templateEditing', {
                templateName: store.template.editingTemplate.name,
              })
            }}
          </span>
        </template>
        <span v-else>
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
      <t-select
        v-model="pageLayoutMode"
        :popup-props="popupProps"
        class="!w-20"
        :options="layoutOptions"
        @popup-visible-change="onVisibleChange"
      />
    </label>

    <div class="mx-2 h-3.5 w-px shrink-0 bg-edge"></div>

    <!-- 缩放控制 -->
    <button-group
      class="shrink-0"
      :actions="zoomActions"
      :gap="1"
      :wrap="false"
      size="small"
    />
  </footer>
</template>
