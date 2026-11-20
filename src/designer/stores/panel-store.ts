import type { Component } from 'vue'

import { defineStore } from 'pinia'
import { computed, markRaw, ref, shallowReactive } from 'vue'

import type { PreferenceStorage } from '@/designer-types'

import { createId } from '@/core/document-model'
import { clamp } from '@/core/units'

import type {
  PagesPanelView,
  PanelColumn,
  PanelDragState,
  PanelDropTarget,
  PanelGroup,
  PanelLayout,
} from './types'

import {
  PANEL_GROUP_HEIGHT_MAX,
  PANEL_GROUP_HEIGHT_MIN,
  PANEL_RAIL_DEFAULT,
  PANEL_RAIL_MIN,
  PANEL_WIDTH_DEFAULT,
  PANEL_WIDTH_MAX,
  PANEL_WIDTH_MIN,
} from './types'

export interface PanelDefinition {
  component: Component
  icon: string
  id: string
  sectionTitle?: () => string
  sizing?: 'content'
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
        group.height = clamp(
          groupEntry.height,
          PANEL_GROUP_HEIGHT_MIN,
          PANEL_GROUP_HEIGHT_MAX,
        )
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
    const documentHintDismissed = ref(false)
    const pagesView = ref<PagesPanelView>('pages')
    const openGroupId = ref<null | string>(null)
    const drag = ref<null | PanelDragState>(null)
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

    function register(definition: PanelDefinition): () => void {
      const registered = {
        ...definition,
        component: markRaw(definition.component),
      }
      definitions[definition.id] = registered
      const entries = registrations.get(definition.id) ?? []
      entries.push(registered)
      registrations.set(definition.id, entries)
      const exists = layout.value.columns.some((column) => {
        return column.groups.some((group) => {
          return group.panelIds.includes(definition.id)
        })
      })
      if (!exists) {
        let column = dockedColumns.value[0]
        if (!column) {
          column = createColumn([])
          layout.value.columns.push(column)
        }
        column.groups.push(createGroup([definition.id]))
      }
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
      }
    }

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

    function dismissDocumentHint(): void {
      documentHintDismissed.value = true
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
          group.height = Math.round(
            clamp(height, PANEL_GROUP_HEIGHT_MIN, PANEL_GROUP_HEIGHT_MAX),
          )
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

    function cancelDrag(): void {
      if (dragLayout.value) {
        layout.value = dragLayout.value
        dragLayout.value = null
      }
      drag.value = null
    }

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

    function resetLayout(): void {
      layout.value = { columns: [], version: 1 }
      const ids = Object.keys(definitions)
      if (ids.length) {
        layout.value.columns.push(
          createColumn(
            ids.map((id) => {
              return createGroup([id])
            }),
          ),
        )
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
      dismissDocumentHint,
      dockedColumns,
      documentHintDismissed,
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
