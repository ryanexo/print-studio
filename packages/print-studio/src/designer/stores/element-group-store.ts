import { defineStore } from 'pinia'
import { computed, ref, toRefs, watch } from 'vue'

import type { GroupDisplayRow, GroupTreeNode } from '../../core/element-group'
import type { ElementGroup, ElementNode, PageNode } from '../../core/types'
import type { createDocumentStore } from './document-store'
import type { createElementStore } from './element-store'
import type { createFollowBlockStore } from './follow-block-store'
import type { createHistoryStore } from './history-store'
import type { createRepeatGroupStore } from './repeat-group-store'
import type { createScopeStore } from './scope-store'
import type { createSelectionStore } from './selection-store'
import type { createUiStore } from './ui-store'

import { createId, findElementContainer } from '../../core/document-model'
import {
  applyGroupTree,
  buildGroupDisplayRows,
  buildGroupTree,
  createElementGroup,
  findCommonGroup,
  groupTreeElements,
  ungroupTreeNode,
} from '../../core/element-group'
import {
  findLayerGroupRecord,
  getLayerGroups,
  hasPartialGroupOverlap,
  isLayerGroupColor,
  layerGroupKey,
} from '../../core/layer-groups'
import { assertRequiredElementMutation } from '../../core/page-extensions'
import { trans } from '../../locales/runtime'
import { buildLayerTree } from './build-layer-tree'

/** 图层组可批量切换的成员标志。 */
export type ElementGroupFlag = 'locked' | 'visible'

/**
 * 图层组（元素组）领域 store：容器内一组元素的成员关系管理。
 *
 * 职责与语义：
 * - 创建 / 解散 / 重命名图层组（`create` / `ungroup` / `rename`），组的
 *   显隐与锁定（`toggleFlag`）与成员元素的既有标志独立；
 * - 图层面板的行数据（`getRows` / `getTree`）与折叠状态（`setCollapsed`，
 *   属界面状态，不进入文档历史）；
 * - 查询：`find` 按 id、`findByElement` 返回包含该元素的最内层组、
 *   `selected` 返回当前选区所属的最内层公共组；
 * - `remove` 缺省仅解散分组，传 `deleteElements: true` 时连同成员一起删除。
 *
 * 经 `store.elementGroup.*` 命名空间访问：
 *
 * @example
 * ```ts
 * const editor = useEditorStore()
 * const group = editor.elementGroup.create(editor.selection.ids, '表头')
 * editor.elementGroup.toggleFlag(group.id, 'visible')
 * ```
 */
