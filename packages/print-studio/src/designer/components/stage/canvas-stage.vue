<script setup lang="ts">
import { onClickOutside } from '@vueuse/core'
import { computed, ref } from 'vue'

import type { PageNode } from '../../../core/types'
import type { ContextMenuItem } from '../../commands/menu-types'

import { useClassPrefix } from '../../../composables/use-class-prefix'
import { useKeyboardShortcuts } from '../../../composables/use-keyboard-shortcuts'
import { trans } from '../../../locales/runtime'
import { commandMenuItems } from '../../commands/menu-adapter'
import { divider } from '../../commands/menu-types'
import { CANVAS_BACKGROUND_PRESETS } from '../../config/canvas-background'
import { useEditorContext } from '../../context/editor-context'
import { beginMarqueeDrag } from '../../interactions/marquee'
import { RULER_THICKNESS_PX } from '../../stores/types'
import Icon from '../ui/icon.vue'
import GuidesDragLayer from './guides-drag-layer.vue'
import PageView from './page-view.vue'
import Ruler from './ruler.vue'
import TemplateEditingBanner from './template-editing-banner.vue'
import { useStagePan } from './use-stage-pan'
import { useStageViewport } from './use-stage-viewport'

const bem = useClassPrefix()

const store = useEditorContext().store()
const { commands } = useEditorContext()
const scrollEl = ref<HTMLElement | null>(null)
const contentEl = ref<HTMLElement | null>(null)
const locateGroupRef = ref<HTMLElement | null>(null)
const pageMenuOpen = ref(false)
const bannerRef = ref<HTMLElement | null>(null)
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
    bannerEl: bannerRef,
    contentEl,
    scrollEl,
    store,
  })

const isolationPageName = computed(() => {
  const page = store.scope.active
  return (
    page.name ||
    trans('designer.canvasStage.numberedPageName', {
      pageNumber: store.scope.pages.indexOf(page) + 1,
    })
  )
})

const rulerPaddingClass = computed(() => {
  return store.view.settings.showRulers
    ? 'pt-(--ruler-thickness) pl-(--ruler-thickness)'
    : ''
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
      !event.target.closest('[data-page-surface]'))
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
    event.target.closest('[data-page-surface]')
  ) {
    return
  }
  event.preventDefault()
  store.ui.openContextMenu(event.clientX, event.clientY, canvasMenuItems())
}

