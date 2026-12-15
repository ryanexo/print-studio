import type { Component } from 'vue'

import { defineStore } from 'pinia'
import { computed, markRaw, ref, shallowReactive } from 'vue'

import type { PreferenceStorage } from '../../designer-types'
import type {
  PagesPanelView,
  PanelColumn,
  PanelDragState,
  PanelDropTarget,
  PanelGroup,
  PanelLayout,
} from './types'

import { createId } from '../../core/document-model'
import { clamp } from '../../core/units'
import {
  PANEL_RAIL_DEFAULT,
  PANEL_RAIL_MIN,
  PANEL_WIDTH_DEFAULT,
  PANEL_WIDTH_MAX,
  PANEL_WIDTH_MIN,
} from './types'

/**
 * 面板注册定义。
 *
 * @example
 * ```ts
 * store.panel.register({
 *   id: 'my-panel',
 *   icon: 'edit',
 *   component: MyPanel,
 *   title: () => trans('designer.myPanel.title'),
 * })
 * ```
 */
export interface PanelDefinition {
  /** 面板内容组件。 */
  component: Component
  /** 首次加入或重置布局时在画布侧创建独立的折叠列。 */
  defaultCollapsedColumn?: boolean
  /** 首次加入或重置布局时并入指定面板的停靠组。 */
  defaultTabWith?: string
  /** 面板图标名。 */
  icon: string
  /** 面板唯一标识。 */
  id: string
  /** 面板内容区的分区标题，返回当前语言文案；缺省沿用 `title`。 */
  sectionTitle?: () => string
  /** 面板高度随内容自适应（作用于自动高度的组）。 */
  sizing?: 'content'
  /** 面板标题，返回当前语言文案。 */
  title: () => string
}

const STORAGE_KEY = 'print-studio:panel-layout'

function createGroup(panelIds: string[]): PanelGroup {
  return {
    activeId: panelIds[0] ?? '',
    id: createId('panel-group'),
    panelIds,
    weight: 1,
  }
}

function createColumn(groups: PanelGroup[]): PanelColumn {
  return {
    collapsed: false,
    floating: false,
    groups,
    height: 480,
    id: createId('panel-column'),
    railWidth: PANEL_RAIL_DEFAULT,
    width: PANEL_WIDTH_DEFAULT,
    x: 80,
    y: 100,
  }
}

/** 读取有限数值并夹取到区间内，非法值回退默认值。 */
function finiteSize(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? clamp(value, min, max)
    : fallback
}

function normalizeGroupHeight(height: number): number {
  return Math.max(0, Math.round(height))
}

/** 校验并还原持久化的面板布局；结构不符时返回空布局。 */
function restoreLayout(value: unknown): PanelLayout {
  const fallback: PanelLayout = { columns: [], version: 1 }
  if (
    !value ||
    typeof value !== 'object' ||
    !('version' in value) ||
    value.version !== 1 ||
    !('columns' in value) ||
    !Array.isArray(value.columns)
  ) {
    return fallback
  }
  const panelIds = new Set<string>()
  const objectIds = new Set<string>()
  for (const entry of value.columns) {
    if (!entry || typeof entry !== 'object' || !Array.isArray(entry.groups)) {
      continue
    }
    const column = createColumn([])
    if (typeof entry.id === 'string' && !objectIds.has(entry.id)) {
      column.id = entry.id
    }
    objectIds.add(column.id)
    for (const groupEntry of entry.groups) {
      if (
        !groupEntry ||
        typeof groupEntry !== 'object' ||
        !Array.isArray(groupEntry.panelIds)
      ) {
        continue
      }
      const ids = groupEntry.panelIds.filter((id: unknown): id is string => {
        if (typeof id !== 'string' || !id || panelIds.has(id)) {
          return false
        }
        panelIds.add(id)
        return true
      })
      if (!ids.length) {
        continue
      }
      const group = createGroup(ids)
      if (typeof groupEntry.id === 'string' && !objectIds.has(groupEntry.id)) {
        group.id = groupEntry.id
      }
      objectIds.add(group.id)
      group.activeId = ids.includes(groupEntry.activeId)
        ? groupEntry.activeId
        : ids[0]
      if (groupEntry.collapsed === true) {
        group.collapsed = true
      }
      group.weight = finiteSize(groupEntry.weight, 1, 0.05, 100)
      if (
        typeof groupEntry.height === 'number' &&
        Number.isFinite(groupEntry.height)
      ) {
        group.height = normalizeGroupHeight(groupEntry.height)
      }
      column.groups.push(group)
    }
    if (!column.groups.length) {
      continue
    }
    column.collapsed = entry.collapsed === true
    column.floating = entry.floating === true
    column.width = finiteSize(
      entry.width,
      PANEL_WIDTH_DEFAULT,
      PANEL_WIDTH_MIN,
      PANEL_WIDTH_MAX,
    )
    column.railWidth = finiteSize(
      entry.railWidth,
      PANEL_RAIL_DEFAULT,
      PANEL_RAIL_MIN,
      180,
    )
    column.height = finiteSize(entry.height, 480, 180, 1600)
    column.x = finiteSize(entry.x, 80, 0, 10000)
    column.y = finiteSize(entry.y, 100, 0, 10000)
    fallback.columns.push(column)
  }
  return fallback
}

