<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { GroupMovePlacement, GroupTreeKey } from '@/core/element-group'
import type { ElementGroup, ElementNode } from '@/core/types'
import type { ContextMenuItem } from '@/designer/commands/menu-types'

import { useKeyboardShortcuts } from '@/composables/use-keyboard-shortcuts'
import { commandMenuItems } from '@/designer/commands/menu-adapter'
import { divider, menuItem } from '@/designer/commands/menu-types'
import { useEditorContext } from '@/designer/context/editor-context'
import { getEditorElements } from '@/designer/services/editor-resources'
import { trans } from '@/locales/runtime'

import Icon from '../ui/icon.vue'
import PanelFrame from '../ui/panel-frame.vue'

const store = useEditorContext().store()
const ctx = useEditorContext()

const dragKey = ref<GroupTreeKey | null>(null)
const dropTarget = ref<null | {
  placement: GroupMovePlacement
  rowKey: string
}>(null)
const renamingId = computed({
  get: function () {
    return store.selection.renamingId
  },
  set: function (id) {
    store.selection.setRenamingId(id)
  },
})
const renamingGroupId = ref<null | string>(null)
const renameText = ref('')
const renameInputRef = ref<HTMLInputElement | null>(null)
useKeyboardShortcuts(
  [
    { run: commitRename, shortcut: 'Enter' },
    { run: cancelRename, shortcut: 'Escape' },
  ],
  {
    enabled: () => renamingId.value !== null || renamingGroupId.value !== null,
    isolate: true,
    target: renameInputRef,
  },
)

/** 元素来源容器：模板编辑态指向模板容器，否则为活动页 */
const sourceContainer = computed(() => {
  return store.scope.active
})

/** 标题条右侧的容器名：模板编辑态显示模板名 */
const sourceContainerName = computed(() => {
  return sourceContainer.value?.name ?? ''
})

/** 图层面板自上而下 = 顶层在前的显示序列（含图层组行与缩进层级） */
const displayList = computed(() => {
  const page = sourceContainer.value
  if (!page) {
    return []
  }
  return store.elementGroup.getRows(page.id).map((row) => {
    if (row.kind === 'group') {
      return {
        depth: row.depth,
        group: row.group,
        key: `group:${row.group.id}`,
        kind: 'group' as const,
      }
    }
    return {
      depth: row.depth,
      group: store.repeatGroup.findByElement(row.node.id) ?? null,
      key: `element:${row.node.id}`,
      kind: 'element' as const,
      node: row.node,
    }
  })
})

type DisplayRow = (typeof displayList.value)[number]

