<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'

import type {
  GroupMovePlacement,
  GroupTreeKey,
} from '../../../core/element-group'
import type { Point } from '../../../core/geometry'
import type { LayerGroup } from '../../../core/layer-groups'
import type { ElementNode } from '../../../core/types'
import type { ContextMenuItem } from '../../commands/menu-types'
import type { LayerRowApi, LayerRowData } from './layer-row-types'

import { useClassPrefix } from '../../../composables/use-class-prefix'
import { useKeyboardShortcuts } from '../../../composables/use-keyboard-shortcuts'
import { trans } from '../../../locales/runtime'
import { commandMenuItems } from '../../commands/menu-adapter'
import { divider, menuItem } from '../../commands/menu-types'
import { useEditorContext } from '../../context/editor-context'
import { vControlAttributes } from '../forms/control-attributes'
import Icon from '../ui/icon.vue'
import PanelFrame from '../ui/panel-frame.vue'
import InspectorButton from './inspector-button.vue'
import LayerOpacityField from './layer-opacity-field.vue'
import LayerRow from './layer-row.vue'
import { resolveMenuAnchor } from './menu-anchor'
import { useLayerTreeView } from './use-layer-tree-view'

const bem = useClassPrefix()

const ctx = useEditorContext()
const store = ctx.store()
const rowsHost = ref<HTMLElement>()
const colors = [
  '#df443b',
  '#e89024',
  '#e5c52d',
  '#45a45c',
  '#4285ce',
  '#9d65c6',
]
const colorNames = [
  'red',
  'orange',
  'yellow',
  'green',
  'blue',
  'purple',
] as const
const {
  allRows,
  clearFilters,
  collapseAll,
  displayList,
  filterDescription,
  filtersActive,
  groupRows,
  inheritedFlags,
  isFiltered,
  query,
  search,
  status,
  statusOptions,
  toggleAllGroups,
  type,
  typeOptions,
  visibleTreeDepth,
} = useLayerTreeView()

const dragKey = ref<GroupTreeKey | null>(null)
const dropTarget = ref<null | {
  placement: GroupMovePlacement
  rowKey: string
}>(null)
let selectionAnchor: string | undefined
let panelSelection: string[] | undefined
const renameOrigin = ref<string>()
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
    { run: () => commitRename(true), shortcut: 'Enter' },
    { run: () => finishRename(true), shortcut: 'Escape' },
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

const activeRenameRowKey = computed(() => {
  const id = renamingGroupId.value ?? renamingId.value
  if (!id) {
    return undefined
  }
  const matching = displayList.value.filter((row) => rowTreeKey(row).id === id)
  return (matching.find((row) => row.key === renameOrigin.value) ?? matching[0])
    ?.key
})

useKeyboardShortcuts(
  [
    { run: (event) => stepSelection(event, -1), shortcut: 'ArrowUp' },
    { run: (event) => stepSelection(event, 1), shortcut: 'ArrowDown' },
  ],
  {
    filter: (event) =>
      event.target instanceof HTMLElement &&
      event.target.dataset.component === 'layer-row__name',
    target: rowsHost,
  },
)

const selectionLock = computed(() => store.elementGroup.selectionLock)

/** 稳定的行交互处理器引用，减少父组件更新引起的行渲染。 */
const rowApi: LayerRowApi = {
  clearDragState,
  commitRename,
  execute,
  inheritedFlags,
  onDragOver,
  onDragStart,
  onDrop,
  onGroupContextMenu,
  onRenameClick,
  onRowClick,
  onRowContextMenu,
  setRenameInput,
  startRename,
  updateRenameText,
}

/** 状态与类型独立选择；类型列表在同一位置打开，避免右侧停靠时二级菜单出屏。 */
function openFilterMenu(event: MouseEvent): void {
  showStatusFilters(resolveMenuAnchor(event))
}

