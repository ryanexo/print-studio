<template>
  <div
    class="flex min-h-[160px] flex-1 flex-col overflow-hidden border-t border-edge"
  >
    <div
      class="flex items-center justify-between border-b border-edge bg-panel px-3 py-1.5"
    >
      <span
        class="text-[10px] font-medium uppercase tracking-wider text-ink-dim"
      >
        图层
      </span>
      <span class="text-[10px] text-ink-dim/70">
        {{ store.activePage?.name }}
      </span>
    </div>

    <!-- 快速不透明度：整栏常驻，仅恰好选中一个元素时可用，避免隐藏 / 显示造成布局跳动 -->
    <div class="flex items-center gap-2 border-b border-edge px-3 py-1.5">
      <span class="shrink-0 text-[11px] text-ink-dim">不透明度</span>
      <input
        type="range"
        min="0"
        max="1"
        step="0.05"
        :value="quickOpacityValue"
        :disabled="!quickOpacityEnabled"
        class="h-1 min-w-0 flex-1 accent-[#4f7cff] disabled:cursor-not-allowed"
        :class="{ 'opacity-40': !quickOpacityEnabled }"
        @input="onQuickOpacityInput"
        @change="store.pushHistory()"
      />
      <span class="w-8 shrink-0 text-right text-[10px] text-ink-dim">
        {{ quickOpacityText }}
      </span>
      <button
        type="button"
        class="flex h-5 w-5 shrink-0 items-center justify-center rounded-sm text-ink-dim hover:bg-panel-3 hover:text-ink disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-ink-dim"
        :class="{ 'opacity-40': !quickOpacityEnabled }"
        :title="elementSettingsTitle"
        :disabled="!quickOpacityEnabled"
        @click="store.openDialog('element')"
      >
        <icon name="sliders" class="h-3.5 w-3.5" />
      </button>
    </div>

    <div
      class="min-h-0 flex-1 overflow-y-auto"
      @dragover.prevent
      @drop="onDrop"
    >
      <div
        v-for="(row, displayIndex) in displayList"
        :key="row.node.id"
        draggable="true"
        class="group flex cursor-pointer items-center gap-1 border-b border-edge/40 px-2 py-1 text-[11px]"
        :class="[
          ...(store.selectionIds.includes(row.node.id)
            ? []
            : ['hover:bg-panel-2']),
          ...rowClasses(row.node),
        ]"
        :style="dropIndicatorStyle(displayIndex)"
        @click="onRowClick($event, row.node)"
        @dblclick="startRename(row.node)"
        @dragstart="onDragStart(row.node)"
        @dragend="clearDragState"
        @dragover="onDragOver($event, displayIndex)"
        @contextmenu.prevent="onRowContextMenu($event, row.node)"
      >
        <button
          class="h-5 w-5 shrink-0 rounded-sm text-ink-dim hover:text-ink"
          :class="{
            'text-ink': row.node.visible,
            'text-ink-dim/40': !row.node.visible,
          }"
          :title="row.node.visible ? '隐藏' : '显示'"
          @click.stop="store.toggleNodeFlag(row.node.id, 'visible')"
        >
          <icon
            :name="row.node.visible ? 'eye' : 'eye-off'"
            class="mx-auto h-3.5 w-3.5"
          />
        </button>
        <button
          class="h-5 w-5 shrink-0 rounded-sm text-ink-dim hover:text-ink"
          :class="{ 'text-accent': row.node.locked }"
          :title="row.node.locked ? '解锁' : '锁定'"
          @click.stop="store.toggleNodeFlag(row.node.id, 'locked')"
        >
          <icon
            :name="row.node.locked ? 'lock' : 'unlock'"
            class="mx-auto h-3.5 w-3.5"
          />
        </button>
        <icon
          :name="definitionIcon(row.node.type)"
          class="h-3.5 w-3.5 shrink-0 text-ink-dim"
        />
        <!-- 循环区块成员标记：点击选中整个区块 -->
        <button
          v-if="row.group"
          type="button"
          class="h-5 w-5 shrink-0 rounded-sm text-accent/85 hover:bg-panel-3"
          :title="`循环区块：${row.group.name}（${row.group.collection || '未绑定数组'}）· 点击选中整个区块`"
          @click.stop="store.selectIds([...row.group.elementIds])"
        >
          <icon name="loop" class="mx-auto h-3.5 w-3.5" />
        </button>
        <input
          v-if="renamingId === row.node.id"
          v-model="renameText"
          type="text"
          class="min-w-0 flex-1 rounded-sm border border-accent bg-panel-3 px-1 outline-none"
          @keydown.enter="commitRename"
          @keydown.escape="renamingId = null"
          @blur="commitRename"
          @click.stop
        />
        <span
          v-else
          class="min-w-0 flex-1 truncate"
          :class="{ 'italic text-ink-dim/60': !row.node.visible }"
        >
          {{ row.node.name }}
        </span>
        <span
          v-if="row.node.locked"
          class="shrink-0 text-[9px] text-ink-dim/60"
        >
          锁定
        </span>
      </div>

      <div
        v-if="displayList.length === 0"
        class="px-3 py-6 text-center text-[11px] text-ink-dim/60"
      >
        当前页面没有元素
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'

