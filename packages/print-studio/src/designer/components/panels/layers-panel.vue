<script setup lang="ts">
import type { Directive } from 'vue'

import { computed, ref, watch } from 'vue'

import type {
  GroupDisplayRow,
  GroupMovePlacement,
  GroupTreeKey,
} from '../../../core/element-group'
import type { ElementGroup, ElementNode } from '../../../core/types'
import type { ContextMenuItem } from '../../commands/menu-types'
import type { LayerRowApi, LayerRowData } from './layer-row-types'

import { useClassPrefix } from '../../../composables/use-class-prefix'
import { useKeyboardShortcuts } from '../../../composables/use-keyboard-shortcuts'
import { buildGroupDisplayRows } from '../../../core/element-group'
import { trans } from '../../../locales/runtime'
import { commandMenuItems } from '../../commands/menu-adapter'
import { divider, menuItem } from '../../commands/menu-types'
import { useEditorContext } from '../../context/editor-context'
import { vControlAttributes } from '../forms/control-attributes'
import ValidatedNumberField from '../forms/validated-number-field.vue'
import Icon from '../ui/icon.vue'
import PanelFrame from '../ui/panel-frame.vue'
import InspectorButton from './inspector-button.vue'
import LayerRow from './layer-row.vue'
import { resolveMenuAnchor } from './menu-anchor'

const bem = useClassPrefix()

const ctx = useEditorContext()
const store = ctx.store()
const filterLabels = {
  all: 'designer.layersPanel.filterAll',
  hidden: 'designer.layersPanel.filterHidden',
  locked: 'designer.layersPanel.filterLocked',
  unlocked: 'designer.layersPanel.filterUnlocked',
  visible: 'designer.layersPanel.filterVisible',
} as const
const filter = ref<keyof typeof filterLabels>('all')
const search = ref('')
const query = computed(() => search.value.trim().toLocaleLowerCase())
const isFiltered = computed(
  () => Boolean(query.value) || filter.value !== 'all',
)

