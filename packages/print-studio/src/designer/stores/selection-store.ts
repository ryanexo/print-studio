import { defineStore } from 'pinia'
import { computed, onScopeDispose, ref, toRefs, watch } from 'vue'

import type { ElementRegistry } from '../../core/element-registry'
import type { Rect } from '../../core/geometry'
import type { ElementNode } from '../../core/types'
import type { createDocumentStore } from './document-store'
import type { createGuideStore } from './guide-store'
import type { createScopeStore } from './scope-store'
import type { ElementQueryOptions } from './types'

import {
  findElementContainer,
  iterateElementContainers,
} from '../../core/document-model'
import { elementRegistry } from '../../core/element-registry'
import { getLayerGroups, groupMemberFlags } from '../../core/layer-groups'
import { getLayoutBounds } from '../../core/layout-bounds'

/** 两个 ID 序列是否逐项相同（含顺序与重复项） */
function isSameIdSequence(firstIds: string[], secondIds: string[]): boolean {
  if (firstIds.length !== secondIds.length) {
    return false
  }

  return firstIds.every((id, index) => secondIds[index] === id)
}

/**
 * 选区领域 store：元素选区（Selection）及随附的交互状态。
 *
 * 职责与语义：
 * - `set` 设置选区（`additive` 时对传入 id 做切换合并），`all` 全选当前
 *   容器内可见且未锁定元素，`clear` 清空；
 * - 派生状态：`nodes` / `primary` / `single` / `bounds` / `hasLocked` /
 *   `unlockedNodes` 均从 id 列表与文档模型实时派生；
 * - 多选时的关键对象（`keyId` / `setKeyId`）：对齐以「关键对象」为不动参照；
 * - 参考线选择（`selectGuide` / `selectedGuide`）与元素选区互斥；
 * - `hoverId` / `renamingId` / `editingId` 记录悬停、重命名与编辑中的元素；
 * - `reset` 在文档或编辑范围切换时清空全部交互状态。
 *
 * 经 `store.selection.*` 命名空间访问：
 *
 * @example
 * ```ts
 * const editor = useEditorStore()
 * editor.selection.set([node.id])
 * editor.selection.bounds // 选区包围盒（无选区时为 null）
 * ```
 */
