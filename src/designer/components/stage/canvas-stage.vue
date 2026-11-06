<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import type { PageNode } from '@/core/types'
import type { ContextMenuItem } from '@/designer/ui/menu-types'

import { useKeyboardShortcuts } from '@/composables/use-keyboard-shortcuts'
import { startPointerDrag } from '@/core/pointer-drag'
import { clamp, PX_PER_MM } from '@/core/units'
import { commandMenuItems } from '@/designer/commands/menu-adapter'
import { useEditorContext } from '@/designer/context/editor-context'
import {
  contentMmFromClient,
  registerStageController,
  registerStageElements,
} from '@/designer/services/stage-service'
import { STAGE_MARGIN_MM, STAGE_PADDING_MM } from '@/designer/stores/types'
import { CANVAS_BACKGROUND_PRESETS } from '@/designer/ui/canvas-background'
import { divider } from '@/designer/ui/menu-types'
import { trans } from '@/locales/runtime'

import Icon from '../../ui/icon.vue'
import PageView from './page-view.vue'
import Ruler from './ruler.vue'

const RULER_THICKNESS = 20

const store = useEditorContext().store()
const { commands } = useEditorContext()
const scrollEl = ref<HTMLElement | null>(null)
const contentEl = ref<HTMLElement | null>(null)
const panning = ref(false)
const locateGroupRef = ref<HTMLElement | null>(null)
const pageMenuOpen = ref(false)
let stopPanning: (() => void) | undefined
useKeyboardShortcuts([{ run: closePageMenu, shortcut: 'Escape' }], {
  enabled: () => pageMenuOpen.value,
  target: () => document,
})

const contentStyle = computed(function () {
  return {
    height: `${store.view.contentSizeMm.height * store.view.pxPerMm}px`,
    width: `${store.view.contentSizeMm.width * store.view.pxPerMm}px`,
  }
})

/* ---------------- 模板编辑模式：画布切换为单个模板画布 + 顶部横幅 ---------------- */

// 布局唯一来源在 view-store（画布交互按同一布局换算毫米坐标）
const editingLayout = computed(function () {
  return store.view.templateEditingLayout
})

/** 编辑态画布尺寸按模板画布计算，常规态沿用页面布局尺寸 */
const activeContentStyle = computed(function () {
  const layout = editingLayout.value
  if (!layout) {
    return contentStyle.value
  }
  return {
    height: `${(layout.y + layout.page.height + STAGE_MARGIN_MM) * store.view.pxPerMm}px`,
    width: `${(layout.x + layout.page.width + STAGE_MARGIN_MM) * store.view.pxPerMm}px`,
  }
})

/** 编辑态以模板画布为适应范围，常规态为页面并集 */
function activeBounds(): null | {
  height: number
  width: number
  x: number
  y: number
} {
  const layout = editingLayout.value
  if (layout) {
    return {
      height: layout.page.height,
      width: layout.page.width,
      x: layout.x,
      y: layout.y,
    }
  }
  return store.view.pagesBoundsMm
}

const bannerName = ref('')

watch(
  function () {
    return store.template.editingTemplate?.name ?? ''
  },
  function (name) {
    bannerName.value = name
  },
  { immediate: true },
)

/** 横幅背景色回显：模板指定背景优先，未指定时显示容器画布底色 */
const bannerBackground = computed(function () {
  return (
    store.template.editingTemplate?.background ??
    store.template.editingPage?.background ??
    '#ffffff'
  )
})

function commitBannerRename(): void {
  const id = store.template.editingId
  if (id && bannerName.value.trim()) {
    store.template.rename(id, bannerName.value)
  }
}

function onBannerBackgroundInput(event: Event): void {
  const id = store.template.editingId
  if (id) {
    store.template.update(id, {
      background: (event.target as HTMLInputElement).value,
    })
  }
}

function exitTemplateEdit(): void {
  store.template.exitEdit()
}

const rulerPaddingClass = computed(function () {
  return store.view.settings.showRulers ? 'pt-[20px] pl-[20px]' : ''
})

