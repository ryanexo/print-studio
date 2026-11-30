import { defineStore } from 'pinia'
import { computed, ref, toRefs } from 'vue'

import type { GroupDisplayRow, GroupTreeNode } from '../../core/element-group'
import type { ElementGroup, ElementNode, PageNode } from '../../core/types'
import type { createDocumentStore } from './document-store'
import type { createElementStore } from './element-store'
import type { createHistoryStore } from './history-store'
import type { createScopeStore } from './scope-store'
import type { createSelectionStore } from './selection-store'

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

/** 图层组可批量切换的成员标志。 */
export type ElementGroupFlag = 'locked' | 'visible'

/**
 * 图层组（元素组）领域 store：容器内一组元素的成员关系管理。
 *
 * 职责与语义：
 * - 创建 / 解散 / 重命名图层组（`create` / `ungroup` / `rename`），组的
 *   显隐与锁定（`toggleFlag`）直接落到成员元素的既有标志上；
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
  element: Pick<ReturnType<typeof createElementStore>, 'removeIds' | 'setFlag'>
  history: Pick<ReturnType<typeof createHistoryStore>, 'commit'>
  scope: Pick<ReturnType<typeof createScopeStore>, 'active'>
  selection: Pick<ReturnType<typeof createSelectionStore>, 'ids' | 'set'>
}) {
  return defineStore('editor-elementGroup', ({ action }) => {
    const { data: document } = toRefs(deps.document)
    const { active: activeContainer } = toRefs(deps.scope)
    const { ids: selectionIds } = toRefs(deps.selection)
    const pushHistory = deps.history.commit

    const collapsedIds = ref<string[]>([])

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
      return collapsedIds.value.includes(id)
    }

    function getRows(containerId: string): GroupDisplayRow[] {
      return buildGroupDisplayRows(getTree(containerId), isCollapsed)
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

    function isFlagOn(id: string, flag: ElementGroupFlag): boolean {
      const members = getMembers(id)
      return members.length > 0 && members.every((node) => node[flag])
    }

    /** 当前选区所属的最内层公共组（解散编组的目标） */
    const selectionGroup = computed<ElementGroup | null>(() => {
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
        applyGroupTree(document.value, container, tree)

        const created = getGroupById(draft.id)
        if (!created) {
          return null
        }
        deps.selection.set([...created.elementIds])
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
      collapsedIds.value = collapsedIds.value.filter((item) => item !== id)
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
      const group = getGroupById(id)
      const nextName = name.trim()
      if (!group || !nextName) {
        return
      }
      group.name = nextName
      pushHistory()
    }, 'rename')

    const setCollapsed = action((id: string, collapsed: boolean): void => {
      const others = collapsedIds.value.filter((item) => item !== id)
      collapsedIds.value = collapsed ? [...others, id] : others
    }, 'setCollapsed')

    function reset(): void {
      collapsedIds.value = []
    }

    const toggleCollapsed = action((id: string): void => {
      setCollapsed(id, !isCollapsed(id))
    }, 'toggleCollapsed')

    const toggleFlag = action((id: string, flag: ElementGroupFlag): void => {
      const group = getGroupById(id)
      if (!group) {
        return
      }
      deps.element.setFlag([...group.elementIds], flag, !isFlagOn(id, flag))
    }, 'toggleFlag')

    const selectMembers = action((id: string): void => {
      const group = getGroupById(id)
      if (group) {
        deps.selection.set([...group.elementIds])
      }
    }, 'selectMembers')

    return {
      create: createGroup,
      find: computed(() => getGroupById),
      findByElement: computed(() => findGroupByElementId),
      getByPage: computed(() => getByPage),
      getMembers: computed(() => getMembers),
      getRows: computed(() => getRows),
      getTree: computed(() => getTree),
      isCollapsed: computed(() => isCollapsed),
      isLocked: computed(() => (id: string) => isFlagOn(id, 'locked')),
      isVisible: computed(() => (id: string) => isFlagOn(id, 'visible')),
      list,
      remove: removeGroup,
      rename: renameGroup,
      reset,
      selected: selectionGroup,
      selectMembers,
      setCollapsed,
      toggleCollapsed,
      toggleFlag,
      ungroup,
    }
  })()
}