function showStatusFilters(anchor: Point): void {
  store.ui.openContextMenu(anchor.x, anchor.y, [
    ...statusOptions.value.map(({ id, label }) =>
      menuItem(
        label,
        () => {
          status.value = id
        },
        { checked: status.value === id },
      ),
    ),
    divider(),
    menuItem(
      trans('designer.layersPanel.filterType'),
      () => showTypeFilters(anchor),
      {
        icon: 'chevron-right',
        keepOpen: true,
      },
    ),
  ])
}

function showTypeFilters(anchor: Point): void {
  store.ui.openContextMenu(anchor.x, anchor.y, [
    menuItem(
      trans('designer.layersPanel.backToStatusFilters'),
      () => showStatusFilters(anchor),
      {
        icon: 'filter',
        keepOpen: true,
      },
    ),
    divider(),
    menuItem(
      trans('designer.layersPanel.filterAnyType'),
      () => {
        type.value = undefined
      },
      { checked: !type.value },
    ),
    ...typeOptions.value.map(({ icon, id, label }) =>
      menuItem(
        label,
        () => {
          type.value = id
        },
        { checked: type.value === id, icon },
      ),
    ),
  ])
}

function updateRenameText(value: string): void {
  renameText.value = value
}

/** 使用同一选区 action 区分逐项切换、范围替换和范围追加。 */
function onRowClick(event: MouseEvent, row: LayerRowData): void {
  const id = rowTreeKey(row).id
  const additive = event.ctrlKey || event.metaKey
  if (event.shiftKey) {
    const rows = displayList.value
    const end = rows.findIndex(({ key }) => key === row.key)
    let start = rows.findIndex(({ key }) => key === selectionAnchor)
    if (start < 0) {
      start = rows.findIndex(
        (entry) => rowTreeKey(entry).id === store.selection.targetIds[0],
      )
    }
    if (start < 0) {
      start = end
    }
    if (start !== -1 && end !== -1) {
      selectionAnchor = rows[start]?.key
      const range = rows.slice(Math.min(start, end), Math.max(start, end) + 1)
      selectFromPanel([
        ...new Set([
          ...(additive ? store.selection.targetIds : []),
          ...range.map((entry) => rowTreeKey(entry).id),
        ]),
      ])
      return
    }
  }
  selectionAnchor = row.key
  selectFromPanel([id], additive)
}

/** 面板已经知道选中行的位置，不触发画布选区的自动展开。 */
function selectFromPanel(ids: string[], additive = false): void {
  store.selection.setTargets(ids, additive)
  panelSelection = store.selection.targetIds
}

/** 从焦点所在名称移动，不拦截搜索、重命名或滑块的按键。 */
function stepSelection(event: KeyboardEvent, offset: number): void {
  event.stopPropagation()
  const key = (event.target as HTMLElement).closest<HTMLElement>(
    '[data-layer-row-key]',
  )?.dataset.layerRowKey
  const index = displayList.value.findIndex((row) => row.key === key)
  const next = displayList.value[index + offset]
  if (index >= 0 && next) {
    selectionAnchor = next.key
    selectFromPanel([rowTreeKey(next).id])
    void focusRow(next.key)
  }
}

async function focusRow(key: string, restored = false): Promise<void> {
  await nextTick()
  const row = findRowElement((entry) => entry.dataset.layerRowKey === key)
  const target = row?.querySelector<HTMLElement>(
    '[data-component="layer-row__name"]',
  )
  if (restored && target) {
    target.dataset.restoredFocus = ''
    target.addEventListener(
      'blur',
      () => {
        delete target.dataset.restoredFocus
      },
      { once: true },
    )
  }
  target?.focus({ preventScroll: true })
  row?.scrollIntoView?.({ block: 'nearest' })
}

function findRowElement(
  matches: (row: HTMLElement) => boolean,
): HTMLElement | undefined {
  return Array.from(
    rowsHost.value?.querySelectorAll<HTMLElement>('[data-layer-row-key]') ?? [],
  ).find(matches)
}

