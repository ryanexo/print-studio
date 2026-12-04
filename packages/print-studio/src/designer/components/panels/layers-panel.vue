<script setup lang="ts">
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
import { validateNativeNumber } from '../forms/number-validation'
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
  return node ? Math.round(node.opacity * 100) : ''
})
const opacityInputError = ref<string>()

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

function onQuickOpacityPercentChange(event: Event): void {
  const node = singleSelected.value
  const input = event.currentTarget as HTMLInputElement
  if (!node || !quickOpacityEnabled.value) {
    return
  }
  opacityInputError.value = validateNativeNumber(
    input,
    quickOpacityPercent.value,
  )
  if (opacityInputError.value) {
    return
  }

  store.element.update(node.id, { opacity: input.valueAsNumber / 100 })
}

function onQuickOpacityInput(event: Event): void {
  const node = singleSelected.value
  if (!node || !quickOpacityEnabled.value) {
    return
  }

  const input = event.currentTarget as HTMLInputElement
  store.element.update(
    node.id,
    { opacity: input.valueAsNumber / 100 },
    { transient: true },
  )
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
watch([singleSelected, quickOpacityPercent], () => {
  opacityInputError.value = undefined
})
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
        <label
          data-component="layers-panel__search"
          class="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md border border-edge bg-(--td-bg-color-specialcomponent) px-2 text-ink-dim"
          :class="bem('layers-panel__search')"
        >
          <icon name="search" class="size-4 shrink-0" />
          <input
            v-model="search"
            type="search"
            class="h-full w-full min-w-0 bg-transparent text-xs text-ink outline-none placeholder:text-ink-muted"
            :aria-label="trans('designer.layersPanel.searchPlaceholder')"
            :placeholder="trans('designer.layersPanel.searchPlaceholder')"
          />
        </label>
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
        <input
          data-component="layers-panel__slider"
          type="range"
          min="0"
          max="100"
          step="1"
          class="h-6 min-w-0 flex-1 cursor-pointer rounded-sm disabled:cursor-not-allowed"
          :class="bem('layers-panel__slider')"
          :aria-label="trans('designer.layersPanel.opacityLabel')"
          :aria-valuetext="
            quickOpacityEnabled ? `${quickOpacityPercent}%` : undefined
          "
          :value="quickOpacityPercent === '' ? 100 : quickOpacityPercent"
          :style="{
            '--layers-opacity-progress': `${quickOpacityPercent || 0}%`,
          }"
          :disabled="!quickOpacityEnabled"
          @input="onQuickOpacityInput"
          @change="store.history.commit()"
        />
        <label
          data-component="layers-panel__opacity"
          class="relative flex h-7 w-17 shrink-0 items-center gap-0.5 rounded-md border border-edge bg-(--td-bg-color-specialcomponent) pr-1.5 text-xs tabular-nums has-disabled:text-ink-disabled has-aria-invalid:border-(--td-error-color)"
          :class="bem('layers-panel__opacity')"
        >
          <input
            type="number"
            min="0"
            max="100"
            step="1"
            class="h-full min-w-0 flex-1 bg-transparent pl-1.5 text-ink outline-none placeholder:text-ink-disabled disabled:text-ink-disabled"
            :aria-label="trans('designer.layersPanel.opacityPercentLabel')"
            :aria-invalid="Boolean(opacityInputError)"
            :value="quickOpacityPercent"
            :disabled="!quickOpacityEnabled"
            :placeholder="trans('designer.layersPanel.opacityUnavailable')"
            @change="onQuickOpacityPercentChange"
          />
          <span class="pointer-events-none text-caption" aria-hidden="true">
            %
          </span>
          <span
            v-if="opacityInputError"
            class="number-field-tooltip right-0 left-auto"
            role="alert"
          >
            {{ opacityInputError }}
          </span>
        </label>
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

<style scoped>
[data-component='layers-panel__slider'] {
  appearance: none;
  background: transparent;
  --layers-opacity-track: linear-gradient(
    to right,
    var(--color-accent) var(--layers-opacity-progress),
    var(--color-edge-2) var(--layers-opacity-progress)
  );
}

[data-component='layers-panel__slider']:disabled {
  --layers-opacity-track: var(--color-edge);
}

[data-component='layers-panel__slider']::-webkit-slider-runnable-track {
  height: 4px;
  border-radius: 2px;
  background: var(--layers-opacity-track);
}

[data-component='layers-panel__slider']::-moz-range-track {
  height: 4px;
  border-radius: 2px;
  background: var(--layers-opacity-track);
}

[data-component='layers-panel__slider']::-webkit-slider-thumb {
  appearance: none;
  width: 12px;
  height: 12px;
  margin-top: -4px;
  border: 1px solid var(--color-accent);
  border-radius: 50%;
  background: var(--color-on-accent);
}

[data-component='layers-panel__slider']::-moz-range-thumb {
  box-sizing: border-box;
  width: 12px;
  height: 12px;
  border: 1px solid var(--color-accent);
  border-radius: 50%;
  background: var(--color-on-accent);
}

[data-component='layers-panel__slider']:disabled::-webkit-slider-thumb {
  visibility: hidden;
}

[data-component='layers-panel__slider']:disabled::-moz-range-thumb {
  visibility: hidden;
}

[data-component='layers-panel__slider']:focus-visible,
[data-component='layers-panel__search']:focus-within,
[data-component='layers-panel__opacity']:focus-within {
  border-color: var(--color-focus-border);
  outline: 1px solid var(--color-focus-border);
}

[data-component='layers-panel__opacity']
  input:enabled::-webkit-inner-spin-button {
  opacity: 1;
}
</style>