/** 从偏好存储读取面板布局；无数据或解析失败时返回空布局。 */
function loadLayout(storage?: PreferenceStorage): PanelLayout {
  try {
    return restoreLayout(
      JSON.parse(
        (storage
          ? storage.get(STORAGE_KEY)
          : localStorage.getItem(STORAGE_KEY)) ?? 'null',
      ),
    )
  } catch {
    return { columns: [], version: 1 }
  }
}

function removePanels(
  groups: PanelGroup[],
  ids: string[],
  except?: PanelGroup,
): void {
  for (const group of groups) {
    if (group !== except) {
      group.panelIds = group.panelIds.filter((id) => {
        return !ids.includes(id)
      })
    }
  }
}

/** 把面板并入目标组页签，可插入到指定面板之前，并从其他组移除。 */
function mergeTabs(
  groups: PanelGroup[],
  ids: string[],
  target: PanelGroup,
  beforeId?: string,
): void {
  const ordered = target.panelIds.filter((id) => {
    return !ids.includes(id)
  })
  const index = beforeId ? ordered.indexOf(beforeId) : -1
  ordered.splice(index < 0 ? ordered.length : index, 0, ...ids)
  removePanels(groups, ids, target)
  target.panelIds = ordered
  target.activeId = ids[0]
}

/** 清理布局：移除空组与空列，修正组内失效的活动面板。 */
function compactLayout(layout: PanelLayout): void {
  for (const column of layout.columns) {
    column.groups = column.groups.filter((group) => {
      return group.panelIds.length > 0
    })
    for (const group of column.groups) {
      if (!group.panelIds.includes(group.activeId)) {
        group.activeId = group.panelIds[0]
      }
    }
  }
  layout.columns = layout.columns.filter((column) => {
    return column.groups.length > 0
  })
}

/** 按拖放目标创建移动后的面板列，保留原列尺寸；悬浮放置时计算屏幕内位置。 */
function createMovedColumn(
  source: PanelColumn,
  groups: PanelGroup[],
  target: PanelDropTarget,
  preserveState: boolean,
): PanelColumn {
  const column = createColumn(groups)
  column.width = source.width
  if (preserveState) {
    column.collapsed = source.collapsed
    column.railWidth = source.railWidth
    column.height = source.height
  }
  if (target.placement === 'float') {
    column.floating = true
    const width = column.collapsed ? column.railWidth : column.width
    column.x = clamp(target.x ?? 80, 0, Math.max(0, window.innerWidth - width))
    column.y = clamp(target.y ?? 100, 0, Math.max(0, window.innerHeight - 180))
  }
  return column
}