const panningClass = computed(function () {
  if (panning.value) {
    return 'cursor-grabbing select-none'
  }
  if (store.view.spacePanning || store.view.activeTool === 'hand') {
    return 'cursor-grab'
  }
  return ''
})

/** 统一经命令注册表分发（与视图菜单同一条路径） */
function execute(id: string, ...args: unknown[]): void {
  void commands.execute(id, ...args)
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

function onScroll(): void {
  const el = scrollEl.value
  if (!el) {
    return
  }
  store.view.setScrollPos({ left: el.scrollLeft, top: el.scrollTop })
}

function onWheel(event: WheelEvent): void {
  if (!(event.ctrlKey || event.metaKey)) {
    return
  }
  event.preventDefault()
  const el = scrollEl.value
  if (!el) {
    return
  }
  const rect = el.getBoundingClientRect()
  const viewportX = event.clientX - rect.left
  const viewportY = event.clientY - rect.top
  // 光标锚定缩放：先算出光标下的内容点，缩放后把同一点滚回光标处
  const contentX = (el.scrollLeft + viewportX) / (PX_PER_MM * store.view.zoom)
  const contentY = (el.scrollTop + viewportY) / (PX_PER_MM * store.view.zoom)
  const factor = Math.exp(-event.deltaY * 0.0018)
  const newZoom = clamp(store.view.zoom * factor, 0.05, 8)
  store.view.setZoom(newZoom)
  void nextTick(function () {
    el.scrollLeft = contentX * PX_PER_MM * newZoom - viewportX
    el.scrollTop = contentY * PX_PER_MM * newZoom - viewportY
  })
}

/** 空格 / 抓手工具 / 中键拖拽平移（capture 语义：优先于元素交互） */
function onStagePointerDown(event: PointerEvent): void {
  const isPanGesture =
    store.view.spacePanning ||
    store.view.activeTool === 'hand' ||
    event.button === 1
  if (!isPanGesture) {
    return
  }
  event.preventDefault()
  event.stopPropagation()
  const el = scrollEl.value
  if (!el) {
    return
  }
  stopPanning?.()
  panning.value = true
  const startClientX = event.clientX
  const startClientY = event.clientY
  const startLeft = el.scrollLeft
  const startTop = el.scrollTop

  stopPanning = startPointerDrag({
    onEnd() {
      panning.value = false
      stopPanning = undefined
    },
    onMove(session) {
      el.scrollLeft = startLeft - (session.event.clientX - startClientX)
      el.scrollTop = startTop - (session.event.clientY - startClientY)
    },
    pointerId: event.pointerId,
    startPoint: { x: startClientX, y: startClientY },
    tag: 'pan',
    target: el,
  })
}

function onStagePointerMove(event: PointerEvent): void {
  store.view.setCursorContent(
    contentMmFromClient(event.clientX, event.clientY, store.view.zoom),
  )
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
  store.ui.openContextMenu(event.clientX, event.clientY, canvasMenuItems())
}

/** 预设条目 + 自定义颜色入口（PS pasteboard 同款） */
function canvasMenuItems(): ContextMenuItem[] {
  return [
    ...commandMenuItems(
      commands,
      CANVAS_BACKGROUND_PRESETS.map(function (preset) {
        return `canvas.background.${preset.id}`
      }),
      execute,
    ),
    divider(),
    ...commandMenuItems(commands, ['canvas.background.custom'], execute),
  ]
}

function fitToViewport(): void {
  const el = scrollEl.value
  if (!el) {
    return
  }
  const bounds = activeBounds()
  if (!bounds) {
    return
  }
  // 以“页面并集 + 四周 FIT 边距”为准（画布留白巨大，不能按整个画布适应）
  const fitWidth = (bounds.width + STAGE_PADDING_MM * 2) * PX_PER_MM
  const fitHeight = (bounds.height + STAGE_PADDING_MM * 2) * PX_PER_MM
  const viewportWidth =
    el.clientWidth - (store.view.settings.showRulers ? RULER_THICKNESS : 0)
  const viewportHeight =
    el.clientHeight - (store.view.settings.showRulers ? RULER_THICKNESS : 0)
  const scale = Math.min(viewportWidth / fitWidth, viewportHeight / fitHeight)
  store.view.setZoom(clamp(scale, 0.05, 4))
  // 缩放生效后把页面中心滚动到视口中心
  void nextTick(function () {
    const pad = store.view.settings.showRulers ? RULER_THICKNESS : 0
    const px = store.view.pxPerMm
    el.scrollLeft =
      (bounds.x + bounds.width / 2) * px + pad - el.clientWidth / 2
    el.scrollTop =
      (bounds.y + bounds.height / 2) * px + pad - el.clientHeight / 2
  })
}

function zoomReset(): void {
  store.view.setZoom(1)
}

/** 主视角：缩放不变，把指定页面（缺省为页面并集）中心滚到视口中心 */
function centerPages(page?: PageNode): void {
  const el = scrollEl.value
  if (!el) {
    return
  }
  const layout = page ? store.view.getLayout(page.id) : null
  const bounds = store.view.pagesBoundsMm
  let centerX: number
  let centerY: number
  if (layout) {
    centerX = layout.x + layout.page.width / 2
    centerY = layout.y + layout.page.height / 2
  } else if (bounds) {
    centerX = bounds.x + bounds.width / 2
    centerY = bounds.y + bounds.height / 2
  } else {
    return
  }
  const px = store.view.pxPerMm
  const pad = store.view.settings.showRulers ? RULER_THICKNESS : 0
  el.scrollTo({
    behavior: 'smooth',
    left: centerX * px + pad - el.clientWidth / 2,
    top: centerY * px + pad - el.clientHeight / 2,
  })
}

/** 点击下拉外部时关闭页面菜单（同 menu-bar 的全局点击语义） */
function onGlobalClick(event: MouseEvent): void {
  const root = locateGroupRef.value
  if (root && event.target instanceof Node && root.contains(event.target)) {
    return
  }
  setPageMenuOpen(false)
}

/** 舞台能力经 stage-service 控制器插槽暴露给命令层 / 扩展（见 stage-service.ts） */
function scrollToPage(page: PageNode): void {
  const layout = store.view.getLayout(page.id)
  const el = scrollEl.value
  if (!layout || !el) {
    return
  }
  el.scrollTo({
    behavior: 'smooth',
    left: (layout.x - 10) * store.view.pxPerMm,
    top: (layout.y - 10) * store.view.pxPerMm,
  })
}

onMounted(function () {
  registerStageElements(scrollEl.value, contentEl.value)
  registerStageController({
    centerPages,
    fitToViewport,
    scrollToPage,
    zoomReset,
  })
  const el = scrollEl.value
  if (el) {
    store.view.setViewportSize({
      height: el.clientHeight,
      width: el.clientWidth,
    })
  }
  window.addEventListener('click', onGlobalClick)
})

onBeforeUnmount(function () {
  stopPanning?.()
  registerStageElements(null, null)
  registerStageController(null)
  window.removeEventListener('click', onGlobalClick)
})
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
      v-if="editingLayout"
      class="absolute left-1/2 top-3 z-canvas-tools flex -translate-x-1/2 items-center gap-2 rounded border border-edge bg-panel-2 px-2.5 py-1 shadow-[0_6px_20px_rgba(0,0,0,0.45)]"
    >
      <icon name="template" class="h-4 w-4 text-accent" />
      <span class="text-[11px] text-ink-dim">
        {{ trans('designer.templateBanner.editingLabel') }}
      </span>
      <t-input
        v-model="bannerName"
        size="small"
        class="w-36"
        :aria-label="trans('designer.templateBanner.nameLabel')"
        @blur="commitBannerRename"
        @enter="commitBannerRename"
      />
      <label
        class="flex items-center gap-1 text-[11px] text-ink-dim"
        :title="trans('designer.templateBanner.backgroundHint')"
      >
        {{ trans('designer.templateBanner.backgroundLabel') }}
        <input
          type="color"
          class="h-5 w-7 cursor-pointer border border-edge bg-transparent p-0"
          :value="bannerBackground"
          :aria-label="trans('designer.templateBanner.backgroundLabel')"
          @input="onBannerBackgroundInput"
        />
      </label>
      <t-button
        size="small"
        theme="primary"
        variant="base"
        @click="exitTemplateEdit"
      >
        {{ trans('designer.templateBanner.doneButton') }}
      </t-button>
    </div>

    <!-- 定位画布 split button：主按钮回到当前页，右侧箭头选择定位页面（同视图菜单「定位画布」）；模板编辑态隐藏 -->
    <div
      v-if="!editingLayout"
      ref="locateGroupRef"
      class="locate-group absolute bottom-3 right-3 z-canvas-tools"
    >
      <button
        type="button"
        class="locate-btn"
        :title="trans('designer.canvasStage.locateCurrentPageTitle')"
        @click="execute('view.centerPages')"
      >
        <icon name="locate" class="h-4 w-4" />
      </button>
      <div class="locate-divider"></div>
      <button
        type="button"
        class="locate-btn"
        :title="trans('designer.canvasStage.selectPageTitle')"
        @click="setPageMenuOpen(!pageMenuOpen)"
      >
        <icon name="chevron-down" class="h-3.5 w-3.5" />
      </button>

      <!-- 页面选择下拉：点击定位到指定页面 -->
      <div v-if="pageMenuOpen" class="locate-menu">
        <button
          v-for="(layout, index) in store.view.pageLayouts"
          :key="layout.page.id"
          type="button"
          class="locate-menu-item"
          @click="locateToPage(layout.page)"
        >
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
            class="text-[10px] text-accent"
          >
            {{ trans('designer.canvasStage.currentPageIndicator') }}
          </span>
        </button>
      </div>
    </div>

    <div
      ref="scrollEl"
      class="absolute inset-0 overflow-auto"
      :class="[panningClass, rulerPaddingClass]"
      @scroll="onScroll"
      @wheel="onWheel"
      @pointerdown="onStagePointerDown"
      @pointermove="onStagePointerMove"
      @pointerleave="store.view.setCursorContent(null)"
      @contextmenu="onStageContextMenu"
    >
      <div ref="contentEl" class="relative" :style="activeContentStyle">
        <!-- 模板编辑态：仅渲染模板画布（与文档页面共用同一 page-view 交互体系） -->
        <page-view
          v-if="editingLayout"
          :key="editingLayout.page.id"
          :page="editingLayout.page"
          :offset-x="editingLayout.x"
          :offset-y="editingLayout.y"
          :px-per-mm="store.view.pxPerMm"
        />
        <template v-else>
          <page-view
            v-for="layout in store.view.pageLayouts"
            :key="layout.page.id"
            :page="layout.page"
            :offset-x="layout.x"
            :offset-y="layout.y"
            :px-per-mm="store.view.pxPerMm"
          />
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* 定位 split button：主按钮（定位）+ 箭头（选择页面），一体外框 */
.locate-group {
  display: flex;
  align-items: stretch;
  border-radius: 3px;
  border: 1px solid var(--color-edge);
  background: color-mix(in oklab, var(--color-panel-2) 92%, transparent);
  backdrop-filter: blur(2px);
}

.locate-btn {
  display: flex;
  height: 28px;
  width: 28px;
  align-items: center;
  justify-content: center;
  color: var(--color-ink-dim);
}

.locate-btn:hover {
  background: var(--color-panel-3);
  color: var(--color-ink);
}

.locate-divider {
  width: 1px;
  margin: 5px 0;
  background: var(--color-edge);
}

/* 页面选择下拉：贴按钮上方右对齐 */
.locate-menu {
  position: absolute;
  right: 0;
  bottom: calc(100% + 6px);
  min-width: 210px;
  max-height: 240px;
  overflow-y: auto;
  padding: 4px 0;
  border-radius: 3px;
  border: 1px solid var(--color-edge);
  background: var(--color-panel-2);
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.45);
}

.locate-menu-item {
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

.locate-menu-item:hover {
  background: var(--color-accent);
  color: #fff;
}

.locate-menu-item:hover .text-accent {
  color: #fff;
}
</style>
