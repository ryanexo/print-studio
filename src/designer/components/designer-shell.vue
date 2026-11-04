<template>
  <!-- 最小工作区：窗口缩到阈值以下界面不再收缩，由窗口滚动条接管（overflow 恒为 clip） -->
  <div
    class="flex h-full flex-col overflow-hidden bg-app text-ink"
    :style="{
      minWidth: 'var(--designer-min-width)',
      minHeight: 'var(--designer-min-height)',
    }"
  >
    <menu-bar :menus="menus" />

    <div class="flex min-h-0 flex-1 flex-nowrap">
      <tool-bar />
      <div class="flex min-w-0 flex-1 flex-col">
        <options-bar />
        <canvas-stage />
      </div>
      <div
        class="relative flex shrink-0 flex-col"
        :style="{ width: `${store.rightPanelWidth}px` }"
      >
        <control-panel class="min-h-0 flex-1" />
        <layers-panel />
        <!-- 面板宽度拖拽手柄：拖动调宽，双击复位 -->
        <div
          class="group absolute inset-y-0 left-0 z-20 flex w-1.5 cursor-col-resize items-center justify-center"
          title="拖动调整面板宽度 · 双击复位"
          @pointerdown="onPanelResizeDown"
          @dblclick="store.setRightPanelWidth(264)"
        >
          <div
            class="h-full w-px bg-transparent transition-colors group-hover:bg-accent/70"
          ></div>
        </div>
      </div>
    </div>

    <info-bar @fit="fitToViewport" />

    <context-menu />
    <toast-host />
    <preview-dialog />
    <page-dialog />
    <data-source-dialog />
    <repeat-dialog />
    <element-dialog />
    <guide-dialog />
    <canvas-color-dialog />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'

import type { CommandGroup } from '@/designer/commands/types'
import type { ContextMenuItem } from '@/designer/ui/menu-types'

import { toMenuItem } from '@/designer/commands/menu-adapter'
import { COMMAND_GROUP_LABELS } from '@/designer/commands/types'
import { useEditorContext } from '@/designer/context/editor-context'
import { useEditorStore } from '@/designer/stores/editor-store'
import { divider, menuItem } from '@/designer/ui/menu-types'

import MenuBar from './bars/menu-bar.vue'
import OptionsBar from './bars/options-bar.vue'
import ToolBar from './bars/tool-bar.vue'
import CanvasColorDialog from './dialogs/canvas-color-dialog.vue'
import DataSourceDialog from './dialogs/data-source-dialog.vue'
import ElementDialog from './dialogs/element-dialog.vue'
import GuideDialog from './dialogs/guide-dialog.vue'
import PageDialog from './dialogs/page-dialog.vue'
import PreviewDialog from './dialogs/preview-dialog.vue'
import RepeatDialog from './dialogs/repeat-dialog.vue'
import ControlPanel from './panels/control-panel.vue'
import InfoBar from './panels/info-bar.vue'
import LayersPanel from './panels/layers-panel.vue'
import CanvasStage from './stage/canvas-stage.vue'
import ContextMenu from './ui/context-menu.vue'
import ToastHost from './ui/toast-host.vue'

const store = useEditorStore()
const { commands } = useEditorContext()

function execute(id: string, ...args: unknown[]): void {
  void commands.execute(id, ...args)
}

function fitToViewport(): void {
  execute('view.zoomFit')
}

/* ---------------- 右侧面板宽度拖拽 ---------------- */

function onPanelResizeDown(event: PointerEvent): void {
  event.preventDefault()
  const startClientX = event.clientX
  const startWidth = store.rightPanelWidth

  const onMove = (moveEvent: PointerEvent) => {
    store.setRightPanelWidth(startWidth + (startClientX - moveEvent.clientX))
  }
  const onUp = () => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
  }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
}

/* ---------------- 顶部菜单（由命令注册表驱动，扩展注册命令即自动入菜单） ---------------- */

const MENU_GROUP_ORDER: CommandGroup[] = [
  'file',
  'edit',
  'view',
  'page',
  'data',
  'export',
]

const menus = computed(() =>
  MENU_GROUP_ORDER.map((group) => ({
    items: buildMenuItems(group),
    label: COMMAND_GROUP_LABELS[group],
  })),
)

function buildMenuItems(group: CommandGroup): ContextMenuItem[] {
  const items: ContextMenuItem[] = []
  for (const command of commands.byGroup(group)) {
    if (
      command.dividerBefore &&
      items.length > 0 &&
      items[items.length - 1].type === 'item'
    ) {
      items.push(divider())
    }
    // 动态条目：循环区块列表插入在「删除当前页循环区块」之前
    if (group === 'data' && command.id === 'data.removePageGroups') {
      items.push(...repeatGroupMenuItems())
    }
    items.push(toMenuItem(command, execute))
  }
  return items
}

/** 循环区块动态菜单：每个区块一个设置入口（带参命令） */
function repeatGroupMenuItems(): ContextMenuItem[] {
  return (store.document.repeatGroups ?? []).map((group) =>
    menuItem(
      `循环区块：${group.name}（${group.collection || '未绑定'}）`,
      () => execute('data.editRepeatGroup', group.id),
      { icon: 'loop' },
    ),
  )
}

/* ---------------- 全局快捷键（由命令注册表匹配分发） ---------------- */

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false
  }
  return (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.isContentEditable
  )
}

function onKeyDown(event: KeyboardEvent): void {
  const typing = isTypingTarget(event.target)
  if (event.code === 'Space' && !typing) {
    store.spacePanning = true
    event.preventDefault()
    return
  }
  if (typing) {
    return
  }

  const command = commands.matchShortcut(event)
  if (!command) {
    return
  }
  if (command.preventDefault !== false) {
    event.preventDefault()
  }
  execute(command.id, event)
}

function onKeyUp(event: KeyboardEvent): void {
  if (event.code === 'Space') {
    store.spacePanning = false
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  // 首帧布局完成后适应窗口
  requestAnimationFrame(() => {
    fitToViewport()
  })
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
})
</script>
