import { computed, ref } from 'vue'

import type { GroupDisplayRow } from '../../../core/element-group'
import type { LayerGroup, LayerGroupKind } from '../../../core/layer-groups'
import type { LayerFlagSources, LayerRowData } from './layer-row-types'

import { buildGroupDisplayRows } from '../../../core/element-group'
import { trans } from '../../../locales/runtime'
import { useEditorContext } from '../../context/editor-context'

const filterLabels = {
  all: 'designer.layersPanel.filterAll',
  hidden: 'designer.layersPanel.filterHidden',
  locked: 'designer.layersPanel.filterLocked',
  unlocked: 'designer.layersPanel.filterUnlocked',
  visible: 'designer.layersPanel.filterVisible',
} as const

const groupIcons: Record<LayerGroupKind, string> = {
  elementGroup: 'folder',
  followBlock: 'link',
  repeatGroup: 'loop',
}

/** 图层树的界面投影：搜索和筛选只改变当前视图，不改写文档或折叠偏好。 */
export function useLayerTreeView() {
  const ctx = useEditorContext()
  const store = ctx.store()
  const search = ref('')
  const status = ref<keyof typeof filterLabels>('all')
  const type = ref<string>()
  const query = computed(() => search.value.trim().toLocaleLowerCase())
  const filtersActive = computed(() => status.value !== 'all' || !!type.value)
  const isFiltered = computed(() => !!query.value || filtersActive.value)
  const allRows = computed(() =>
    buildGroupDisplayRows(store.elementGroup.layerTree, () => false),
  )
  const groupRows = computed(() =>
    allRows.value.flatMap((row) => (row.kind === 'group' ? [row.group] : [])),
  )
  const collapseAll = computed(() =>
    groupRows.value.some((group) => !store.elementGroup.isCollapsed(group.id)),
  )
  const statusOptions = computed(() =>
    (Object.keys(filterLabels) as (keyof typeof filterLabels)[]).map((id) => {
      return { id, label: trans(filterLabels[id]) }
    }),
  )
  const typeOptions = computed(() => {
    const present = new Set(
      allRows.value.map((row) =>
        row.kind === 'element'
          ? `element:${row.node.type}`
          : `group:${(row.group as LayerGroup).kind}`,
      ),
    )
    return [
      ...ctx.elements.list().map((definition) => {
        return {
          icon: definition.icon,
          id: `element:${definition.type}`,
          label: definition.label,
        }
      }),
      ...(Object.keys(groupIcons) as LayerGroupKind[]).map((kind) => {
        return {
          icon: groupIcons[kind],
          id: `group:${kind}`,
          label: trans(`designer.layerGroupKinds.${kind}`),
        }
      }),
    ].filter(({ id }) => present.has(id) || id === type.value)
  })
  const filterDescription = computed(() => {
    const typeOption = typeOptions.value.find(({ id }) => id === type.value)
    return [trans(filterLabels[status.value]), typeOption?.label]
      .filter(Boolean)
      .join(' · ')
  })

  const sources = computed(() => {
    const byId = new Map<string, LayerFlagSources>()
    for (const group of store.elementGroup.layerGroups) {
      if (group.visible !== false && !group.locked) {
        continue
      }
      for (const id of group.elementIds) {
        const flags = byId.get(id) ?? {}
        if (group.visible === false) {
          flags.hiddenBy ??= group.name
        }
        if (group.locked) {
          flags.lockedBy ??= group.name
        }
        byId.set(id, flags)
      }
    }
    // 组行的有效状态由实际显示树中的父组向下传递，独立分支不互相影响。
    const groupFlags = new Map<string, LayerFlagSources>()
    for (const row of allRows.value) {
      if (row.kind !== 'group') {
        continue
      }
      const parent = row.parentId ? groupFlags.get(row.parentId) : undefined
      if (parent) {
        byId.set(row.group.id, parent)
      }
      groupFlags.set(row.group.id, {
        hiddenBy:
          row.group.visible === false ? row.group.name : parent?.hiddenBy,
        lockedBy: row.group.locked ? row.group.name : parent?.lockedBy,
      })
    }
    return byId
  })

  const displayList = computed<LayerRowData[]>(() => {
    const rows = isFiltered.value
      ? filterRows(allRows.value)
      : buildGroupDisplayRows(
          store.elementGroup.layerTree,
          store.elementGroup.isCollapsed,
        )
    const ancestors: string[] = []
    return rows.map((row) => {
      ancestors.length = row.depth
      const position = { ancestorIds: [...ancestors], depth: row.depth }
      if (row.kind === 'group') {
        ancestors.push(row.group.id)
        return {
          ...position,
          group: row.group as LayerGroup,
          key: `group:${row.group.id}`,
          kind: 'group',
        }
      }
      return {
        ...position,
        key: `element:${row.parentId ?? ''}:${row.node.id}`,
        kind: 'element',
        node: row.node,
      }
    })
  })
  const visibleTreeDepth = computed(() =>
    displayList.value.reduce((max, row) => Math.max(max, row.depth), 1),
  )

  /** 取影响该行的组状态，供状态提示和筛选共享。 */
  function inheritedFlags(id: string): LayerFlagSources | undefined {
    return sources.value.get(id)
  }

  /** 自底向上保留匹配项的祖先，不改写折叠偏好。 */
  function filterRows(rows: GroupDisplayRow[]): GroupDisplayRow[] {
    const matchedParents = new Set<string>()
    const matches: GroupDisplayRow[] = []
    for (const row of [...rows].reverse()) {
      if (
        (row.kind === 'group' && matchedParents.has(row.group.id)) ||
        matchesFilters(row)
      ) {
        matches.push(row)
        if (row.parentId) {
          matchedParents.add(row.parentId)
        }
      }
    }
    return matches.reverse()
  }

  function matchesFilters(row: GroupDisplayRow): boolean {
    const definition =
      row.kind === 'element' ? ctx.elements.get(row.node.type) : undefined
    const group = row.kind === 'group' ? (row.group as LayerGroup) : undefined
    const typeId =
      row.kind === 'element'
        ? `element:${row.node.type}`
        : `group:${group?.kind}`
    const label = group
      ? trans(`designer.layerGroupKinds.${group.kind}`)
      : definition?.label
    const name = row.kind === 'group' ? row.group.name : row.node.name
    if (
      (type.value && type.value !== typeId) ||
      ![name, label].some((value) =>
        value?.toLocaleLowerCase().includes(query.value),
      )
    ) {
      return false
    }
    if (status.value === 'all') {
      return true
    }
    // 单独使用状态筛选时，组行作为匹配成员的上下文出现。
    if (row.kind === 'group' && !type.value) {
      return false
    }
    const inherited = group && inheritedFlags(group.id)
    const locked =
      row.kind === 'element'
        ? store.selection.isLocked(row.node)
        : !!group?.locked || !!inherited?.lockedBy
    const visible =
      row.kind === 'element'
        ? store.selection.isVisible(row.node)
        : group?.visible !== false && !inherited?.hiddenBy
    switch (status.value) {
      case 'hidden':
        return !visible
      case 'locked':
        return locked
      case 'unlocked':
        return !locked
      case 'visible':
        return visible
    }
  }

  /** 清空搜索和两类筛选。 */
  function clearFilters(): void {
    search.value = ''
    status.value = 'all'
    type.value = undefined
  }

  /** 将当前树的所有组统一展开或折叠；筛选视图不改变原折叠偏好。 */
  function toggleAllGroups(): void {
    if (!isFiltered.value) {
      const collapsed = collapseAll.value
      for (const group of groupRows.value) {
        store.elementGroup.setCollapsed(group.id, collapsed)
      }
    }
  }

  return {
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
  }
}
