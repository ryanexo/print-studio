<script setup lang="ts">
import type { Guide, PageNode } from '@/core/types'

import { commandMenuItems } from '@/designer/commands/menu-adapter'
import { useEditorContext } from '@/designer/context/editor-context'
import { beginGuideDrag } from '@/designer/interactions/guides'
import { trans } from '@/locales/runtime'

const props = defineProps<{
  page: PageNode
  pxPerMm: number
}>()

const store = useEditorContext().store()
const { commands } = useEditorContext()

function guideClasses(guide: Guide): Record<string, boolean> {
  const dragging = store.view.draggingGuide
  const isLocked = store.view.settings.guidesLocked

  return {
    'cursor-default': isLocked,
    'cursor-ew-resize': !isLocked && guide.orientation === 'vertical',
    'cursor-ns-resize': !isLocked && guide.orientation === 'horizontal',
    // 保留指针捕获节点，只隐藏由画布级图层接管的参考线。
    invisible:
      dragging?.pageId === props.page.id && dragging.guideId === guide.id,
  }
}

/** 抓手工具下参考线不拦截按下事件，让事件冒泡到舞台执行平移；锁定时不允许拖动 */
function onGuidePointerDown(event: PointerEvent, guide: Guide): void {
  if (store.view.activeTool === 'hand' || store.view.settings.guidesLocked) {
    return
  }
  if (event.button !== 0) {
    return
  }
  event.preventDefault()
  event.stopPropagation()
  store.scope.activate(props.page.id)
  // 先选中（与元素选择互斥）再进入拖拽：点击不拖 = 仅选中，Delete 即可删除（同 PS）
  store.selection.selectGuide(guide.id)
  beginGuideDrag(store, event, props.page, guide)
}

/** 双击参考线 → 打开精确位置对话框（同 PS 双击精确移动） */
function onGuideDblClick(guide: Guide): void {
  execute('guide.edit', props.page.id, guide.id)
}

/** 右键参考线 → 单条操作菜单；锁定时不拦截，冒泡到页面级右键菜单 */
function onGuideContextMenu(event: MouseEvent, guide: Guide): void {
  if (store.view.settings.guidesLocked) {
    return
  }
  event.preventDefault()
  event.stopPropagation()
  store.scope.activate(props.page.id)
  store.selection.selectGuide(guide.id)
  store.ui.openContextMenu(
    event.clientX,
    event.clientY,
    commandMenuItems(
      commands,
      [
        { args: [props.page.id, guide.id], id: 'guide.edit' },
        { args: [props.page.id, guide.id], id: 'guide.delete' },
      ],
      execute,
    ),
  )
}

function execute(id: string, ...args: unknown[]): void {
  void commands.dispatch(id, ...args)
}

function guideStyle(guide: Guide): Record<string, string> {
  if (guide.orientation === 'horizontal') {
    return {
      height: '7px',
      left: '0',
      right: '0',
      top: `${guide.position * props.pxPerMm - 3}px`,
    }
  }
  return {
    bottom: '0',
    left: `${guide.position * props.pxPerMm - 3}px`,
    top: '0',
    width: '7px',
  }
}

function lineStyle(guide: Guide): Record<string, string> {
  if (guide.orientation === 'horizontal') {
    return {
      height: '1px',
      left: '0',
      right: '0',
      top: '3px',
    }
  }
  return {
    bottom: '0',
    left: '3px',
    top: '0',
    width: '1px',
  }
}
</script>

<template>
  <div
    v-if="store.view.settings.showGuides"
    class="pointer-events-none absolute inset-0 z-canvas-guide overflow-hidden"
  >
    <div
      v-for="guide in page.guides"
      :key="guide.id"
      :data-guide-id="guide.id"
      class="pointer-events-auto absolute"
      :class="guideClasses(guide)"
      :style="guideStyle(guide)"
      :title="
        store.view.settings.guidesLocked
          ? trans('designer.guidesLayer.lockedHint')
          : trans('designer.guidesLayer.interactionHint')
      "
      @pointerdown="onGuidePointerDown($event, guide)"
      @dblclick="onGuideDblClick(guide)"
      @contextmenu="onGuideContextMenu($event, guide)"
    >
      <div
        class="absolute"
        :class="
          store.selection.selectedGuideId === guide.id
            ? 'bg-accent'
            : 'bg-cyan-400/80'
        "
        :style="lineStyle(guide)"
      ></div>
    </div>
  </div>
</template>