/**
 * 面板 store：面板注册与可拖拽停靠布局（停靠列、页签组、悬浮窗）。
 *
 * 职责：
 * - `register(definition)`：注册面板，首次出现自动加入停靠布局，返回注销函数；
 * - 布局数据 `layout`，派生 `dockedColumns` / `floatingColumns` / `findColumn`；
 * - 布局操作：`activate`、`toggleGroup`、`toggleColumn`、`bringToFront`、`resetLayout` 等；
 * - 拖拽：`beginDrag` / `updateDrag` / `moveDrag` / `finishDrag` / `cancelDrag`，落点经 `movePanels` 应用；
 * - 尺寸调整：`resizeColumn` / `resizeGroups` / `resizeFloating`；
 * - 布局持久化到界面偏好存储，`restorePreferences` 重新加载；
 * - 页面标签 `pagesView` 与弹出组 `openGroupId`。
 *
 * 经聚合入口装配，通过 `store.panel.*` 命名空间访问。
 *
 * @example
 * ```ts
 * const unregister = store.panel.register({
 *   id: 'my-panel',
 *   icon: 'edit',
 *   component: MyPanel,
 *   title: () => trans('designer.myPanel.title'),
 * })
 * store.panel.ensureVisible('my-panel')
 * ```
 */
export function createPanelStore(
  persistPreferences = true,
  storage?: PreferenceStorage,
) {
  return defineStore('editor-panel', ({ action }) => {
    const definitions = shallowReactive<Record<string, PanelDefinition>>({})
    const registrations = new Map<string, PanelDefinition[]>()
    const layout = ref<PanelLayout>(
      persistPreferences ? loadLayout(storage) : { columns: [], version: 1 },
    )
    const pagesView = ref<PagesPanelView>('pages')
    const openGroupId = ref<null | string>(null)
    const drag = ref<null | PanelDragState>(null)
    /** 拖拽预览用的布局快照；取消拖拽时用于还原布局。 */
    const dragLayout = ref<null | PanelLayout>(null)
    const dockedColumns = computed(() => {
      return layout.value.columns.filter((column) => {
        return !column.floating
      })
    })
    const floatingColumns = computed(() => {
      return layout.value.columns.filter((column) => {
        return column.floating
      })
    })
    const findColumn = computed(() => {
      return function (id: string) {
        return layout.value.columns.find((column) => {
          return column.id === id
        })
      }
    })
    /** 判断拖拽源是否为整列拖拽：未指定组，或该列仅有一个组且（无指定面板或组内只有一个面板）。 */
    const isWholeColumnDrag = computed(() => {
      return function (
        source: Pick<PanelDragState, 'columnId' | 'groupId' | 'panelId'>,
      ): boolean {
        const column = findColumn.value(source.columnId)
        if (!column) {
          return false
        }
        return (
          !source.groupId ||
          (column.groups.length === 1 &&
            column.groups[0].id === source.groupId &&
            (!source.panelId || column.groups[0].panelIds.length === 1))
        )
      }
    })

    /** 把当前布局写入界面偏好存储；偏好持久化关闭或拖拽进行中时跳过。 */
    function persist(): void {
      if (!persistPreferences || dragLayout.value) {
        return
      }
      if (storage) {
        storage.set(STORAGE_KEY, JSON.stringify(layout.value))
        return
      }
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(layout.value))
      } catch {
        return
      }
    }

    /** 补齐新面板；已有布局位置优先于注册时的默认分组。 */
    function placeMissingPanel(definition: PanelDefinition): void {
      const groups = layout.value.columns.flatMap((column) => column.groups)
      if (groups.some((group) => group.panelIds.includes(definition.id))) {
        return
      }
      const sibling = definition.defaultTabWith
      const group =
        sibling &&
        groups.find((candidate) => candidate.panelIds.includes(sibling))
      if (group) {
        group.panelIds.push(definition.id)
        return
      }
      if (definition.defaultCollapsedColumn) {
        const column = createColumn([createGroup([definition.id])])
        column.collapsed = true
        layout.value.columns.unshift(column)
        return
      }
      let column = dockedColumns.value.find((entry) => !entry.collapsed)
      if (!column) {
        column = createColumn([])
        layout.value.columns.push(column)
      }
      column.groups.push(createGroup([definition.id]))
    }

    /**
     * 注册面板；首次出现的面板加入其默认停靠组。
     *
     * 同一 id 可重复注册，后注册的定义覆盖先注册的；注销后回退到上一个注册。
     *
     * @returns 注销函数：移除该注册的定义。
     */
    function register(definition: PanelDefinition): () => void {
      const registered = {
        ...definition,
        component: markRaw(definition.component),
      }
      definitions[definition.id] = registered
      const entries = registrations.get(definition.id) ?? []
      entries.push(registered)
      registrations.set(definition.id, entries)
      placeMissingPanel(registered)
      return function () {
        const index = entries.indexOf(registered)
        if (index < 0) {
          return
        }
        entries.splice(index, 1)
        const active = entries.at(-1)
        if (active) {
          definitions[definition.id] = active
        } else {
          delete definitions[definition.id]
          registrations.delete(definition.id)
        }
      }
    }

    function restorePreferences(): void {
      if (storage?.get(STORAGE_KEY)) {
        layout.value = loadLayout(storage)
        for (const definition of Object.values(definitions)) {
          placeMissingPanel(definition)
        }
      }
    }

    /** 激活组内面板；`popout` 时以弹出窗打开，对已弹出的组再次激活则关闭弹出窗。 */
    function activate(groupId: string, panelId: string, popout = false): void {
      for (const column of layout.value.columns) {
        const group = column.groups.find((entry) => {
          return entry.id === groupId
        })
        if (group?.panelIds.includes(panelId)) {
          const wasActive =
            group.activeId === panelId && openGroupId.value === groupId
          group.activeId = panelId
          if (popout) {
            openGroupId.value = wasActive ? null : groupId
          } else if (openGroupId.value !== groupId) {
            closePopout()
          }
          persist()
          return
        }
      }
    }

    function closePopout(): void {
      openGroupId.value = null
    }

    /** 确保面板可见：激活并展开所在组；面板未注册时返回 `false`。 */
    function ensureVisible(panelId: string): boolean {
      for (const column of layout.value.columns) {
        const group = column.groups.find((entry) => {
          return entry.panelIds.includes(panelId)
        })
        if (!group || !definitions[panelId]) {
          continue
        }

        group.activeId = panelId
        delete group.collapsed
        openGroupId.value = group.id
        if (column.floating) {
          bringToFront(column.id)
        }
        persist()
        return true
      }
      return false
    }

    function setPagesView(view: PagesPanelView): void {
      pagesView.value = view
    }

    function toggleGroup(columnId: string, groupId: string): void {
      const group = findColumn.value(columnId)?.groups.find((entry) => {
        return entry.id === groupId
      })
      if (!group) {
        return
      }

      if (group.collapsed) {
        delete group.collapsed
      } else {
        group.collapsed = true
      }
      persist()
    }

    function toggleColumn(id: string): void {
      const column = findColumn.value(id)
      if (!column) {
        return
      }
      column.collapsed = !column.collapsed
      closePopout()
      persist()
    }

    /** 把悬浮列置顶（移到布局末尾），非悬浮列或已置顶时忽略。 */
    function bringToFront(id: string): void {
      const column = findColumn.value(id)
      if (!column?.floating || layout.value.columns.at(-1) === column) {
        return
      }
      layout.value.columns = layout.value.columns.filter((entry) => {
        return entry.id !== id
      })
      layout.value.columns.push(column)
      persist()
    }

    /** 调整列宽：折叠态调整停靠栏宽度，展开态调整列宽度。 */
    function resizeColumn(
      id: string,
      width: number,
      collapsed?: boolean,
    ): void {
      const column = findColumn.value(id)
      if (!column) {
        return
      }
      if (collapsed ?? column.collapsed) {
        column.railWidth = Math.round(clamp(width, PANEL_RAIL_MIN, 180))
      } else {
        column.width = Math.round(
          clamp(width, PANEL_WIDTH_MIN, PANEL_WIDTH_MAX),
        )
      }
    }

    /** 批量设置列内组高度；传 `null` 恢复该组的自动高度。 */
    function resizeGroups(
      columnId: string,
      heights: Record<string, null | number>,
    ): void {
      const column = findColumn.value(columnId)
      for (const group of column?.groups ?? []) {
        const height = heights[group.id]
        if (height === null) {
          delete group.height
        } else if (Number.isFinite(height)) {
          group.height = normalizeGroupHeight(height)
        }
      }
    }

    function resizeFloating(id: string, width: number, height: number): void {
      const column = findColumn.value(id)
      if (!column) {
        return
      }
      column.width = clamp(width, PANEL_WIDTH_MIN, PANEL_WIDTH_MAX)
      column.height = clamp(
        height,
        180,
        Math.max(180, window.innerHeight - column.y - 12),
      )
    }

    /** 开始面板拖拽；提供位置时先快照布局并把拖拽源 detach 为悬浮列随拖拽预览。 */
    function beginDrag(
      state: Omit<PanelDragState, 'target'>,
      bounds?: Pick<
        PanelColumn,
        'collapsed' | 'height' | 'width' | 'x' | 'y'
      > & {
        fromPopout?: boolean
      },
    ): void {
      cancelDrag()
      const column = findColumn.value(state.columnId)
      if (!column) {
        return
      }
      closePopout()
      if (bounds) {
        dragLayout.value = {
          columns: layout.value.columns.map((entry) => {
            return {
              ...entry,
              groups: entry.groups.map((group) => {
                return { ...group, panelIds: [...group.panelIds] }
              }),
            }
          }),
          version: 1,
        }
        let floating = column
        const detachedHeight = Math.max(180, bounds.height + 53)
        if (!isWholeColumnDrag.value(state)) {
          movePanels(state, { placement: 'float', x: bounds.x, y: bounds.y })
          const moved = floatingColumns.value.at(-1)
          if (!moved) {
            cancelDrag()
            return
          }
          floating = moved
          floating.height = bounds.collapsed ? column.height : detachedHeight
        } else if (!column.floating && !bounds.collapsed) {
          column.height =
            state.sectionHeight === undefined ? bounds.height : detachedHeight
        }
        if (bounds.fromPopout) {
          delete floating.groups[0]?.collapsed
        }
        floating.collapsed = bounds.collapsed
        if (bounds.collapsed) {
          floating.railWidth = bounds.width
        } else {
          floating.width = bounds.width
        }
        floating.floating = true
        floating.x = bounds.x
        floating.y = bounds.y
        drag.value = {
          columnId: floating.id,
          sectionHeight: state.sectionHeight,
          target: null,
          x: state.x,
          y: state.y,
        }
        return
      }
      drag.value = { ...state, target: null }
    }

    function updateDrag(
      x: number,
      y: number,
      target: null | PanelDropTarget,
    ): void {
      if (drag.value) {
        drag.value = { ...drag.value, target, x, y }
      }
    }

    function moveDrag(x: number, y: number): void {
      const column = findColumn.value(drag.value?.columnId ?? '')
      if (!dragLayout.value || !column) {
        return
      }
      column.x = x
      column.y = y
    }

    /** 取消拖拽并还原拖拽前的布局。 */
    function cancelDrag(): void {
      if (dragLayout.value) {
        layout.value = dragLayout.value
        dragLayout.value = null
      }
      drag.value = null
    }

    /**
     * 按放置目标移动面板：并入目标组页签、插入目标组上下，或形成新的停靠列 / 悬浮列；
     * 移动后清理空组与空列并持久化布局，非法落点忽略。
     */
    const movePanels = action(
      (
        source: Omit<PanelDragState, 'target' | 'x' | 'y'>,
        target: PanelDropTarget,
      ): void => {
        const sourceColumn = findColumn.value(source.columnId)
        const targetColumn = target.columnId
          ? findColumn.value(target.columnId)
          : undefined
        const targetGroup = targetColumn?.groups.find((group) => {
          return group.id === target.groupId
        })
        if (
          !sourceColumn ||
          (target.columnId && !targetColumn) ||
          (target.groupId && !targetGroup)
        ) {
          return
        }
        if (
          sourceColumn.floating &&
          !source.groupId &&
          !source.panelId &&
          target.placement === 'float'
        ) {
          const width = sourceColumn.collapsed
            ? sourceColumn.railWidth
            : sourceColumn.width
          sourceColumn.x = clamp(
            target.x ?? sourceColumn.x,
            0,
            Math.max(0, window.innerWidth - width),
          )
          sourceColumn.y = clamp(
            target.y ?? sourceColumn.y,
            0,
            Math.max(0, window.innerHeight - 180),
          )
          persist()
          return
        }
        const groups = sourceColumn.groups.filter((group) => {
          return !source.groupId || group.id === source.groupId
        })
        const ids = groups.flatMap((group) => {
          return group.panelIds.filter((id) => {
            return !source.panelId || id === source.panelId
          })
        })
        if (
          !ids.length ||
          (targetGroup && groups.includes(targetGroup) && !source.panelId)
        ) {
          return
        }
        if (
          target.placement === 'tab' &&
          targetGroup?.panelIds.includes(source.panelId ?? '') &&
          source.panelId === target.panelId
        ) {
          return
        }
        if (
          sourceColumn === targetColumn &&
          !source.groupId &&
          (target.placement === 'left' || target.placement === 'right')
        ) {
          return
        }
        if (target.placement === 'tab' && targetGroup) {
          mergeTabs(groups, ids, targetGroup, target.panelId)
          delete targetGroup.collapsed
        } else {
          const movedGroups =
            source.panelId && groups[0].panelIds.length > 1
              ? [{ ...createGroup(ids), collapsed: groups[0].collapsed }]
              : groups.map((group) => {
                  return { ...group, panelIds: [...group.panelIds] }
                })
          removePanels(groups, ids)
          if (
            (target.placement === 'top' || target.placement === 'bottom') &&
            targetColumn &&
            targetGroup
          ) {
            const index = targetColumn.groups.indexOf(targetGroup)
            targetColumn.groups.splice(
              index + (target.placement === 'bottom' ? 1 : 0),
              0,
              ...movedGroups,
            )
          } else {
            const column = createMovedColumn(
              sourceColumn,
              movedGroups,
              target,
              !source.groupId && !source.panelId,
            )
            const index = targetColumn
              ? layout.value.columns.indexOf(targetColumn)
              : layout.value.columns.length
            const after =
              target.placement === 'right' || target.placement === 'after'
            layout.value.columns.splice(index + (after ? 1 : 0), 0, column)
          }
        }
        compactLayout(layout.value)
        closePopout()
        persist()
      },
      'movePanels',
    )

    /** 结束拖拽：有放置目标时应用移动，否则还原布局。 */
    function finishDrag(): void {
      const state = drag.value
      if (!state?.target) {
        cancelDrag()
        return
      }
      dragLayout.value = null
      movePanels(state, state.target)
      drag.value = null
    }

    /** 重置布局：按注册顺序与默认分组重新排列面板。 */
    function resetLayout(): void {
      layout.value = { columns: [], version: 1 }
      for (const definition of Object.values(definitions)) {
        placeMissingPanel(definition)
      }
      closePopout()
      persist()
    }

    return {
      activate,
      beginDrag,
      bringToFront,
      cancelDrag,
      closePopout,
      definitions,
      dockedColumns,
      drag,
      dragLayout,
      ensureVisible,
      findColumn,
      finishDrag,
      floatingColumns,
      isWholeColumnDrag,
      layout,
      moveDrag,
      movePanels,
      openGroupId,
      pagesView,
      persist,
      register,
      resetLayout,
      resizeColumn,
      resizeFloating,
      resizeGroups,
      restorePreferences,
      setPagesView,
      toggleColumn,
      toggleGroup,
      updateDrag,
    }
  })()
}
