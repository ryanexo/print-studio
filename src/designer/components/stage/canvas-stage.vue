<script setup lang="ts">
import { onClickOutside, useElementSize } from '@vueuse/core'
import { computed, ref } from 'vue'

import type { Point } from '@/core/geometry'
import type { PageNode } from '@/core/types'
import type { ContextMenuItem } from '@/designer/commands/menu-types'

import { useKeyboardShortcuts } from '@/composables/use-keyboard-shortcuts'
import { commandMenuItems } from '@/designer/commands/menu-adapter'
import { divider } from '@/designer/commands/menu-types'
import { pasteMenuEntries } from '@/designer/commands/paste-commands'
import { CANVAS_BACKGROUND_PRESETS } from '@/designer/config/canvas-background'
import { useEditorContext } from '@/designer/context/editor-context'
import { beginMarqueeDrag } from '@/designer/interactions/marquee'
import { getStageService } from '@/designer/services/stage-service'
import { trans } from '@/locales/runtime'

import Icon from '../ui/icon.vue'
import GuidesDragLayer from './guides-drag-layer.vue'
import PageView from './page-view.vue'
import Ruler from './ruler.vue'
import TemplateEditingBanner from './template-editing-banner.vue'
import { useStagePan } from './use-stage-pan'
import { useStageViewport } from './use-stage-viewport'

const store = useEditorContext().store()
const { commands } = useEditorContext()
const scrollEl = ref<HTMLElement | null>(null)
const contentEl = ref<HTMLElement | null>(null)
const locateGroupRef = ref<HTMLElement | null>(null)
const pageMenuOpen = ref(false)
const bannerRef = ref<HTMLElement | null>(null)
const { height: bannerHeight } = useElementSize(bannerRef)
useKeyboardShortcuts([{ run: closePageMenu, shortcut: 'Escape' }], {
  enabled: () => pageMenuOpen.value,
  target: () => document,
})

const contentStyle = computed(() => {
  return {
    height: `${store.view.contentSizeMm.height * store.view.pxPerMm}px`,
    width: `${store.view.contentSizeMm.width * store.view.pxPerMm}px`,
  }
})

const isTemplateEditing = computed(() => {
  return store.template.editingTemplate !== undefined
})
const { onStagePointerDown, panningClass } = useStagePan(store.view, scrollEl)
const { onScroll, onStagePointerLeave, onStagePointerMove, onWheel } =
  useStageViewport({
    bannerHeight,
    contentEl,
    isTemplateEditing,
    scrollEl,
    store,
  })

const rulerPaddingClass = computed(() => {
  return store.view.settings.showRulers ? 'pt-5 pl-5' : ''
})

onClickOutside(locateGroupRef, closePageMenu)

/** 统一经命令注册表分发（与视图菜单同一条路径） */
function execute(id: string, ...args: unknown[]): void {
  void commands.dispatch(id, ...args)
}

/** 下拉选择定位页面 */
function locateToPage(page: PageNode): void {
  setPageMenuOpen(false)
  execute('view.centerPages', page.id)
}

function setPageMenuOpen(visible: boolean): void {
  pageMenuOpen.value = visible
}

function closePageMenu(): void {
  setPageMenuOpen(false)
}

function onCanvasPointerDown(event: PointerEvent): void {
  if (
    event.button === 0 &&
    !store.view.spacePanning &&
    store.view.activeTool !== 'hand' &&
    (!(event.target instanceof Element) ||
      !event.target.closest('.page-surface'))
  ) {
    if (store.view.activeTool === 'select') {
      store.ui.closeContextMenu()
      beginMarqueeDrag(store, event)
    } else {
      store.selection.clear()
    }
  }

  onStagePointerDown(event)
}

/* ---------------- 画布右键菜单（页面外虚无区域；条目引用命令注册表，扩展可整体替换命令行为） ---------------- */

function onStageContextMenu(event: MouseEvent): void {
  // 页面表面（含其内部参考线/元素）自带右键菜单（只 prevent 不 stop，事件会冒泡至此），虚无区域才归画布菜单
  if (
    event.target instanceof Element &&
    event.target.closest('.page-surface')
  ) {
    return
  }
  event.preventDefault()
  const cursor = getStageService(store).contentMmFromClient(
    event.clientX,
    event.clientY,
    store.view.zoom,
  )
  store.ui.openContextMenu(
    event.clientX,
    event.clientY,
    canvasMenuItems(cursor),
  )
}

function canvasMenuItems(cursor: Point): ContextMenuItem[] {
  return [
    ...commandMenuItems(commands, pasteMenuEntries(cursor), execute),
    divider(),
    ...commandMenuItems(
      commands,
      CANVAS_BACKGROUND_PRESETS.map((preset) => {
        return `canvas.background.${preset.id}`
      }),
      execute,
    ),
    divider(),
    ...commandMenuItems(commands, ['canvas.background.custom'], execute),
  ]
}
</script>