import type { ElementNode, RepeatGroup } from '@/core/types'
import type { ContextMenuItem } from '@/designer/ui/menu-types'

import { elementRegistry } from '@/core/element-registry'
import { toMenuItem } from '@/designer/commands/menu-adapter'
import { useEditorContext } from '@/designer/context/editor-context'
import { useEditorStore } from '@/designer/stores/editor-store'

import Icon from '../../ui/icon.vue'

const store = useEditorStore()
const ctx = useEditorContext()

const dragNodeId = ref<null | string>(null)
const dragOverIndex = ref<null | number>(null)
const dragOverAfter = ref(false)
const renamingId = ref<null | string>(null)
const renameText = ref('')

/** 元素 → 所属循环区块（图层面板成员标记用） */
const groupByElementId = computed<Map<string, RepeatGroup>>(() => {
  const map = new Map<string, RepeatGroup>()
  for (const group of store.document.repeatGroups ?? []) {
    for (const id of group.elementIds) {
      map.set(id, group)
    }
  }
  return map
})

/** 图层面板自上而下 = 顶层在前的显示序列 */
const displayList = computed(() => {
  const page = store.activePage
  if (!page) {
    return []
  }
  return [...page.elements]
    .map((node) => ({
      group: groupByElementId.value.get(node.id) ?? null,
      node,
    }))
    .reverse()
})

const singleSelected = computed<ElementNode | null>(() => {
  return store.selectedNodes.length === 1 ? store.selectedNodes[0] : null
})

/** 快速不透明度行：仅恰好选中一个元素时可用，无选中 / 多选一律禁用而非隐藏 */
const quickOpacityEnabled = computed(() => {
  return singleSelected.value !== null
})

/** 禁用时的滑杆占位值（仅用于展示，不写回任何节点） */
const quickOpacityValue = computed(() => {
  const node = singleSelected.value
  if (!node) {
    return 1
  }
  return node.opacity
})

/** 禁用时百分比显示占位符，避免暗示多个元素存在统一值 */
const quickOpacityText = computed(() => {
  const node = singleSelected.value
  if (!node) {
    return '—'
  }
  return `${Math.round(node.opacity * 100)}%`
})

/** 元素设置按钮提示：禁用时解释原因而非仅标灰 */
const elementSettingsTitle = computed(() => {
  if (quickOpacityEnabled.value) {
    return '打开元素设置弹窗（属性 / 样式）'
  }
  return '选中单个元素后可打开元素设置'
})

function onQuickOpacityInput(event: Event): void {
  const node = singleSelected.value
  if (!node) {
    return
  }
  const target = event.target as HTMLInputElement
  node.opacity = Number(target.value)
}

function definitionIcon(type: string): string {
  return elementRegistry.get(type)?.icon ?? 'dots'
}