function startRename(row: LayerRowData): void {
  renameOrigin.value = row.key
  if (row.kind === 'group') {
    renamingId.value = null
    renamingGroupId.value = row.group.id
    renameText.value = row.group.name
  } else {
    renamingGroupId.value = null
    renamingId.value = row.node.id
    renameText.value = row.node.name
  }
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

function finishRename(restoreFocus: boolean): void {
  const key = activeRenameRowKey.value
  renamingId.value = null
  renamingGroupId.value = null
  renameOrigin.value = undefined
  if (restoreFocus && key) {
    void focusRow(key, true)
  }
}

function commitRename(restoreFocus = false): void {
  const name = renameText.value.trim()
  if (renamingId.value && name) {
    execute('element.setName', renamingId.value, name)
  }
  if (renamingGroupId.value && name) {
    execute('elementGroup.rename', renamingGroupId.value, name)
  }
  finishRename(restoreFocus)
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

function onDragStart(event: DragEvent, row: LayerRowData): void {
  if (isFiltered.value) {
    event.preventDefault()
    return
  }
  dragKey.value = rowTreeKey(row)
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', row.key)
  }
}

/** 组行中部表示放进组内，上下边缘表示与组同级。 */
function resolvePlacement(
  row: LayerRowData,
  event: DragEvent,
): GroupMovePlacement | undefined {
  const moving = dragKey.value
  if (!moving || isFiltered.value) {
    return undefined
  }
  const key = rowTreeKey(row)
  if (
    (moving.kind === key.kind && moving.id === key.id) ||
    (moving.kind === 'group' && row.ancestorIds.includes(moving.id))
  ) {
    return undefined
  }
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const ratio = (event.clientY - rect.top) / rect.height
  if (row.kind !== 'group' || row.group.kind !== 'elementGroup') {
    return ratio < 0.5 ? 'above' : 'below'
  }
  if (ratio < 0.25) {
    return 'above'
  }
  return ratio > 0.75 ? 'below' : 'inside'
}

function onDragOver(event: DragEvent, row: LayerRowData): void {
  const placement = resolvePlacement(row, event)
  dropTarget.value = placement ? { placement, rowKey: row.key } : null
  if (placement) {
    event.preventDefault()
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move'
    }
  }
}