<template>
  <div
    class="relative flex-1 overflow-hidden"
    :style="{ background: store.view.canvasBackground }"
  >
    <ruler
      v-if="store.view.settings.showRulers"
      orientation="horizontal"
      class="absolute inset-x-0 top-0 z-canvas-tools"
    />
    <ruler
      v-if="store.view.settings.showRulers"
      orientation="vertical"
      class="absolute inset-y-0 left-0 z-canvas-tools"
    />

    <!-- 模板编辑横幅：命名 / 背景即时生效 + 退出编辑 -->
    <div
      v-if="isTemplateEditing"
      ref="bannerRef"
      class="absolute left-8 top-7 z-canvas-tools flex w-120 max-w-[calc(100%-44px)] flex-wrap items-center gap-x-3 gap-y-2 rounded border border-edge bg-panel-2 px-3 py-2 shadow-[0_6px_20px_rgba(0,0,0,0.45)]"
    >
      <template-editing-banner />
    </div>

    <!-- 定位画布 split button：主按钮回到当前页，右侧箭头选择定位页面（同视图菜单「定位画布」）；模板编辑态隐藏 -->
    <div
      v-if="!isTemplateEditing"
      ref="locateGroupRef"
      class="canvas-locator absolute bottom-3 right-3 z-canvas-tools"
    >
      <button
        type="button"
        class="canvas-locator__button"
        :title="trans('designer.canvasStage.locateCurrentPageTitle')"
        @click="execute('view.centerPages')"
      >
        <icon name="locate" class="h-4 w-4" />
      </button>
      <div class="canvas-locator__divider w-px"></div>
      <button
        type="button"
        class="canvas-locator__button"
        :title="trans('designer.canvasStage.selectPageTitle')"
        @click="setPageMenuOpen(!pageMenuOpen)"
      >
        <icon name="chevron-down" class="h-3.5 w-3.5" />
      </button>

      <!-- 页面选择下拉：点击定位到指定页面 -->
      <div
        v-if="pageMenuOpen"
        class="canvas-locator__menu absolute right-0 min-w-52.5 max-h-60 overflow-y-auto border border-edge bg-panel-2"
      >
        <button
          v-for="(layout, index) in store.view.pageLayouts"
          :key="layout.page.id"
          type="button"
          class="canvas-locator__item"
          @click="locateToPage(layout.page)"
        >
          <icon name="locate" class="h-3.5 w-3.5 shrink-0" />
          <span class="flex-1 truncate text-left">
            {{
              trans('designer.canvasStage.pageSummary', {
                pageName:
                  layout.page.name ||
                  trans('designer.canvasStage.numberedPageName', {
                    pageNumber: index + 1,
                  }),
                width: layout.page.width,
                height: layout.page.height,
              })
            }}
          </span>
          <span
            v-if="layout.page.id === store.page.activeId"
            class="text-caption text-accent"
          >
            {{ trans('designer.canvasStage.currentPageIndicator') }}
          </span>
        </button>
      </div>
    </div>

    <div
      ref="scrollEl"
      data-tutorial-control="canvas-background"
      class="absolute inset-0 overflow-auto"
      :class="[panningClass, rulerPaddingClass]"
      @scroll="onScroll"
      @wheel="onWheel"
      @pointerdown="onCanvasPointerDown"
      @pointermove="onStagePointerMove"
      @pointerleave="onStagePointerLeave"
      @contextmenu="onStageContextMenu"
    >
      <div ref="contentEl" class="relative" :style="contentStyle">
        <page-view
          v-for="layout in store.view.pageLayouts"
          :key="layout.page.id"
          :page="layout.page"
          :offset-x="layout.x"
          :offset-y="layout.y"
          :px-per-mm="store.view.pxPerMm"
        />
        <!-- 拖拽中的参考线横跨整个画布（同 PS），不随单个页面裁剪 -->
        <guides-drag-layer />
      </div>
    </div>
  </div>
</template>

<style scoped>
/* 定位 split button：主按钮（定位）+ 箭头（选择页面），一体外框 */
.canvas-locator {
  display: flex;
  align-items: stretch;
  border-radius: 3px;
  border: 1px solid var(--color-edge);
  background: color-mix(in oklab, var(--color-panel-2) 92%, transparent);
  backdrop-filter: blur(2px);
}

.canvas-locator__button {
  display: flex;
  height: 28px;
  width: 28px;
  align-items: center;
  justify-content: center;
  color: var(--color-ink-dim);
}

.canvas-locator__button:hover {
  background: var(--color-panel-3);
  color: var(--color-ink);
}

.canvas-locator__divider {
  margin: 5px 0;
  background: var(--color-edge);
}

/* 页面选择下拉：贴按钮上方右对齐 */
.canvas-locator__menu {
  bottom: calc(100% + 6px);
  padding: 4px 0;
  border-radius: 3px;
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.45);
}

.canvas-locator__item {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  font-size: 12px;
  text-align: left;
  color: var(--color-ink);
  white-space: nowrap;
}

.canvas-locator__item:hover {
  background: var(--color-accent);
  color: #fff;
}

.canvas-locator__item:hover .text-accent {
  color: #fff;
}
</style>