const singleSelected = computed<ElementNode | null>(() => {
  return store.selection.single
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
const elementSettingsTitleKey = computed(() => {
  if (store.selection.sameType) {
    return 'designer.layersPanel.elementSettingsTitle'
  }
  return 'designer.layersPanel.selectElementForSettingsTitle'
})

function onQuickOpacityInput(value: number | number[]): void {
  const node = singleSelected.value
  if (!node) {
    return
  }
  store.element.update(node.id, { opacity: Number(value) }, { transient: true })
}

function rowIndent(depth: number): Record<string, string> {
  return { paddingLeft: `${8 + depth * 14}px` }
}

function isGroupSelected(group: ElementGroup): boolean {
  return (
    group.elementIds.length > 0 &&
    group.elementIds.every((id) => store.selection.has(id))
  )
}

function definitionIcon(type: string): string {
  return getEditorElements(store).get(type)?.icon ?? 'dots'
}

function rowClasses(node: ElementNode): string[] {
  const classes: string[] = []
  if (store.selection.has(node.id)) {
    classes.push('bg-accent-soft')
  }
  if (store.selection.hoverId === node.id && !store.selection.has(node.id)) {
    classes.push('bg-panel-2')
  }
  return classes
}

function onRowClick(event: MouseEvent, node: ElementNode): void {
  if (event.ctrlKey || event.metaKey || event.shiftKey) {
    store.selection.set([node.id], true)
  } else {
    store.selection.set([node.id])
  }
}

function onGroupClick(event: MouseEvent, group: ElementGroup): void {
  if (!(event.ctrlKey || event.metaKey || event.shiftKey)) {
    execute('elementGroup.selectMembers', group.id)
    return
  }
  const pending = group.elementIds.filter((id) => !store.selection.has(id))
  const toggled = pending.length > 0 ? pending : [...group.elementIds]
  store.selection.set(toggled, true)
}

function groupRowClasses(group: ElementGroup): string[] {
  if (isGroupSelected(group)) {
    return ['bg-accent-soft']
  }
  return ['hover:bg-panel-2']
}

function startRename(node: ElementNode): void {
  renamingGroupId.value = null
  renamingId.value = node.id
  renameText.value = node.name
}

function startRenameGroup(group: ElementGroup): void {
  renamingId.value = null
  renamingGroupId.value = group.id
  renameText.value = group.name
}

function setRenameInput(element: unknown): void {
  if (
    element &&
    typeof element === 'object' &&
    '$el' in element &&
    element.$el instanceof HTMLElement
  ) {
    const input = element.$el.querySelector('input')
    if (input !== renameInputRef.value) {
      renameInputRef.value = input
      input?.focus()
      input?.select()
    }
    return
  }
  renameInputRef.value = null
}

function cancelRename(): void {
  renamingId.value = null
  renamingGroupId.value = null
}

function commitRename(): void {
  const name = renameText.value.trim()
  if (renamingId.value && name) {
    ctx.commands.invoke('element.setName', renamingId.value, renameText.value)
  }
  if (renamingGroupId.value && name) {
    ctx.commands.invoke('elementGroup.rename', renamingGroupId.value, name)
  }
  renamingId.value = null
  renamingGroupId.value = null
}

function onRenameClick(context: { e: MouseEvent }): void {
  context.e.stopPropagation()
}

/* ---------------- 拖拽排序 / 拖入图层组 ---------------- */

function rowTreeKey(row: DisplayRow): GroupTreeKey {
  if (row.kind === 'group') {
    return { id: row.group.id, kind: 'group' }
  }
  return { id: row.node.id, kind: 'element' }
}

function onDragStart(row: DisplayRow): void {
  dragKey.value = rowTreeKey(row)
}

/** 落点分区：图层组行的中部表示「放进组内」，上下边缘表示放在组的前后 */
function resolvePlacement(
  row: DisplayRow,
  event: DragEvent,
): GroupMovePlacement {
  const target = event.currentTarget as HTMLElement
  const rectBox = target.getBoundingClientRect()
  const ratio = (event.clientY - rectBox.top) / rectBox.height
  if (row.kind === 'element') {
    return ratio > 0.5 ? 'below' : 'above'
  }
  if (ratio < 0.25) {
    return 'above'
  }
  if (ratio > 0.75 && store.elementGroup.isCollapsed(row.group.id)) {
    return 'below'
  }
  return 'inside'
}

function onDragOver(event: DragEvent, row: DisplayRow): void {
  if (!dragKey.value) {
    return
  }
  dropTarget.value = {
    placement: resolvePlacement(row, event),
    rowKey: row.key,
  }
}

function dropIndicatorStyle(row: DisplayRow): Record<string, string> {
  if (dropTarget.value?.rowKey !== row.key) {
    return {}
  }
  if (dropTarget.value.placement === 'inside') {
    return { boxShadow: 'inset 0 0 0 1.5px var(--color-accent)' }
  }
  if (dropTarget.value.placement === 'below') {
    return { boxShadow: 'inset 0 -2px 0 0 var(--color-accent)' }
  }
  return { boxShadow: 'inset 0 2px 0 0 var(--color-accent)' }
}

function onDrop(): void {
  const moving = dragKey.value
  const page = store.scope.active
  const target = dropTarget.value
  const row = displayList.value.find((item) => item.key === target?.rowKey)
  if (!moving || !page || !target || !row) {
    clearDragState()
    return
  }
  ctx.commands.invoke(
    'element.moveLayerNodes',
    page.id,
    [moving],
    rowTreeKey(row),
    target.placement,
  )
  clearDragState()
}

function clearDragState(): void {
  dragKey.value = null
  dropTarget.value = null
}

function onRowContextMenu(event: MouseEvent, node: ElementNode): void {
  if (!store.selection.has(node.id)) {
    store.selection.set([node.id])
  }
  store.ui.openContextMenu(event.clientX, event.clientY, [
    ...menuCommands(['element.openSettings', 'element.rename']),
    { type: 'divider' },
    // 层级条目引用命令注册表，与画布元素右键菜单保持同一份图标 / 快捷键 / 禁用逻辑
    ...menuCommands([
      'element.bringFront',
      'element.bringForward',
      'element.sendBackward',
      'element.sendBack',
    ]),
    { type: 'divider' },
    ...menuCommands(['element.group', 'element.ungroup']),
    { type: 'divider' },
    ...commandMenuItems(
      ctx.commands,
      [
        { args: [node.id], id: 'element.toggleLock' },
        { args: [node.id], id: 'element.toggleVisibility' },
        { args: [node.id], id: 'edit.delete' },
      ],
      execute,
    ),
  ])
}

function onGroupContextMenu(event: MouseEvent, group: ElementGroup): void {
  if (!isGroupSelected(group)) {
    execute('elementGroup.selectMembers', group.id)
  }
  const visible = store.elementGroup.isVisible(group.id)
  const locked = store.elementGroup.isLocked(group.id)
  store.ui.openContextMenu(event.clientX, event.clientY, [
    menuItem(
      trans('designer.builtins.renameTitle'),
      () => {
        startRenameGroup(group)
      },
      { icon: 'rename' },
    ),
    menuItem(
      trans('designer.layersPanel.ungroupLabel'),
      () => execute('elementGroup.ungroup', group.id),
      { icon: 'folder-open' },
    ),
    divider(),
    ...menuCommands([
      'element.bringFront',
      'element.bringForward',
      'element.sendBackward',
      'element.sendBack',
    ]),
    divider(),
    menuItem(
      locked
        ? trans('designer.layersPanel.unlockLabel')
        : trans('designer.layersPanel.lockLabel'),
      () => execute('elementGroup.toggleFlag', group.id, 'locked'),
      { icon: locked ? 'unlock' : 'lock' },
    ),
    menuItem(
      visible
        ? trans('designer.layersPanel.hideLabel')
        : trans('designer.layersPanel.showLabel'),
      () => execute('elementGroup.toggleFlag', group.id, 'visible'),
      { icon: visible ? 'eye-off' : 'eye' },
    ),
    divider(),
    menuItem(
      trans('designer.layersPanel.groupDeleteLabel'),
      () => execute('elementGroup.remove', group.id, true),
      { danger: true, icon: 'trash' },
    ),
  ])
}

/** 命令 → 菜单条目：图标 / 快捷键 / 禁用态与画布右键菜单自动一致 */
function menuCommands(ids: string[]): ContextMenuItem[] {
  return commandMenuItems(ctx.commands, ids, execute)
}

function execute(id: string, ...args: unknown[]): void {
  void ctx.commands.dispatch(id, ...args)
}

watch(
  renamingId,
  (id) => {
    renameText.value = id ? (store.element.get(id)?.name ?? '') : ''
  },
  { flush: 'sync' },
)
</script>

<template>
  <panel-frame
    class="min-h-[160px]"
    panel-id="layers"
    :title="trans('designer.layersPanel.panelTitle')"
  >
    <template #actions>
      <span class="text-[10px] text-ink-dim/70">
        {{ sourceContainerName }}
      </span>
    </template>

    <!-- 快速不透明度：整栏常驻，仅恰好选中一个元素时可用，避免隐藏 / 显示造成布局跳动 -->
    <div class="flex items-center gap-2 border-b border-edge px-3 py-1.5">
      <span class="shrink-0 text-[11px] text-ink-dim">
        {{ trans('designer.layersPanel.opacityLabel') }}
      </span>
      <t-slider
        :min="0"
        :max="1"
        :step="0.05"
        :value="quickOpacityValue"
        :disabled="!quickOpacityEnabled"
        class="min-w-0 flex-1"
        :aria-label="trans('designer.layersPanel.opacityLabel')"
        @change="onQuickOpacityInput"
        @change-end="store.history.commit()"
      />
      <span class="w-8 shrink-0 text-right text-[10px] text-ink-dim">
        {{ quickOpacityText }}
      </span>
      <t-button
        variant="text"
        shape="square"
        size="small"
        type="button"
        class="flex h-5 w-5 shrink-0 items-center justify-center rounded-sm text-ink-dim hover:bg-panel-3 hover:text-ink disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-ink-dim"
        :class="{ 'opacity-40': !store.selection.sameType }"
        :title="trans(elementSettingsTitleKey)"
        :disabled="!store.selection.sameType"
        @click="execute('element.openSettings')"
      >
        <icon name="sliders" class="h-3.5 w-3.5" />
      </t-button>
    </div>

    <div
      class="min-h-0 flex-1 overflow-y-auto"
      @dragover.prevent
      @drop="onDrop"
    >
      <template v-for="row in displayList" :key="row.key">
        <!-- 图层组行 -->
        <div
          v-if="row.kind === 'group'"
          :data-layer-group-id="row.group.id"
          draggable="true"
          class="group flex cursor-pointer items-center gap-1 border-b border-edge/40 py-1 pr-2 text-[11px] font-medium"
          :class="groupRowClasses(row.group)"
          :style="{ ...rowIndent(row.depth), ...dropIndicatorStyle(row) }"
          @click="onGroupClick($event, row.group)"
          @dblclick="startRenameGroup(row.group)"
          @dragstart="onDragStart(row)"
          @dragend="clearDragState"
          @dragover="onDragOver($event, row)"
          @contextmenu.prevent="onGroupContextMenu($event, row.group)"
        >
          <t-button
            variant="text"
            shape="square"
            size="small"
            class="h-5 w-5 shrink-0 rounded-sm text-ink-dim hover:text-ink"
            :class="{
              'text-ink': store.elementGroup.isVisible(row.group.id),
              'text-ink-dim/40': !store.elementGroup.isVisible(row.group.id),
            }"
            :title="
              store.elementGroup.isVisible(row.group.id)
                ? trans('designer.layersPanel.hideLabel')
                : trans('designer.layersPanel.showLabel')
            "
            @click.stop="
              execute('elementGroup.toggleFlag', row.group.id, 'visible')
            "
          >
            <icon
              :name="
                store.elementGroup.isVisible(row.group.id) ? 'eye' : 'eye-off'
              "
              class="mx-auto h-3.5 w-3.5"
            />
          </t-button>
          <t-button
            variant="text"
            shape="square"
            size="small"
            class="h-5 w-5 shrink-0 rounded-sm text-ink-dim hover:text-ink"
            :class="{
              'text-accent': store.elementGroup.isLocked(row.group.id),
            }"
            :title="
              store.elementGroup.isLocked(row.group.id)
                ? trans('designer.layersPanel.unlockLabel')
                : trans('designer.layersPanel.lockLabel')
            "
            @click.stop="
              execute('elementGroup.toggleFlag', row.group.id, 'locked')
            "
          >
            <icon
              :name="
                store.elementGroup.isLocked(row.group.id) ? 'lock' : 'unlock'
              "
              class="mx-auto h-3.5 w-3.5"
            />
          </t-button>
          <t-button
            variant="text"
            shape="square"
            size="small"
            class="h-5 w-5 shrink-0 rounded-sm text-ink-dim hover:text-ink"
            :title="
              store.elementGroup.isCollapsed(row.group.id)
                ? trans('designer.layersPanel.expandGroupLabel')
                : trans('designer.layersPanel.collapseGroupLabel')
            "
            @click.stop="execute('elementGroup.toggleCollapsed', row.group.id)"
          >
            <icon
              :name="
                store.elementGroup.isCollapsed(row.group.id)
                  ? 'chevron-right'
                  : 'chevron-down'
              "
              class="mx-auto h-3.5 w-3.5"
            />
          </t-button>
          <icon
            :name="
              store.elementGroup.isCollapsed(row.group.id)
                ? 'folder'
                : 'folder-open'
            "
            class="h-3.5 w-3.5 shrink-0 text-accent/85"
          />
          <t-input
            v-if="renamingGroupId === row.group.id"
            :ref="setRenameInput"
            v-model="renameText"
            class="min-w-0 flex-1"
            @blur="commitRename"
            @click="onRenameClick"
          />
          <span v-else class="min-w-0 flex-1 truncate">
            {{ row.group.name }}
          </span>
          <span class="shrink-0 text-[9px] text-ink-dim/60">
            {{
              trans('designer.layersPanel.groupMemberCount', {
                count: row.group.elementIds.length,
              })
            }}
          </span>
        </div>

        <!-- 元素行 -->
        <div
          v-else
          :data-layer-id="row.node.id"
          draggable="true"
          class="group flex cursor-pointer items-center gap-1 border-b border-edge/40 py-1 pr-2 text-[11px]"
          :class="[
            ...(store.selection.has(row.node.id) ? [] : ['hover:bg-panel-2']),
            ...rowClasses(row.node),
          ]"
          :style="{ ...rowIndent(row.depth), ...dropIndicatorStyle(row) }"
          @click="onRowClick($event, row.node)"
          @dblclick="startRename(row.node)"
          @dragstart="onDragStart(row)"
          @dragend="clearDragState"
          @dragover="onDragOver($event, row)"
          @contextmenu.prevent="onRowContextMenu($event, row.node)"
        >
          <t-button
            variant="text"
            shape="square"
            size="small"
            class="h-5 w-5 shrink-0 rounded-sm text-ink-dim hover:text-ink"
            :class="{
              'text-ink': row.node.visible,
              'text-ink-dim/40': !row.node.visible,
            }"
            :title="
              row.node.visible
                ? trans('designer.layersPanel.hideLabel')
                : trans('designer.layersPanel.showLabel')
            "
            @click.stop="execute('element.toggleVisibility', row.node.id)"
          >
            <icon
              :name="row.node.visible ? 'eye' : 'eye-off'"
              class="mx-auto h-3.5 w-3.5"
            />
          </t-button>
          <t-button
            variant="text"
            shape="square"
            size="small"
            class="h-5 w-5 shrink-0 rounded-sm text-ink-dim hover:text-ink"
            :class="{ 'text-accent': row.node.locked }"
            :title="
              row.node.locked
                ? trans('designer.layersPanel.unlockLabel')
                : trans('designer.layersPanel.lockLabel')
            "
            @click.stop="execute('element.toggleLock', row.node.id)"
          >
            <icon
              :name="row.node.locked ? 'lock' : 'unlock'"
              class="mx-auto h-3.5 w-3.5"
            />
          </t-button>
          <icon
            :name="definitionIcon(row.node.type)"
            class="h-3.5 w-3.5 shrink-0 text-ink-dim"
          />
          <!-- 循环区块成员标记：点击选中整个区块 -->
          <t-button
            v-if="row.group"
            variant="text"
            shape="square"
            size="small"
            type="button"
            class="h-5 w-5 shrink-0 rounded-sm text-accent/85 hover:bg-panel-3"
            :title="
              trans('designer.layersPanel.repeatGroupTitle', {
                groupName: row.group.name,
                collection:
                  row.group.collection ||
                  trans('designer.layersPanel.unboundCollection'),
              })
            "
            @click.stop="store.selection.set([...row.group.elementIds])"
          >
            <icon name="loop" class="mx-auto h-3.5 w-3.5" />
          </t-button>
          <t-input
            v-if="renamingId === row.node.id"
            :ref="setRenameInput"
            v-model="renameText"
            class="min-w-0 flex-1"
            @blur="commitRename"
            @click="onRenameClick"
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
            {{ trans('designer.layersPanel.lockLabel') }}
          </span>
        </div>
      </template>

      <div
        v-if="displayList.length === 0"
        class="px-3 py-6 text-center text-[11px] text-ink-dim/60"
      >
        {{ trans('designer.layersPanel.noElementsMessage') }}
      </div>
    </div>
  </panel-frame>
</template>