function onDrop(event: DragEvent, row: LayerRowData): void {
  const moving = dragKey.value
  const page = store.scope.active
  const placement = resolvePlacement(row, event)
  clearDragState()
  if (!moving || !page || !placement) {
    return
  }
  event.preventDefault()
  execute(
    'element.moveLayerNodes',
    page.id,
    [moving],
    rowTreeKey(row),
    placement,
  )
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

function onRowContextMenu(
  event: MouseEvent,
  node: ElementNode,
  rowKey: string,
): void {
  if (!store.selection.targetSet.has(node.id)) {
    selectFromPanel([node.id])
  }
  const { x, y } = resolveMenuAnchor(event)
  store.ui.openContextMenu(x, y, [
    ...commandMenuItems(
      ctx.commands,
      [
        'element.openSettings',
        { args: [node.id], id: 'element.rename' },
        'edit.duplicate',
      ],
      (id, ...args) => {
        if (id === 'element.rename') {
          renameOrigin.value = rowKey
        }
        execute(id, ...args)
      },
    ),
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
    ...keyObjectItems(node.id),
    { type: 'divider' },
    ...isolateMenuItems(node.id),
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

function onGroupContextMenu(event: MouseEvent, group: LayerGroup): void {
  if (!store.selection.targetSet.has(group.id)) {
    selectFromPanel([group.id])
  }
  const visible = store.elementGroup.isVisible(group.id)
  const locked = store.elementGroup.isLocked(group.id)
  const { x, y } = resolveMenuAnchor(event)
  store.ui.openContextMenu(x, y, [
    menuItem(
      trans('designer.builtins.renameTitle'),
      () => {
        const row = displayList.value.find(
          (entry) => rowTreeKey(entry).id === group.id,
        )
        if (row) {
          startRename(row)
        }
      },
      { icon: 'rename' },
    ),
    ...(group.kind === 'elementGroup'
      ? []
      : commandMenuItems(
          ctx.commands,
          [
            {
              args: [group.sourceId],
              id:
                group.kind === 'repeatGroup'
                  ? 'data.editRepeatGroup'
                  : 'data.editFollow',
            },
          ],
          execute,
        )),
    menuItem(
      trans('designer.layersPanel.ungroupLabel'),
      () => execute('elementGroup.dissolve', group.id),
      { icon: 'folder-open' },
    ),
    menuItem(
      trans('designer.layersPanel.duplicateGroup'),
      () => execute('elementGroup.duplicate', group.id),
      { icon: 'copy' },
    ),
    {
      items: [
        ...colorNames.map((name, index) =>
          menuItem(trans(`designer.layerGroupColors.${name}`), () =>
            execute('elementGroup.setColor', group.id, colors[index]),
          ),
        ),
        ...(group.color
          ? [
              menuItem(trans('designer.layersPanel.clearColor'), () =>
                execute('elementGroup.setColor', group.id),
              ),
            ]
          : []),
      ],
      label: trans('designer.layersPanel.groupColor'),
      type: 'submenu',
    },
    divider(),
    ...menuCommands([
      'element.bringFront',
      'element.bringForward',
      'element.sendBackward',
      'element.sendBack',
    ]),
    ...keyObjectItems(group.id),
    divider(),
    ...isolateMenuItems(group.id),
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
      () => execute('elementGroup.deleteGroup', group.id),
      { danger: true, icon: 'trash' },
    ),
  ])
}

/** 为尚未隔离的目标提供隔离入口。 */
function isolateMenuItems(id: string): ContextMenuItem[] {
  if (store.elementGroup.isolated?.id === id) {
    return []
  }
  return commandMenuItems(
    ctx.commands,
    [{ args: [id], id: 'elementGroup.toggleIsolation' }],
    execute,
  )
}

function keyObjectItems(id: string): ContextMenuItem[] {
  if (
    store.selection.units.length < 2 ||
    !store.selection.units.some((unit) => unit.id === id)
  ) {
    return []
  }
  return [
    divider(),
    ...commandMenuItems(
      ctx.commands,
      [{ args: [id], id: 'element.setKeyObject' }],
      execute,
    ),
  ]
}

/** 命令 → 菜单条目：图标 / 快捷键 / 禁用态与画布右键菜单自动一致 */
function menuCommands(ids: string[]): ContextMenuItem[] {
  return commandMenuItems(ctx.commands, ids, execute)
}

/** 面板按钮保留空格的原生激活行为，不触发画布抓手。 */
function keepButtonSpaceLocal(event: KeyboardEvent): void {
  if (event.code === 'Space' && event.target instanceof HTMLButtonElement) {
    event.stopPropagation()
  }
}

function execute(id: string, ...args: unknown[]): void {
  void ctx.commands.dispatch(id, ...args)
}

watch([status, type, query, sourceContainer], clearDragState)
watch(sourceContainer, () => {
  selectionAnchor = undefined
  finishRename(false)
})
watch(
  () => store.selection.targetIds,
  async (targets) => {
    if (targets === panelSelection) {
      return
    }
    selectionAnchor = undefined
    const [id] = targets
    if (!id || isFiltered.value) {
      return
    }
    if (!displayList.value.some((row) => rowTreeKey(row).id === id)) {
      const rows = allRows.value
      const byGroup = new Map(
        rows.flatMap((row) =>
          row.kind === 'group' ? [[row.group.id, row] as const] : [],
        ),
      )
      let ancestor = rows.find(
        (row) => (row.kind === 'group' ? row.group.id : row.node.id) === id,
      )?.parentId
      while (ancestor) {
        store.elementGroup.setCollapsed(ancestor, false)
        ancestor = byGroup.get(ancestor)?.parentId
      }
    }
    await nextTick()
    if (store.selection.targetIds === targets) {
      findRowElement(
        (entry) =>
          entry.dataset.layerId === id || entry.dataset.layerKey === id,
      )?.scrollIntoView?.({ block: 'nearest' })
    }
  },
)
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
    class="[container-type:inline-size]"
    @keydown="keepButtonSpaceLocal"
  >
    <div class="flex shrink-0 flex-col gap-1 border-b border-edge px-2 py-1.5">
      <div class="flex h-8 items-center gap-0.5">
        <t-input
          v-model="search"
          v-control-attributes="{
            'aria-label': trans('designer.layersPanel.searchPlaceholder'),
          }"
          data-component="layers-panel__search"
          type="search"
          size="medium"
          class="layers-panel__search min-w-0 flex-1"
          :class="bem('layers-panel__search')"
          :aria-label="trans('designer.layersPanel.searchPlaceholder')"
          :placeholder="trans('designer.layersPanel.searchPlaceholder')"
        >
          <template #prefix-icon>
            <icon name="search" class="size-4 shrink-0" />
          </template>
        </t-input>
        <inspector-button
          v-if="search || filtersActive"
          size="medium"
          icon="close"
          :label="trans('designer.layersPanel.clearFilters')"
          @click="clearFilters"
        />
        <inspector-button
          size="medium"
          icon="filter"
          :active="filtersActive"
          :data-filter-active="filtersActive"
          :label="trans('designer.layersPanel.filterTitle')"
          :aria-description="filterDescription"
          aria-haspopup="menu"
          @click="openFilterMenu"
        />
        <inspector-button
          size="medium"
          :icon="collapseAll ? 'folder-open' : 'folder'"
          :label="
            trans(
              collapseAll
                ? 'designer.layersPanel.collapseAll'
                : 'designer.layersPanel.expandAll',
            )
          "
          :disabled="isFiltered || groupRows.length === 0"
          @click="toggleAllGroups"
        />
      </div>
      <div
        data-component="layers-panel__selection-actions"
        class="flex min-h-8 min-w-0 shrink-0 items-center gap-1 text-xs"
      >
        <layer-opacity-field />
        <inspector-button
          size="medium"
          class="ms-auto"
          :disabled="!selectionLock.enabled"
          :active="selectionLock.locked"
          :icon="selectionLock.locked ? 'lock' : 'unlock'"
          :label="
            trans(
              selectionLock.locked
                ? 'designer.layersPanel.unlockLabel'
                : 'designer.layersPanel.lockLabel',
            )
          "
          @click="execute('elementGroup.toggleSelectionLock')"
        />
        <inspector-button
          size="medium"
          :disabled="!store.selection.sameType"
          icon="sliders"
          :label="trans('designer.layersPanel.elementSettingsTitle')"
          @click="execute('element.openSettings')"
        />
      </div>
    </div>

    <div
      ref="rowsHost"
      class="min-h-12 flex-1 overflow-y-auto overflow-x-hidden [container-type:inline-size]"
      :style="{ '--tree-depth': visibleTreeDepth }"
      @dragleave="onListDragLeave"
    >
      <layer-row
        v-for="row in displayList"
        :key="row.key"
        :api="rowApi"
        :drop-placement="
          dropTarget?.rowKey === row.key ? dropTarget.placement : undefined
        "
        :filtered="isFiltered"
        :rename-text="activeRenameRowKey === row.key ? renameText : undefined"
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
      </div>
    </div>
  </panel-frame>
</template>

<style scoped>
.layers-panel__search :deep(input::-webkit-search-cancel-button) {
  display: none;
}
</style>