export function createElementGroupStore(deps: {
  document: Pick<ReturnType<typeof createDocumentStore>, 'data'>
  element: Pick<
    ReturnType<typeof createElementStore>,
    'duplicate' | 'removeIds' | 'setFlag'
  >
  followBlock: Pick<ReturnType<typeof createFollowBlockStore>, 'remove'>
  history: Pick<ReturnType<typeof createHistoryStore>, 'commit'>
  repeatGroup: Pick<ReturnType<typeof createRepeatGroupStore>, 'remove'>
  scope: Pick<ReturnType<typeof createScopeStore>, 'active'>
  selection: Pick<
    ReturnType<typeof createSelectionStore>,
    | 'groups'
    | 'ids'
    | 'isLocked'
    | 'layerGroups'
    | 'set'
    | 'setTargets'
    | 'targetSet'
  >
  ui: Pick<ReturnType<typeof createUiStore>, 'toast'>
}) {
  return defineStore('editor-elementGroup', ({ action }) => {
    const { data: document } = toRefs(deps.document)
    const { active: activeContainer } = toRefs(deps.scope)
    const { ids: selectionIds } = toRefs(deps.selection)
    const pushHistory = deps.history.commit

    const collapsedIds = ref<string[]>([])
    const isolatedKey = ref<null | string>(null)
    const { layerGroups } = toRefs(deps.selection)
    const findIsolationTarget = computed(
      () => (id: string) =>
        layerGroups.value.find((group) => group.id === id) ??
        activeContainer.value.elements.find((node) => node.id === id),
    )
    const isolated = computed(() => {
      const key = isolatedKey.value
      return key === null ? undefined : findIsolationTarget.value(key)
    })
    const isolatedIds = computed(() => {
      const target = isolated.value
      return target
        ? new Set('elementIds' in target ? target.elementIds : [target.id])
        : null
    })
    watch(isolated, (target) => {
      if (!target) {
        isolatedKey.value = null
      }
    })
    watch(
      () => activeContainer.value.id,
      () => {
        isolatedKey.value = null
      },
      { flush: 'sync' },
    )
    const layerTree = computed(() =>
      buildLayerTree(activeContainer.value, layerGroups.value),
    )

    const list = computed(() => document.value.elementGroups ?? [])

    function getGroupById(id: string): ElementGroup | undefined {
      return list.value.find((group) => group.id === id)
    }

    function getContainer(group: ElementGroup): PageNode | undefined {
      return findElementContainer(document.value, group.pageId)
    }

    function getByPage(pageId: string): ElementGroup[] {
      return list.value.filter((group) => group.pageId === pageId)
    }

    function getMembers(id: string): ElementNode[] {
      const group = getGroupById(id)
      const container = group ? getContainer(group) : undefined
      if (!group || !container) {
        return []
      }
      const ids = new Set(group.elementIds)
      return container.elements.filter((node) => ids.has(node.id))
    }

    function getTree(containerId: string): GroupTreeNode[] {
      const container = findElementContainer(document.value, containerId)
      if (!container) {
        return []
      }
      return buildGroupTree(container, list.value)
    }

    function isCollapsed(id: string): boolean {
      return collapsedIds.value.includes(
        getGroupById(id) ? layerGroupKey('elementGroup', id) : id,
      )
    }

    function getRows(containerId: string): GroupDisplayRow[] {
      const container = findElementContainer(document.value, containerId)
      return container
        ? buildGroupDisplayRows(
            buildLayerTree(
              container,
              getLayerGroups(document.value, containerId),
            ),
            isCollapsed,
          )
        : []
    }

    /** 包含该元素的最内层组 */
    function findGroupByElementId(elementId: string): ElementGroup | undefined {
      const owning = list.value.filter((group) =>
        group.elementIds.includes(elementId),
      )
      let innermost: ElementGroup | undefined
      for (const group of owning) {
        if (
          !innermost ||
          group.elementIds.length <= innermost.elementIds.length
        ) {
          innermost = group
        }
      }
      return innermost
    }

    function record(id: string) {
      return getGroupById(id) ?? findLayerGroupRecord(document.value, id)
    }

    function isFlagOn(id: string, flag: ElementGroupFlag): boolean {
      const group = record(id)
      return (
        !!group &&
        (flag === 'visible' ? group.visible !== false : group.locked === true)
      )
    }

    /** 当前选区所属的最内层公共组（解散编组的目标） */
    const selectionGroup = computed<ElementGroup | null>(() => {
      if (deps.selection.groups.length) {
        const [group] = deps.selection.groups
        return deps.selection.groups.length === 1 &&
          group.kind === 'elementGroup'
          ? (getGroupById(group.sourceId) ?? null)
          : null
      }
      if (selectionIds.value.length === 0) {
        return null
      }
      return (
        findCommonGroup(
          getTree(activeContainer.value.id),
          selectionIds.value,
        ) ?? null
      )
    })

    const createGroup = action(
      (elementIds?: string[], name?: string): ElementGroup | null => {
        const container = activeContainer.value
        const requested = elementIds ?? selectionIds.value
        const members = requested.filter((id) =>
          container.elements.some((node) => node.id === id),
        )
        if (members.length === 0) {
          return null
        }

        const draft = createElementGroup(
          document.value,
          container.id,
          createId,
          name,
        )
        const tree = buildGroupTree(container, list.value)
        if (!groupTreeElements(tree, members, draft)) {
          return null
        }
        // 在写回前按真实子树计算成员，包含已有组被一起纳入的元素。
        const preview = { ...document.value }
        const page = { ...container }
        applyGroupTree(preview, page, tree)
        const next = preview.elementGroups?.find(
          (group) => group.id === draft.id,
        )
        if (
          next &&
          layerGroups.value.some(
            (group) =>
              group.kind !== 'elementGroup' &&
              hasPartialGroupOverlap(next.elementIds, group.elementIds),
          )
        ) {
          deps.ui.toast(trans('core.elementGroup.partialOverlap'))
          return null
        }
        applyGroupTree(document.value, container, tree)

        const created = getGroupById(draft.id)
        if (!created) {
          return null
        }
        deps.selection.setTargets([layerGroupKey('elementGroup', created.id)])
        pushHistory()
        return created
      },
      'create',
    )

    const ungroup = action((id: string): void => {
      const group = getGroupById(id)
      const container = group ? getContainer(group) : undefined
      if (!group || !container) {
        return
      }

      const memberIds = [...group.elementIds]
      const tree = buildGroupTree(container, list.value)
      if (!ungroupTreeNode(tree, id)) {
        return
      }
      applyGroupTree(document.value, container, tree)
      collapsedIds.value = collapsedIds.value.filter(
        (item) => item !== layerGroupKey('elementGroup', id),
      )
      deps.selection.set(memberIds)
      pushHistory()
    }, 'ungroup')

    const removeGroup = action((id: string, deleteElements = false): void => {
      const group = getGroupById(id)
      if (!group) {
        return
      }
      if (deleteElements) {
        deps.element.removeIds([...group.elementIds])
        return
      }
      ungroup(id)
    }, 'remove')

    const renameGroup = action((id: string, name: string): void => {
      const group = record(id)
      const nextName = name.trim()
      if (!group || !nextName) {
        return
      }
      group.name = nextName
      pushHistory()
    }, 'rename')

    const setCollapsed = action((id: string, collapsed: boolean): void => {
      const key = getGroupById(id) ? layerGroupKey('elementGroup', id) : id
      const others = collapsedIds.value.filter((item) => item !== key)
      collapsedIds.value = collapsed ? [...others, key] : others
    }, 'setCollapsed')

    function reset(): void {
      collapsedIds.value = []
      isolatedKey.value = null
    }

    const toggleCollapsed = action((id: string, recursive = false): void => {
      const key = getGroupById(id) ? layerGroupKey('elementGroup', id) : id
      const collapsed = !isCollapsed(key)
      if (!recursive) {
        setCollapsed(key, collapsed)
        return
      }
      function visit(entries: GroupTreeNode[], inside: boolean): void {
        for (const entry of entries) {
          if (entry.kind !== 'group') {
            continue
          }
          const matched = inside || entry.group.id === key
          if (matched) {
            setCollapsed(entry.group.id, collapsed)
          }
          visit(entry.children, matched)
        }
      }
      visit(layerTree.value, false)
    }, 'toggleCollapsed')

    const toggleFlag = action((id: string, flag: ElementGroupFlag): void => {
      const group = record(id)
      if (!group) {
        return
      }
      const value = !isFlagOn(id, flag)
      if (flag === 'visible' && !value) {
        for (const node of getContainer(group)?.elements ?? []) {
          if (group.elementIds.includes(node.id)) {
            assertRequiredElementMutation(document.value, node, {
              visible: false,
            })
          }
        }
      }
      group[flag] = value
      pushHistory()
    }, 'toggleFlag')

    const lockTargets = computed(() => {
      const targets = deps.selection.targetSet
      return {
        groups: layerGroups.value.filter((group) => targets.has(group.id)),
        nodes: activeContainer.value.elements.filter((node) =>
          targets.has(node.id),
        ),
      }
    })
    const selectionLock = computed(() => {
      const { groups, nodes } = lockTargets.value
      const enabled = groups.length + nodes.length > 0
      return {
        enabled,
        locked:
          enabled &&
          groups.every((group) => group.locked === true) &&
          nodes.every((node) => node.locked),
      }
    })
    const toggleSelectionLock = action((): void => {
      if (!selectionLock.value.enabled) {
        return
      }
      const locked = !selectionLock.value.locked
      const { groups, nodes } = lockTargets.value
      for (const { id } of groups) {
        const group = record(id)
        if (group) {
          group.locked = locked
        }
      }
      deps.element.setFlag(
        nodes.map((node) => node.id),
        'locked',
        locked,
        { transient: true },
      )
      pushHistory()
    }, 'toggleSelectionLock')

    const setColor = action((id: string, color?: string): void => {
      const group = record(id)
      if (
        !group ||
        (color !== undefined && !isLayerGroupColor(color)) ||
        group.color === color
      ) {
        return
      }
      if (color === undefined) {
        delete group.color
      } else {
        group.color = color
      }
      pushHistory()
    }, 'setColor')

    /** 切换活动容器的隔离目标；新元素或组会替换当前目标。 */
    const toggleIsolation = action((id: string): void => {
      if (!findIsolationTarget.value(id)) {
        return
      }
      if (isolatedKey.value === id) {
        isolatedKey.value = null
      } else {
        isolatedKey.value = id
        deps.selection.setTargets([id])
      }
    }, 'toggleIsolation')

    const clearIsolation = action((): void => {
      isolatedKey.value = null
    }, 'clearIsolation')

    const dissolve = action((id: string): void => {
      const group = layerGroups.value.find((entry) => entry.id === id)
      if (!group) {
        return
      }
      if (group.kind === 'elementGroup') {
        ungroup(group.sourceId)
      } else {
        if (group.kind === 'followBlock') {
          deps.followBlock.remove(group.sourceId)
        } else {
          deps.repeatGroup.remove(group.sourceId)
        }
        deps.selection.set([...group.elementIds])
      }
    }, 'dissolve')

    const deleteGroup = action((id: string): void => {
      const group = record(id)
      if (
        group &&
        !getContainer(group)?.elements.some(
          (node) =>
            group.elementIds.includes(node.id) && deps.selection.isLocked(node),
        )
      ) {
        deps.element.removeIds([...group.elementIds])
      }
    }, 'deleteGroup')

    const duplicate = action((id: string): void => {
      const group = record(id)
      if (!group) {
        return
      }
      const selected = layerGroups.value.find((entry) => entry.id === id)
      const ids = new Set(group.elementIds)
      deps.element.duplicate(
        (getContainer(group)?.elements ?? [])
          .filter((node) => ids.has(node.id))
          .map((node) => node.id),
        3,
        {},
        selected ? [selected.id] : [],
      )
    }, 'duplicate')

    const selectMembers = action((id: string): void => {
      const group = getGroupById(id)
      if (group) {
        deps.selection.set([...group.elementIds])
      }
    }, 'selectMembers')

    return {
      clearIsolation,
      create: createGroup,
      deleteGroup,
      dissolve,
      duplicate,
      find: computed(() => getGroupById),
      findByElement: computed(() => findGroupByElementId),
      getByPage: computed(() => getByPage),
      getMembers: computed(() => getMembers),
      getRows: computed(() => getRows),
      getTree: computed(() => getTree),
      isCollapsed: computed(() => isCollapsed),
      isLocked: computed(() => (id: string) => isFlagOn(id, 'locked')),
      isolated,
      isolatedIds,
      isVisible: computed(() => (id: string) => isFlagOn(id, 'visible')),
      layerGroups,
      layerTree,
      list,
      remove: removeGroup,
      rename: renameGroup,
      reset,
      selected: selectionGroup,
      selectionLock,
      selectMembers,
      setCollapsed,
      setColor,
      toggleCollapsed,
      toggleFlag,
      toggleIsolation,
      toggleSelectionLock,
      ungroup,
    }
  })()
}