function canvasMenuItems(): ContextMenuItem[] {
  return [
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
    class="relative flex-1 overflow-hidden [--isolation-bar-height:0px] data-isolated:[--isolation-bar-height:var(--td-comp-size-l)]"
    :data-isolated="Boolean(store.elementGroup.isolated) || undefined"
    :style="{
      '--ruler-thickness': `${RULER_THICKNESS_PX}px`,
      background: store.view.canvasBackground,
    }"
  >
    <template v-if="store.view.settings.showRulers">
      <ruler
        orientation="horizontal"
        class="absolute inset-x-0 top-0 z-canvas-tools"
      />
      <div
        class="absolute top-(--isolation-bar-height) bottom-0 left-0 z-canvas-tools"
      >
        <ruler orientation="vertical" />
      </div>
      <div
        aria-hidden="true"
        class="absolute top-0 left-0 z-canvas-tools size-(--ruler-thickness) bg-panel"
        data-component="ruler-corner"
      ></div>
      <div
        aria-hidden="true"
        class="pointer-events-none absolute top-[calc(var(--ruler-thickness)+var(--isolation-bar-height))] right-0 bottom-0 left-(--ruler-thickness) z-canvas-tools"
        data-component="ruler-shadow"
      ></div>
    </template>

    <div
      v-if="store.elementGroup.isolated"
      data-component="isolation-bar"
      class="absolute inset-x-0 z-canvas-tools flex h-(--isolation-bar-height) min-w-0 items-center gap-1.5 border-b border-accent/60 bg-panel-2 px-1 text-xs text-ink"
      :class="
        store.view.settings.showRulers ? 'top-(--ruler-thickness)' : 'top-0'
      "
    >
      <button
        type="button"
        class="flex size-6 shrink-0 items-center justify-center rounded-sm hover:bg-panel-3 focus-visible:outline-2 focus-visible:outline-focus-border"
        :aria-label="trans('designer.canvasStage.exitIsolation')"
        :title="trans('designer.canvasStage.exitIsolation')"
        @click="execute('elementGroup.clearIsolation')"
      >
        <icon name="arrow-left" class="size-4" />
      </button>
      <icon name="layers" class="size-3.5 shrink-0 text-ink-dim" />
      <span class="max-w-1/2 truncate text-ink-dim" :title="isolationPageName">
        {{ isolationPageName }}
      </span>
      <icon name="chevron-right" class="size-3 shrink-0 text-ink-dim" />
      <span class="truncate" :title="store.elementGroup.isolated.name">
        {{ store.elementGroup.isolated.name }}
      </span>
    </div>

    <!-- 模板编辑横幅：命名 / 背景即时生效 + 退出编辑 -->
    <div
      v-if="isTemplateEditing"
      ref="bannerRef"
      class="absolute left-8 top-[calc(var(--isolation-bar-height)+--spacing(7))] z-canvas-tools flex w-120 max-w-[calc(100%-44px)] flex-wrap items-center gap-x-3 gap-y-2 rounded border border-edge bg-panel-2 px-3 py-2 [box-shadow:0_6px_20px_var(--color-shadow)]"
    >
      <template-editing-banner />
    </div>

    <!-- 定位画布 split button：主按钮回到当前页，右侧箭头选择定位页面（同视图菜单「定位画布」）；模板编辑态隐藏 -->
    <div
      v-if="!isTemplateEditing"
      ref="locateGroupRef"
      data-component="canvas-locator"
      class="absolute bottom-3 right-3 z-canvas-tools flex items-stretch [border-radius:3px] border border-edge bg-floating-panel"
      :class="bem('canvas-locator')"
    >
      <button
        data-test-part="canvas-locator__button"
        type="button"
        class="flex h-7 w-7 items-center justify-center text-ink-dim hover:bg-panel-3 hover:text-ink"
        :class="bem('canvas-locator__button')"
        :title="trans('designer.canvasStage.locateCurrentPageTitle')"
        @click="execute('view.centerPages')"
      >
        <icon name="locate" class="h-4 w-4" />
      </button>
      <div
        class="w-px [margin:5px_0] [background:var(--color-edge)]"
        :class="bem('canvas-locator__divider')"
      ></div>
      <button
        data-test-part="canvas-locator__button"
        type="button"
        class="flex h-7 w-7 items-center justify-center text-ink-dim hover:bg-panel-3 hover:text-ink"
        :class="bem('canvas-locator__button')"
        :title="trans('designer.canvasStage.selectPageTitle')"
        @click="setPageMenuOpen(!pageMenuOpen)"
      >
        <icon name="chevron-down" class="h-3.5 w-3.5" />
      </button>

      <!-- 页面选择下拉：点击定位到指定页面 -->
      <div
        v-if="pageMenuOpen"
        class="absolute right-0 min-w-52.5 max-h-60 overflow-y-auto border border-edge bg-panel-2 [bottom:calc(100%_+_6px)] [padding:4px_0] [border-radius:3px] [box-shadow:0_8px_24px_var(--color-shadow)]"
        :class="bem('canvas-locator__menu')"
      >
        <button
          v-for="(layout, index) in store.view.pageLayouts"
          :key="layout.page.id"
          data-component="canvas-locator__item"
          type="button"
          class="flex w-full items-center gap-1.5 [padding:5px_10px] text-xs text-left text-ink whitespace-nowrap hover:bg-menu-hover hover:text-menu-foreground"
          :class="bem('canvas-locator__item')"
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
      class="absolute inset-x-0 top-(--isolation-bar-height) bottom-0 overflow-auto"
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
[data-component='ruler-shadow'] {
  background-image:
    linear-gradient(to bottom, var(--color-shadow-strong), transparent),
    linear-gradient(to right, var(--color-shadow-strong), transparent);
  background-repeat: no-repeat;
  background-size:
    100% 8px,
    8px 100%;
}

/* 定位 split button：主按钮（定位）+ 箭头（选择页面），一体外框 */
[data-component='canvas-locator'] {
  backdrop-filter: blur(2px);
}

/* 页面选择下拉：贴按钮上方右对齐 */

[data-component='canvas-locator__item']:hover .text-accent {
  color: var(--color-menu-foreground);
}
</style>