export function createSelectionStore(deps: {
  document: Pick<ReturnType<typeof createDocumentStore>, 'data'>
  elements?: ElementRegistry
  guide: Pick<ReturnType<typeof createGuideStore>, 'find'>
  scope: Pick<ReturnType<typeof createScopeStore>, 'active'>
}) {
  return defineStore('editor-selection', ({ action }) => {
    const elements = deps.elements ?? elementRegistry
    const elementsRevision = ref(0)
    const unsubscribe = elements.subscribe(() => {
      elementsRevision.value += 1
    })
    onScopeDispose(unsubscribe)
    const { data: document } = toRefs(deps.document)
    const { active: activeContainer } = toRefs(deps.scope)

    // 组键只存于对象选区；原有公开 ids/nodes 仍投影为成员元素。
    const targetIds = ref<string[]>([])
    const groups = computed(() =>
      getLayerGroups(document.value, activeContainer.value.id),
    )
    const groupMap = computed(
      () => new Map(groups.value.map((group) => [group.id, group])),
    )
    const targetSet = computed(() => new Set(targetIds.value))
    const selectedGroups = computed(() =>
      targetIds.value.flatMap((id) => {
        const group = groupMap.value.get(id)
        return group ? [group] : []
      }),
    )
    const explicitGroups = computed(() => selectedGroups.value.length > 0)
    const selectionIds = computed(() => {
      if (!explicitGroups.value) {
        return targetIds.value
      }
      const mapped = targetIds.value.flatMap(
        (id) => groupMap.value.get(id)?.elementIds ?? id,
      )
      return [...new Set(mapped)]
    })
    const groupLocked = computed(() =>
      groupMemberFlags(document.value, 'locked'),
    )
    const groupHidden = computed(() =>
      groupMemberFlags(document.value, 'visible'),
    )
    const isLocked = computed(
      () => (node: ElementNode) =>
        node.locked || groupLocked.value.has(node.id),
    )
    const isVisible = computed(
      () => (node: ElementNode) =>
        node.visible && !groupHidden.value.has(node.id),
    )

    const idSet = computed(() => new Set(selectionIds.value))
    const has = computed(() => {
      return function has(id: string): boolean {
        return idSet.value.has(id)
      }
    })

    const selectedGuideId = ref<null | string>(null)

    const hoverId = ref<null | string>(null)

    const renamingId = ref<null | string>(null)

    const editingId = ref<null | string>(null)

    const setHoverId = action((id: null | string): void => {
      hoverId.value = id
    }, 'setHoverId')

    const setRenamingId = action((id: null | string): void => {
      renamingId.value = id
    }, 'setRenamingId')

    const setEditingId = action((id: null | string): void => {
      editingId.value = id
    }, 'setEditingId')

    const selectedNodes = computed<ElementNode[]>(() => {
      const nodes: ElementNode[] = []
      for (const page of iterateElementContainers(document.value)) {
        for (const node of page.elements) {
          if (has.value(node.id)) {
            nodes.push(node)
          }
        }
      }
      return nodes
    })

    const primary = computed(() => selectedNodes.value[0] ?? null)
    const sameType = computed(() => {
      return (
        !explicitGroups.value &&
        selectedNodes.value.length > 0 &&
        selectedNodes.value.every((node) => node.type === primary.value?.type)
      )
    })
    const single = computed(() =>
      !explicitGroups.value && selectedNodes.value.length === 1
        ? selectedNodes.value[0]
        : null,
    )
    const isEmpty = computed(() => selectedNodes.value.length === 0)
    /** 几何操作的独立对象；组内成员只应用一次位移。 */
    const units = computed(() => {
      const byId = new Map(selectedNodes.value.map((node) => [node.id, node]))
      const covered = new Set<string>()
      const conflicted = new Set<string>()
      const result: { id: string; locked: boolean; nodes: ElementNode[] }[] = []
      for (const group of [...selectedGroups.value].sort(
        (a, b) => b.elementIds.length - a.elementIds.length,
      )) {
        const all = group.elementIds.flatMap((id) => byId.get(id) ?? [])
        const nodes = all.filter((node) => !covered.has(node.id))
        if (!nodes.length) {
          continue
        }
        for (const node of nodes) {
          covered.add(node.id)
        }
        // 旧文档可能有交叉的组；不把一组选区拆成两个不同的位移。
        if (nodes.length === all.length) {
          result.push({
            id: group.id,
            locked: nodes.some(isLocked.value),
            nodes,
          })
        } else {
          for (const node of all) {
            conflicted.add(node.id)
          }
        }
      }
      for (const node of selectedNodes.value) {
        if (!covered.has(node.id)) {
          result.push({
            id: node.id,
            locked: isLocked.value(node),
            nodes: [node],
          })
        }
      }
      return result.map((unit) =>
        unit.nodes.some((node) => conflicted.has(node.id))
          ? { ...unit, locked: true }
          : unit,
      )
    })
    const hasLocked = computed(() => units.value.some((unit) => unit.locked))
    const unlockedNodes = computed(() => {
      const movable = new Set(
        units.value
          .filter((unit) => !unit.locked)
          .flatMap((unit) => unit.nodes.map((node) => node.id)),
      )
      return selectedNodes.value.filter((node) => movable.has(node.id))
    })
    const getNodesOnPage = computed(() => {
      return function getNodesOnPage(
        pageId: string,
        options: ElementQueryOptions = {},
      ): ElementNode[] {
        const nodes =
          findElementContainer(document.value, pageId)?.elements ?? []
        return nodes.filter((node) => {
          return (
            has.value(node.id) &&
            (options.visible === undefined ||
              isVisible.value(node) === options.visible) &&
            (options.locked === undefined ||
              isLocked.value(node) === options.locked)
          )
        })
      }
    })

    const selectionBounds = computed<null | Rect>(() => {
      void elementsRevision.value
      const nodes = selectedNodes.value
      if (nodes.length === 0) {
        return null
      }
      return getLayoutBounds(nodes, elements)
    })

    /** 多选时的关键对象：对齐基准为「关键对象」时作为不动参照。 */
    const keyId = ref<null | string>(null)

    const setKeyId = action((id: null | string): void => {
      if (id !== null && !units.value.some((unit) => unit.id === id)) {
        return
      }

      keyId.value = id
    }, 'setKeyId')

    function updateTargets(ids: string[], additive: boolean): void {
      const toggled = new Set(additive ? targetIds.value : [])
      for (const id of ids) {
        if (additive && toggled.has(id)) {
          toggled.delete(id)
        } else {
          toggled.add(id)
        }
      }
      const next = additive ? [...toggled] : ids
      if (!isSameIdSequence(next, targetIds.value)) {
        targetIds.value = [...next]
      }
      if (targetIds.value.length > 0) {
        selectedGuideId.value = null
        editingId.value = null
      }
      if (keyId.value && !units.value.some((unit) => unit.id === keyId.value)) {
        keyId.value = null
      }
    }

    const selectIds = action((ids: string[], additive = false): void => {
      updateTargets(ids, additive)
    }, 'set')

    const setTargets = action((ids: string[], additive = false): void => {
      const known = new Set(
        activeContainer.value.elements.map((node) => node.id),
      )
      updateTargets(
        ids.filter((id) => known.has(id) || groupMap.value.has(id)),
        additive,
      )
    }, 'setTargets')

    // 组被解除、删除或布局校验清理后，不能留下失效的组键。
    watch(groups, (current, previous) => {
      const former = new Set(previous.map((group) => group.id))
      const present = new Set(current.map((group) => group.id))
      if (targetIds.value.some((id) => former.has(id) && !present.has(id))) {
        updateTargets(
          targetIds.value.filter((id) => !former.has(id) || present.has(id)),
          false,
        )
      }
    })

    const clearSelection = action((): void => {
      targetIds.value = []
      keyId.value = null
      selectedGuideId.value = null
    }, 'clear')

    const selectAll = action((): void => {
      const page = activeContainer.value
      if (!page) {
        return
      }
      keyId.value = null
      targetIds.value = page.elements
        .filter((node) => isVisible.value(node) && !isLocked.value(node))
        .map((node) => node.id)
    }, 'all')

    const selectedGuide = computed(() => {
      const id = selectedGuideId.value
      return id ? deps.guide.find(id) : null
    })

    const selectGuide = action((guideId: null | string): void => {
      selectedGuideId.value = guideId
      if (guideId) {
        targetIds.value = []
        editingId.value = null
        keyId.value = null
      }
    }, 'selectGuide')

    watch(selectionIds, (ids) => {
      if (ids.length > 0) {
        selectedGuideId.value = null
      }
    })

    watch(
      selectedGuide,
      (value) => {
        if (selectedGuideId.value && !value) {
          selectedGuideId.value = null
        }
      },
      { flush: 'sync' },
    )
    function reset(): void {
      clearSelection()
      hoverId.value = null
      editingId.value = null
      renamingId.value = null
    }

    return {
      all: selectAll,
      bounds: selectionBounds,
      clear: clearSelection,
      editingId,
      getNodesOnPage,
      groups: selectedGroups,
      has,
      hasLocked,
      hoverId,
      ids: selectionIds,
      isEmpty,
      isLocked,
      isVisible,
      keyId,
      layerGroups: groups,
      nodes: selectedNodes,
      primary,
      renamingId,
      reset,
      sameType,
      selectedGuide,
      selectedGuideId,
      selectGuide,
      set: selectIds,
      setEditingId,
      setHoverId,
      setKeyId,
      setRenamingId,
      setTargets,
      single,
      targetIds: computed(() => targetIds.value),
      targetSet,
      units,
      unlockedNodes,
    }
  })()
}
