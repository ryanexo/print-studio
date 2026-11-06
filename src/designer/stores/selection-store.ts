import { defineStore } from 'pinia'
import { computed, ref, toRefs, watch } from 'vue'

import type { Rect } from '@/core/geometry'
import type { ElementNode, PageNode } from '@/core/types'

import {
  findElementContainer,
  iterateElementContainers,
} from '@/core/document-model'
import { rotatedAabb, unionRects } from '@/core/geometry'

import type { createDocumentStore } from './document-store'
import type { createGuideStore } from './guide-store'
import type { createPageStore } from './page-store'
import type { createTemplateStore } from './template-store'
import type { ElementQueryOptions } from './types'

export function createSelectionStore(deps: {
  document: Pick<ReturnType<typeof createDocumentStore>, 'data'>
  guide: Pick<ReturnType<typeof createGuideStore>, 'find'>
  page: Pick<ReturnType<typeof createPageStore>, 'active' | 'get'>
  template: Pick<ReturnType<typeof createTemplateStore>, 'editingPage'>
}) {
  return defineStore('editor-selection', ({ action }) => {
    const { data: document } = toRefs(deps.document)
    const { active: activePage } = toRefs(deps.page)
    const { editingPage: templateEditingPage } = toRefs(deps.template)

    /** 全选等"当前容器"语义：模板编辑态指向模板容器，否则为活动页 */
    const activeContainer = computed<PageNode | undefined>(() => {
      return templateEditingPage.value ?? activePage.value
    })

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

    const setHoverId = action(function setHoverId(id: null | string): void {
      hoverId.value = id
    }, 'setHoverId')

    const setRenamingId = action(function setRenamingId(
      id: null | string,
    ): void {
      renamingId.value = id
    }, 'setRenamingId')

    const setEditingId = action(function setEditingId(id: null | string): void {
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
      const nodes = selectedNodes.value
      if (nodes.length === 0) {
        return null
      }
      return unionRects(
        nodes.map((node) =>
          rotatedAabb(
            { height: node.height, width: node.width, x: node.x, y: node.y },
            node.rotation,
          ),
        ),
      )
    })

    const selectIds = action(function selectIds(
      ids: string[],
      additive = false,
    ): void {
      if (additive) {
        const set = new Set(selectionIds.value)
        for (const id of ids) {
          if (set.has(id)) {
            set.delete(id)
          } else {
            set.add(id)
          }
        }
        selectionIds.value = [...set]
      } else {
        selectionIds.value = [...ids]
      }
      if (selectionIds.value.length > 0) {
        selectedGuideId.value = null
        editingId.value = null
      }
    }, 'set')

    const clearSelection = action(function clearSelection(): void {
      selectionIds.value = []
      selectedGuideId.value = null
    }, 'clear')

    const selectAll = action(function selectAll(): void {
      const page = activeContainer.value
      if (!page) {
        return
      }
      selectionIds.value = page.elements
        .filter((node) => node.visible && !node.locked)
        .map((node) => node.id)
    }, 'all')

    const selectedGuide = computed(() => {
      const id = selectedGuideId.value
      return id ? deps.guide.find(id) : null
    })

    const selectGuide = action(function selectGuide(
      guideId: null | string,
    ): void {
      selectedGuideId.value = guideId
      if (guideId) {
        selectionIds.value = []
        editingId.value = null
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
      nodes: selectedNodes,
      primary,
      renamingId,
      reset,
      selectedGuide,
      selectedGuideId,
      selectGuide,
      set: selectIds,
      setEditingId,
      setHoverId,
      setRenamingId,
      single,
      unlockedNodes,
    }
  })()
}
