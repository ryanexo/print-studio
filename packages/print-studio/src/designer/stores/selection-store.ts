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

    const selectionIds = ref<string[]>([])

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
        selectedNodes.value.length > 0 &&
        selectedNodes.value.every((node) => node.type === primary.value?.type)
      )
    })
    const single = computed(() =>
      selectedNodes.value.length === 1 ? selectedNodes.value[0] : null,
    )
    const isEmpty = computed(() => selectedNodes.value.length === 0)
    const hasLocked = computed(() =>
      selectedNodes.value.some((node) => node.locked),
    )
    const unlockedNodes = computed(() =>
      selectedNodes.value.filter((node) => !node.locked),
    )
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
              node.visible === options.visible) &&
            (options.locked === undefined || node.locked === options.locked)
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
      if (id !== null && !has.value(id)) {
        return
      }

      keyId.value = id
    }, 'setKeyId')

    const selectIds = action((ids: string[], additive = false): void => {
      // 内容相同则跳过写入：框选 / 拖拽等高频交互会反复传入相同选区，
      // 避免无效引用变化触发 idSet、selectedNodes 等派生状态全量重算
      if (additive) {
        const toggled = new Set(selectionIds.value)
        for (const id of ids) {
          if (toggled.has(id)) {
            toggled.delete(id)
          } else {
            toggled.add(id)
          }
        }
        const merged = [...toggled]
        if (!isSameIdSequence(merged, selectionIds.value)) {
          selectionIds.value = merged
        }
      } else if (!isSameIdSequence(ids, selectionIds.value)) {
        selectionIds.value = [...ids]
      }

      if (selectionIds.value.length > 0) {
        selectedGuideId.value = null
        editingId.value = null
      }
      // 关键对象随选区更新：仍被选中则保留，否则清除。
      if (keyId.value && !selectionIds.value.includes(keyId.value)) {
        keyId.value = null
      }
    }, 'set')

    const clearSelection = action((): void => {
      selectionIds.value = []
      keyId.value = null
      selectedGuideId.value = null
    }, 'clear')

    const selectAll = action((): void => {
      const page = activeContainer.value
      if (!page) {
        return
      }
      keyId.value = null
      selectionIds.value = page.elements
        .filter((node) => node.visible && !node.locked)
        .map((node) => node.id)
    }, 'all')

    const selectedGuide = computed(() => {
      const id = selectedGuideId.value
      return id ? deps.guide.find(id) : null
    })

    const selectGuide = action((guideId: null | string): void => {
      selectedGuideId.value = guideId
      if (guideId) {
        selectionIds.value = []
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
      has,
      hasLocked,
      hoverId,
      ids: selectionIds,
      isEmpty,
      keyId,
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
      single,
      unlockedNodes,
    }
  })()
}