const dragKey = ref<GroupTreeKey | null>(null)
const dropTarget = ref<null | {
  placement: GroupMovePlacement
  rowKey: string
}>(null)
/** 落点指示样式常量：引用稳定，避免行组件因样式对象新建而失效重渲染 */
const DROP_STYLE_EMPTY: Record<string, string> = {}
const DROP_STYLE_INSIDE: Record<string, string> = {
  boxShadow: 'inset 0 0 0 1.5px var(--color-accent)',
}
const DROP_STYLE_ABOVE: Record<string, string> = {
  boxShadow: 'inset 0 2px 0 0 var(--color-accent)',
}
const DROP_STYLE_BELOW: Record<string, string> = {
  boxShadow: 'inset 0 -2px 0 0 var(--color-accent)',
}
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
const displayList = computed<LayerRowData[]>(() => {
  const page = sourceContainer.value
  if (!page) {
    return []
  }
  const rows = isFiltered.value
    ? filterRows(
        buildGroupDisplayRows(store.elementGroup.getTree(page.id), () => false),
      )
    : store.elementGroup.getRows(page.id)
  return rows.map((row) => {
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

const singleSelected = computed<ElementNode | null>(() => {
  return store.selection.single
})

/** 快速不透明度行：仅恰好选中一个未锁定的元素时可用 */
const quickOpacityEnabled = computed(() => {
  return singleSelected.value !== null && !singleSelected.value.locked
})

const quickOpacityPercent = computed(() => {
  const node = singleSelected.value
  return node ? Math.round(node.opacity * 100) : undefined
})
const vOpacitySlider: Directive<
  HTMLElement,
  { disabled: boolean; label: string; value: number }
> = {
  mounted: updateOpacitySlider,
  updated: updateOpacitySlider,
}

/** 元素设置按钮提示：禁用时解释原因而非仅标灰 */
const elementSettingsTitleKey = computed(() => {
  if (store.selection.sameType) {
    return 'designer.layersPanel.elementSettingsTitle'
  }
  return 'designer.layersPanel.selectElementForSettingsTitle'
})

/** 稳定的行交互处理器引用，减少父组件更新引起的行渲染 */
const rowApi: LayerRowApi = {
  clearDragState,
  commitRename,
  execute,
  isGroupSelected,
  onDragOver,
  onDragStart,
  onGroupClick,
  onGroupContextMenu,
  onRenameClick,
  onRowClick,
  onRowContextMenu,
  setRenameInput,
  startRename,
  startRenameGroup,
  updateRenameText,
}

function filterRows(rows: GroupDisplayRow[]): GroupDisplayRow[] {
  // 自底向上保留匹配项的祖先，不改写图层组原有的折叠偏好。
  const matchedParents = new Set<string>()
  const matches: GroupDisplayRow[] = []
  for (let index = rows.length - 1; index >= 0; index--) {
    const row = rows[index]
    let matched: boolean
    if (row.kind === 'group') {
      matched =
        matchedParents.has(row.group.id) ||
        (filter.value === 'all' &&
          row.group.name.toLocaleLowerCase().includes(query.value))
    } else {
      const label = ctx.elements.get(row.node.type)?.label ?? ''
      matched =
        matchesFilter(row.node) &&
        [row.node.name, label].some((name) => {
          return name.toLocaleLowerCase().includes(query.value)
        })
    }
    if (matched) {
      matches.push(row)
      if (row.parentId) {
        matchedParents.add(row.parentId)
      }
    }
  }
  return matches.reverse()
}

function matchesFilter(node: ElementNode): boolean {
  switch (filter.value) {
    case 'hidden':
      return !node.visible
    case 'locked':
      return node.locked
    case 'unlocked':
      return !node.locked
    case 'visible':
      return node.visible
    default:
      return true
  }
}

function clearFilters(): void {
  search.value = ''
  filter.value = 'all'
}

function openFilterMenu(event: MouseEvent): void {
  const { x, y } = resolveMenuAnchor(event)
  const items = (
    Object.keys(filterLabels) as (keyof typeof filterLabels)[]
  ).map((id) => {
    return menuItem(
      trans(filterLabels[id]),
      () => {
        filter.value = id
      },
      { checked: filter.value === id },
    )
  })
  store.ui.openContextMenu(x, y, items)
}

function updateOpacitySlider(
  element: HTMLElement,
  { value }: { value: { disabled: boolean; label: string; value: number } },
): void {
  const slider = element.querySelector('[role="slider"]')
  const handle = element.querySelector<HTMLElement>('.t-slider__button-wrapper')
  if (!slider || !handle) {
    return
  }
  slider.removeAttribute('role')
  handle.setAttribute('role', 'slider')
  handle.setAttribute('aria-label', value.label)
  handle.setAttribute('aria-valuemin', '0')
  handle.setAttribute('aria-valuemax', '100')
  handle.setAttribute('aria-valuenow', String(value.value))
  handle.setAttribute('aria-valuetext', `${value.value}%`)
  handle.setAttribute('aria-disabled', String(value.disabled))
  handle.tabIndex = value.disabled ? -1 : 0
}

function onQuickOpacityPercentChange(value: number | undefined): void {
  const node = singleSelected.value
  if (!node || !quickOpacityEnabled.value || value === undefined) {
    return
  }
  store.element.update(node.id, { opacity: value / 100 })
}

function onQuickOpacityInput(value: number | number[]): void {
  const node = singleSelected.value
  if (!node || !quickOpacityEnabled.value || typeof value !== 'number') {
    return
  }

  store.element.update(node.id, { opacity: value / 100 }, { transient: true })
}

function isGroupSelected(group: ElementGroup): boolean {
  return (
    group.elementIds.length > 0 &&
    group.elementIds.every((id) => store.selection.has(id))
  )
}

function updateRenameText(value: string): void {
  renameText.value = value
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

function rowTreeKey(row: LayerRowData): GroupTreeKey {
  if (row.kind === 'group') {
    return { id: row.group.id, kind: 'group' }
  }
  return { id: row.node.id, kind: 'element' }
}

function onDragStart(row: LayerRowData): void {
  if (isFiltered.value) {
    return
  }
  dragKey.value = rowTreeKey(row)
}

/** 落点分区：图层组行的中部表示「放进组内」，上下边缘表示放在组的前后 */
function resolvePlacement(
  row: LayerRowData,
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

function onDragOver(event: DragEvent, row: LayerRowData): void {
  if (!dragKey.value) {
    return
  }
  dropTarget.value = {
    placement: resolvePlacement(row, event),
    rowKey: row.key,
  }
}

function dropIndicatorStyle(row: LayerRowData): Record<string, string> {
  if (dropTarget.value?.rowKey !== row.key) {
    return DROP_STYLE_EMPTY
  }
  if (dropTarget.value.placement === 'inside') {
    return DROP_STYLE_INSIDE
  }
  if (dropTarget.value.placement === 'below') {
    return DROP_STYLE_BELOW
  }
  return DROP_STYLE_ABOVE
}

function onDrop(): void {
  const moving = dragKey.value
  const page = store.scope.active
  const target = dropTarget.value
  const row = displayList.value.find((item) => item.key === target?.rowKey)
  if (isFiltered.value || !moving || !page || !target || !row) {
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

function onListDragLeave(event: DragEvent): void {
  const list = event.currentTarget as HTMLElement
  if (
    !(event.relatedTarget instanceof Node) ||
    !list.contains(event.relatedTarget)
  ) {
    dropTarget.value = null
  }
}

function clearDragState(): void {
  dragKey.value = null
  dropTarget.value = null
}

function onRowContextMenu(event: MouseEvent, node: ElementNode): void {
  if (!store.selection.has(node.id)) {
    store.selection.set([node.id])
  }
  const { x, y } = resolveMenuAnchor(event)
  store.ui.openContextMenu(x, y, [
    ...menuCommands([
      'element.openSettings',
      'element.rename',
      'edit.duplicate',
    ]),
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
  const { x, y } = resolveMenuAnchor(event)
  store.ui.openContextMenu(x, y, [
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

watch([filter, query, sourceContainer], clearDragState)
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
    panel-id="layers"
    :title="trans('designer.layersPanel.panelTitle')"
  >
    <div
      class="flex shrink-0 flex-col gap-1 border-b border-edge px-2.5 py-1.5"
    >
      <div class="flex items-center gap-1.5">
        <t-input
          v-model="search"
          v-control-attributes="{
            'aria-label': trans('designer.layersPanel.searchPlaceholder'),
          }"
          data-component="layers-panel__search"
          type="search"
          class="min-w-0 flex-1"
          :class="bem('layers-panel__search')"
          :aria-label="trans('designer.layersPanel.searchPlaceholder')"
          :placeholder="trans('designer.layersPanel.searchPlaceholder')"
        >
          <template #prefix-icon>
            <icon name="search" class="size-4 shrink-0" />
          </template>
        </t-input>
        <inspector-button
          icon="filter"
          :active="filter !== 'all'"
          :label="trans('designer.layersPanel.filterTitle')"
          :aria-description="trans(filterLabels[filter])"
          aria-haspopup="menu"
          @click="openFilterMenu"
        />
      </div>
      <div class="flex h-8 items-center gap-2" :title="sourceContainerName">
        <span class="shrink-0 text-xs text-ink-dim">
          {{ trans('designer.layersPanel.opacityLabel') }}
        </span>
        <t-slider
          v-opacity-slider="{
            disabled: !quickOpacityEnabled,
            label: trans('designer.layersPanel.opacityLabel'),
            value: quickOpacityPercent ?? 100,
          }"
          data-component="layers-panel__slider"
          :min="0"
          :max="100"
          :step="1"
          :label="false"
          class="min-w-0 flex-1"
          :class="bem('layers-panel__slider')"
          :aria-label="trans('designer.layersPanel.opacityLabel')"
          :value="quickOpacityPercent ?? 100"
          :disabled="!quickOpacityEnabled"
          @change="onQuickOpacityInput"
          @change-end="store.history.commit()"
          @keyup="store.history.commit()"
          @focusout="store.history.commit()"
        />
        <validated-number-field
          data-component="layers-panel__opacity"
          class="ms-2 w-14 shrink-0"
          :class="bem('layers-panel__opacity')"
          compact
          integer
          theme="normal"
          suffix="%"
          :min="0"
          :max="100"
          :model-value="quickOpacityPercent"
          :disabled="!quickOpacityEnabled"
          :aria-label="trans('designer.layersPanel.opacityPercentLabel')"
          :placeholder="trans('designer.layersPanel.opacityUnavailable')"
          @change="onQuickOpacityPercentChange"
        />
        <inspector-button
          icon="sliders"
          :label="trans(elementSettingsTitleKey)"
          :disabled="!store.selection.sameType"
          @click="execute('element.openSettings')"
        />
      </div>
    </div>

    <div
      class="min-h-12 flex-1 overflow-y-auto px-1"
      @dragover.prevent
      @dragleave="onListDragLeave"
      @drop="onDrop"
    >
      <layer-row
        v-for="row in displayList"
        :key="row.key"
        :api="rowApi"
        :drop-indicator="dropIndicatorStyle(row)"
        :filtered="isFiltered"
        :rename-text="renameText"
        :renaming-group-id="renamingGroupId"
        :row="row"
      />

      <div
        v-if="displayList.length === 0"
        class="px-3 py-4 text-center text-xs text-ink-dim"
      >
        <p>
          {{
            trans(
              isFiltered
                ? 'designer.layersPanel.noMatches'
                : 'designer.layersPanel.noElementsMessage',
            )
          }}
        </p>
        <button
          v-if="isFiltered"
          type="button"
          class="mt-1 cursor-pointer rounded-sm text-xs underline"
          @click="clearFilters"
        >
          {{ trans('designer.layersPanel.clearFilters') }}
        </button>
      </div>
    </div>
  </panel-frame>
</template>