function rowClasses(node: ElementNode): string[] {
  const classes: string[] = []
  if (store.selectionIds.includes(node.id)) {
    classes.push('bg-accent-soft')
  }
  if (store.hoverId === node.id && !store.selectionIds.includes(node.id)) {
    classes.push('bg-panel-2')
  }
  return classes
}

function onRowClick(event: MouseEvent, node: ElementNode): void {
  if (event.ctrlKey || event.metaKey || event.shiftKey) {
    store.selectIds([node.id], true)
  } else {
    store.selectIds([node.id])
  }
}

function startRename(node: ElementNode): void {
  renamingId.value = node.id
  renameText.value = node.name
}

function commitRename(): void {
  if (renamingId.value && renameText.value.trim()) {
    store.renameElement(renamingId.value, renameText.value)
  }
  renamingId.value = null
}

/* ---------------- 拖拽排序 ---------------- */

function onDragStart(node: ElementNode): void {
  dragNodeId.value = node.id
}

function onDragOver(event: DragEvent, displayIndex: number): void {
  if (!dragNodeId.value) {
    return
  }
  dragOverIndex.value = displayIndex
  const target = event.currentTarget as HTMLElement
  const rectBox = target.getBoundingClientRect()
  dragOverAfter.value = event.clientY > rectBox.top + rectBox.height / 2
}

function dropIndicatorStyle(displayIndex: number): Record<string, string> {
  if (dragOverIndex.value !== displayIndex) {
    return {}
  }
  return dragOverAfter.value
    ? { boxShadow: `inset 0 -2px 0 0 #4f7cff` }
    : { boxShadow: `inset 0 2px 0 0 #4f7cff` }
}

function onDrop(): void {
  const nodeId = dragNodeId.value
  const page = store.activePage
  if (!nodeId || !page || dragOverIndex.value === null) {
    clearDragState()
    return
  }
  // 插入位置：目标行上边缘之前 / 下边缘之后（移除自身造成的偏移由 store 内部修正）
  const targetDisplayIndex = dragOverIndex.value + (dragOverAfter.value ? 1 : 0)
  store.moveElementByDisplayIndex(page.id, nodeId, targetDisplayIndex)
  clearDragState()
}

function clearDragState(): void {
  dragNodeId.value = null
  dragOverIndex.value = null
  dragOverAfter.value = false
}

function onRowContextMenu(event: MouseEvent, node: ElementNode): void {
  if (!store.selectionIds.includes(node.id)) {
    store.selectIds([node.id])
  }
  store.openContextMenu(event.clientX, event.clientY, [
    {
      action: () => store.openDialog('element'),
      icon: 'sliders',
      label: '元素设置…',
      type: 'item',
    },
    {
      action: () => startRename(node),
      icon: 'rename',
      label: '重命名',
      type: 'item',
    },
    { type: 'divider' },
    // 层级条目引用命令注册表，与画布元素右键菜单保持同一份图标 / 快捷键 / 禁用逻辑
    cmd('element.bringFront'),
    cmd('element.bringForward'),
    cmd('element.sendBackward'),
    cmd('element.sendBack'),
    { type: 'divider' },
    {
      action: () => store.toggleNodeFlag(node.id, 'locked'),
      icon: node.locked ? 'unlock' : 'lock',
      label: node.locked ? '解锁' : '锁定',
      type: 'item',
    },
    {
      action: () => store.toggleNodeFlag(node.id, 'visible'),
      icon: node.visible ? 'eye-off' : 'eye',
      label: node.visible ? '隐藏' : '显示',
      type: 'item',
    },
    {
      action: () => store.removeIds([node.id]),
      danger: true,
      icon: 'trash',
      label: '删除',
      type: 'item',
    },
  ])
}

/** 命令 → 菜单条目：图标 / 快捷键 / 禁用态与画布右键菜单自动一致 */
function cmd(id: string): ContextMenuItem {
  const execute = (commandId: string) => {
    void ctx.commands.execute(commandId)
  }
  const command = ctx.commands.get(id)
  if (!command) {
    throw new Error(`未注册的命令: ${id}`)
  }
  return toMenuItem(command, execute)
}
</script>
