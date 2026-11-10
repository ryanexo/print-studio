import { defineStore } from 'pinia'
import { computed, ref, toRefs } from 'vue'

import type { ElementRegistry } from '@/core/element-registry'
import type { NodeGeometry, Point } from '@/core/geometry'
import type { ElementLayoutPatch, ElementNode, PageNode } from '@/core/types'

import {
  applyMeasureSize,
  cloneElement,
  createElement,
  createId,
  findElement,
  findElementContainer,
  iterateElementContainers,
} from '@/core/document-model'
import { elementRegistry } from '@/core/element-registry'
import {
  constrainElementSize,
  getElementMinSize,
} from '@/core/element-transform'
import { pruneFollowBlocks } from '@/core/follow-block'
import { rotatedAabb, translateNodePatch, unionRects } from '@/core/geometry'
import {
  captureLayoutReferences,
  copyLayoutReferences,
} from '@/core/layout-references'
import {
  assertPageExtensionReferences,
  assertRequiredElementMutation,
  copyPageExtensions,
  prunePageExtensions,
  reconcilePageExtensions,
  resolvePageExtensionNode,
} from '@/core/page-extensions'
import { clamp, round } from '@/core/units'
import { trans } from '@/locales/runtime'

import type { createDocumentStore } from './document-store'
import type { createHistoryStore } from './history-store'
import type { createLayoutStore } from './layout-store'
import type { createScopeStore } from './scope-store'
import type { createSelectionStore } from './selection-store'
import type { AlignMode, ElementQueryOptions, MutationOptions } from './types'
import type { createUiStore } from './ui-store'

export function createElementStore(deps: {
  document: Pick<ReturnType<typeof createDocumentStore>, 'data'>
  elements?: ElementRegistry
  history: Pick<ReturnType<typeof createHistoryStore>, 'commit'>
  layout: Pick<ReturnType<typeof createLayoutStore>, 'apply'>
  scope: Pick<ReturnType<typeof createScopeStore>, 'active'>
  selection: Pick<
    ReturnType<typeof createSelectionStore>,
    'ids' | 'nodes' | 'set' | 'setEditingId' | 'unlockedNodes'
  >
  ui: Pick<ReturnType<typeof createUiStore>, 'toast'>
}) {
  const elements = deps.elements ?? elementRegistry
  return defineStore('editor-element', ({ action }) => {
    const { data: document } = toRefs(deps.document)
    const { active: targetContainer } = toRefs(deps.scope)
    const pushHistory = deps.history.commit
    const { ids: selectionIds, nodes: selectedNodes } = toRefs(deps.selection)
    const toast = deps.ui.toast

    /** 容器统一解析：文档页面优先，其次页面模板容器 */
    function getContainer(containerId: string): PageNode | undefined {
      return findElementContainer(document.value, containerId)
    }

    const draftElement = ref<ElementNode | null>(null)

    const draftPageId = ref('')

    function setDraft(node: ElementNode, pageId: string): void {
      Object.assign(
        node,
        constrainElementSize(node, { width: node.width }, elements),
      )
      draftElement.value = node
      draftPageId.value = pageId
    }

    function updateDraft(patch: Partial<ElementNode>): void {
      if (draftElement.value) {
        Object.assign(
          draftElement.value,
          constrainElementSize(draftElement.value, patch, elements),
        )
      }
    }

    const cancelDraft = action((): void => {
      draftElement.value = null
      draftPageId.value = ''
    }, 'cancelDraft')

    function getNodeById(
      id: string,
    ): null | { index: number; node: ElementNode; page: PageNode } {
      return findElement(document.value, id)
    }

    function getNode(id: string): ElementNode | undefined {
      return getNodeById(id)?.node
    }

    function getMany(ids: string[]): ElementNode[] {
      return ids
        .map((id) => getNode(id))
        .filter((node): node is ElementNode => node !== undefined)
    }

    function getByPage(
      pageId: string,
      options: ElementQueryOptions = {},
    ): ElementNode[] {
      const nodes = getContainer(pageId)?.elements ?? []
      return nodes.filter((node) => {
        return (
          (options.visible === undefined || node.visible === options.visible) &&
          (options.locked === undefined || node.locked === options.locked)
        )
      })
    }

    const addElement = action(
      (
        type: string,
        overrides: Partial<ElementNode> = {},
        pageId?: string,
      ): ElementNode | null => {
        const page = pageId ? getContainer(pageId) : targetContainer.value
        if (!page) {
          return null
        }
        const node = createElement(type, overrides, elements)
        page.elements.push(node)
        reconcilePageExtensions(document.value, node, elements)
        pushHistory()
        return node
      },
      'add',
    )

    const commitDraft = action((anchor?: Point): ElementNode | null => {
      const draft = draftElement.value
      if (!draft || !draftPageId.value) {
        draftElement.value = null
        draftPageId.value = ''
        return null
      }
      const page = getContainer(draftPageId.value)
      draftElement.value = null
      draftPageId.value = ''
      if (!page) {
        return null
      }

      if (!elements.get(draft.type)?.pointBased) {
        const minimum = getElementMinSize(draft, elements)
        const width = round(Math.max(draft.width, minimum.width))
        const height = round(Math.max(draft.height, minimum.height))

        // Reverse drawing keeps the starting edge fixed when the draft grows.
        if (anchor && width > draft.width && draft.x < round(anchor.x)) {
          draft.x = round(anchor.x - width)
        }
        if (anchor && height > draft.height && draft.y < round(anchor.y)) {
          draft.y = round(anchor.y - height)
        }
        draft.width = width
        draft.height = height
      }

      page.elements.push(draft)
      reconcilePageExtensions(document.value, draft, elements)
      deps.selection.set([draft.id])
      pushHistory()
      return draft
    }, 'commitDraft')

    function applyNodePatch(id: string, patch: Partial<ElementNode>): boolean {
      const found = getNodeById(id)
      if (!found || found.node.locked) {
        return false
      }
      assertRequiredElementMutation(document.value, found.node, patch)
      const candidate = { ...found.node, ...patch }
      const resolved = resolvePageExtensionNode(
        document.value,
        candidate,
        elements,
      )
      if (resolved !== candidate) {
        patch = { ...patch, bindings: resolved.bindings, props: resolved.props }
      }
      assertPageExtensionReferences(
        document.value,
        { ...found.node, ...patch },
        elements,
      )
      Object.assign(
        found.node,
        constrainElementSize(found.node, patch, elements),
      )
      if ('props' in patch || 'type' in patch || 'bindings' in patch) {
        reconcilePageExtensions(document.value, found.node, elements)
        prunePageExtensions(document.value, elements)
      }
      if ('props' in patch) {
        applyMeasureSize(found.node, elements.get(found.node.type))
      }
      return true
    }

    function isPositionPatch(patch: Partial<ElementNode>): boolean {
      return patch.y !== undefined && !isShapePatch(patch)
    }

    function isShapePatch(patch: Partial<ElementNode>): boolean {
      return (
        patch.rotation !== undefined ||
        patch.width !== undefined ||
        patch.height !== undefined
      )
    }

    const updateMany = action(
      (
        patches: ElementLayoutPatch[],
        options: MutationOptions = {},
        baseline: { geometry: NodeGeometry; id: string }[] = [],
      ): ElementLayoutPatch[] => {
        for (const { id, patch } of patches) {
          const node = getNode(id)
          if (node) {
            assertRequiredElementMutation(document.value, node, patch)
            assertPageExtensionReferences(
              document.value,
              resolvePageExtensionNode(
                document.value,
                { ...node, ...patch },
                elements,
              ),
              elements,
            )
          }
        }
        for (const { geometry, id } of baseline) {
          const node = getNode(id)
          if (node) {
            Object.assign(node, geometry)
          }
        }

        const movedElementIds: string[] = []
        const reshapedElementIds: string[] = []
        for (const { id, patch } of patches) {
          if (!applyNodePatch(id, patch)) {
            continue
          }

          if (isPositionPatch(patch)) {
            movedElementIds.push(id)
          } else if (isShapePatch(patch)) {
            reshapedElementIds.push(id)
          }
        }

        const layoutPatches = deps.layout.apply(
          movedElementIds,
          reshapedElementIds,
        )
        if (!options.transient) {
          pushHistory()
        }
        return layoutPatches
      },
      'updateMany',
    )

    const updateNode = action(
      (
        id: string,
        patch: Partial<ElementNode>,
        options: MutationOptions = {},
      ): void => {
        if (!applyNodePatch(id, patch)) {
          return
        }
        deps.layout.apply(
          isPositionPatch(patch) ? [id] : [],
          isShapePatch(patch) ? [id] : [],
        )
        if (!options.transient) {
          pushHistory()
        }
      },
      'update',
    )

    const updateProps = action(
      (
        id: string,
        patch: Record<string, unknown>,
        options: MutationOptions = {},
      ): void => {
        const found = getNodeById(id)
        if (!found || found.node.locked) {
          return
        }
        const candidate = resolvePageExtensionNode(
          document.value,
          {
            ...found.node,
            props: { ...found.node.props, ...patch },
          },
          elements,
        )
        assertPageExtensionReferences(document.value, candidate, elements)
        found.node.props = candidate.props
        reconcilePageExtensions(document.value, found.node, elements)
        prunePageExtensions(document.value, elements)
        applyMeasureSize(found.node, elements.get(found.node.type))
        deps.layout.apply()
        if (!options.transient) {
          pushHistory()
        }
      },
      'updateProps',
    )

    const removeIds = action((ids: string[]): void => {
      if (ids.length === 0) {
        return
      }
      for (const id of ids) {
        const node = getNode(id)
        if (node) {
          assertRequiredElementMutation(document.value, node)
        }
      }
      const idSet = new Set(ids)
      for (const page of iterateElementContainers(document.value)) {
        page.elements = page.elements.filter((node) => !idSet.has(node.id))
      }
      prunePageExtensions(document.value)
      // 从循环区块中剔除被删元素，区块成员为空时一并移除
      if (document.value.repeatGroups?.length) {
        document.value.repeatGroups = document.value.repeatGroups
          .map((group) => {
            return {
              ...group,
              elementIds: group.elementIds.filter((id) => !idSet.has(id)),
            }
          })
          .filter((group) => group.elementIds.length > 0)
      }
      deps.selection.set(selectionIds.value.filter((id) => !idSet.has(id)))
      pruneFollowBlocks(document.value)
      deps.selection.setEditingId(null)
      pushHistory()
    }, 'removeIds')

    const removeSelection = action((): void => {
      removeIds(
        selectionIds.value.filter((id) => {
          const found = getNodeById(id)
          return found ? !found.node.locked : false
        }),
      )
    }, 'removeSelected')

    const duplicateNodes = action((ids: string[]): void => {
      const references = captureLayoutReferences(document.value, ids)
      const created: string[] = []
      const mappings = new Map<string, Map<string, string>>()
      for (const id of ids) {
        const found = getNodeById(id)
        if (!found) {
          continue
        }
        const clone = cloneElement(found.node)
        clone.id = createId('el')
        clone.name = trans('designer.elementStore.duplicateName', {
          elementName: found.node.name,
        })
        Object.assign(clone, translateNodePatch(clone, 3, 3))
        copyPageExtensions(document.value, found.node, clone, elements)
        found.page.elements.push(clone)
        const mapping = mappings.get(found.page.id) ?? new Map<string, string>()
        mapping.set(id, clone.id)
        mappings.set(found.page.id, mapping)
        created.push(clone.id)
      }
      if (created.length > 0) {
        for (const [pageId, mapping] of mappings) {
          copyLayoutReferences(
            document.value,
            {
              followBlocks: references.followBlocks.filter(
                (block) => block.pageId === pageId,
              ),
              repeatGroups: references.repeatGroups.filter(
                (group) => group.pageId === pageId,
              ),
            },
            mapping,
            pageId,
            createId,
          )
        }
        deps.selection.set(created)
        pushHistory()
      }
    }, 'duplicate')

    const nudgeSelection = action((dx: number, dy: number): void => {
      const nodes = deps.selection.unlockedNodes
      if (nodes.length === 0) {
        return
      }
      for (const node of nodes) {
        // translateNodePatch：点驱动元素（线）连带平移顶点
        Object.assign(node, translateNodePatch(node, dx, dy))
      }
      deps.layout.apply(dy === 0 ? [] : nodes.map((node) => node.id))
      // 同一选区的连按合并为一步历史，避免灌满撤销栈
      pushHistory({
        coalesce: `nudge:${nodes.map((node) => node.id).join(',')}`,
      })
    }, 'nudge')

    const moveElementByDisplayIndex = action(
      (pageId: string, nodeId: string, targetDisplayIndex: number): void => {
        const page = getContainer(pageId)
        if (!page) {
          return
        }
        const fromElementsIndex = page.elements.findIndex(
          (node) => node.id === nodeId,
        )
        if (fromElementsIndex < 0) {
          return
        }
        const display = [...page.elements].reverse()
        const fromDisplay = display.findIndex((node) => node.id === nodeId)
        const [node] = display.splice(fromDisplay, 1)
        let insertAt = targetDisplayIndex
        if (fromDisplay < insertAt) {
          insertAt -= 1
        }
        display.splice(clamp(insertAt, 0, display.length), 0, node)
        page.elements = display.reverse()
        pushHistory()
      },
      'moveByDisplayIndex',
    )

    const reorderSelection = action((offset: number): void => {
      const first = selectedNodes.value[0]
      const found = first ? getNodeById(first.id) : null
      if (!found) {
        return
      }
      for (const node of [...selectedNodes.value].reverse()) {
        const location = getNodeById(node.id)
        if (!location) {
          continue
        }
        const target = clamp(
          location.index + offset,
          0,
          location.page.elements.length - 1,
        )
        moveElementToSilent(location.page.id, node.id, target)
      }
      pushHistory()
    }, 'reorder')

    const sendSelectionTo = action((edge: 'back' | 'front'): void => {
      const found = selectedNodes.value[0]
        ? getNodeById(selectedNodes.value[0].id)
        : null
      if (!found) {
        return
      }
      const ordered =
        edge === 'front'
          ? [...selectedNodes.value].reverse()
          : [...selectedNodes.value]
      for (const node of ordered) {
        const location = getNodeById(node.id)
        if (!location) {
          continue
        }
        moveElementToSilent(
          location.page.id,
          node.id,
          edge === 'front' ? location.page.elements.length - 1 : 0,
        )
      }
      pushHistory()
    }, 'sendTo')

    function moveElementToSilent(
      pageId: string,
      nodeId: string,
      toIndex: number,
    ): void {
      const page = getContainer(pageId)
      if (!page) {
        return
      }
      const from = page.elements.findIndex((node) => node.id === nodeId)
      if (from < 0) {
        return
      }
      const [node] = page.elements.splice(from, 1)
      page.elements.splice(clamp(toIndex, 0, page.elements.length), 0, node)
    }

    const toggleNodeFlag = action(
      (id: string, flag: 'locked' | 'visible'): void => {
        const found = getNodeById(id)
        if (!found) {
          return
        }
        // 锁定仅约束画布交互（移动 / 缩放等按 locked 过滤），不影响选中状态：
        // 图层面板与选区展示均允许锁定元素保持选中
        if (flag === 'visible') {
          assertRequiredElementMutation(document.value, found.node, {
            visible: !found.node.visible,
          })
        }
        found.node[flag] = !found.node[flag]
        pushHistory()
      },
      'toggleFlag',
    )

    const renameElement = action((id: string, name: string): void => {
      const found = getNodeById(id)
      if (!found || !name.trim()) {
        return
      }
      found.node.name = name.trim()
      pushHistory()
    }, 'rename')

    const alignSelection = action((mode: AlignMode): void => {
      const nodes = deps.selection.unlockedNodes
      if (nodes.length === 0) {
        return
      }
      const page = getNodeById(nodes[0].id)?.page
      if (!page) {
        return
      }
      const bounds = unionRects(
        nodes.map((node) =>
          rotatedAabb(
            { height: node.height, width: node.width, x: node.x, y: node.y },
            node.rotation,
          ),
        ),
      )
      if (!bounds) {
        return
      }
      const usePage = nodes.length === 1
      const targetLeft = usePage ? 0 : bounds.x
      const targetRight = usePage ? page.width : bounds.x + bounds.width
      const targetTop = usePage ? 0 : bounds.y
      const targetBottom = usePage ? page.height : bounds.y + bounds.height

      for (const node of nodes) {
        const aabb = rotatedAabb(
          { height: node.height, width: node.width, x: node.x, y: node.y },
          node.rotation,
        )
        // 平移量入补丁助手：点驱动元素（线）连带平移顶点
        if (mode === 'left') {
          Object.assign(node, translateNodePatch(node, targetLeft - aabb.x, 0))
        } else if (mode === 'hcenter') {
          Object.assign(
            node,
            translateNodePatch(
              node,
              (targetLeft + targetRight) / 2 - (aabb.x + aabb.width / 2),
              0,
            ),
          )
        } else if (mode === 'right') {
          Object.assign(
            node,
            translateNodePatch(node, targetRight - (aabb.x + aabb.width), 0),
          )
        } else if (mode === 'top') {
          Object.assign(node, translateNodePatch(node, 0, targetTop - aabb.y))
        } else if (mode === 'vcenter') {
          Object.assign(
            node,
            translateNodePatch(
              node,
              0,
              (targetTop + targetBottom) / 2 - (aabb.y + aabb.height / 2),
            ),
          )
        } else if (mode === 'bottom') {
          Object.assign(
            node,
            translateNodePatch(node, 0, targetBottom - (aabb.y + aabb.height)),
          )
        }
      }
      deps.layout.apply(
        ['bottom', 'top', 'vcenter'].includes(mode)
          ? nodes.map((node) => node.id)
          : [],
      )
      pushHistory()
    }, 'align')

    const distributeSelection = action((axis: 'h' | 'v'): void => {
      const nodes = deps.selection.unlockedNodes
      if (nodes.length < 3) {
        toast(trans('designer.elementStore.insufficientDistributionSelection'))
        return
      }
      const page = getNodeById(nodes[0].id)?.page
      if (!page) {
        return
      }
      const boxes = nodes.map((node) => {
        return {
          aabb: rotatedAabb(
            { height: node.height, width: node.width, x: node.x, y: node.y },
            node.rotation,
          ),
          node,
        }
      })
      const key = axis === 'h' ? 'x' : 'y'
      boxes.sort((a, b) => a.aabb[key] - b.aabb[key])
      const first = boxes[0]
      const last = boxes[boxes.length - 1]
      const firstCenter =
        axis === 'h'
          ? first.aabb.x + first.aabb.width / 2
          : first.aabb.y + first.aabb.height / 2
      const lastCenter =
        axis === 'h'
          ? last.aabb.x + last.aabb.width / 2
          : last.aabb.y + last.aabb.height / 2
      const step = (lastCenter - firstCenter) / (boxes.length - 1)
      for (const [index, box] of boxes.entries()) {
        if (index === 0 || index === boxes.length - 1) {
          continue
        }
        const targetCenter = firstCenter + step * index
        // 平移量入补丁助手：点驱动元素（线）连带平移顶点
        if (axis === 'h') {
          Object.assign(
            box.node,
            translateNodePatch(
              box.node,
              targetCenter - (box.aabb.x + box.aabb.width / 2),
              0,
            ),
          )
        } else {
          Object.assign(
            box.node,
            translateNodePatch(
              box.node,
              0,
              targetCenter - (box.aabb.y + box.aabb.height / 2),
            ),
          )
        }
      }
      deps.layout.apply(
        axis === 'v' ? boxes.slice(1, -1).map(({ node }) => node.id) : [],
      )
      pushHistory()
    }, 'distribute')
    return {
      add: addElement,
      align: alignSelection,
      cancelDraft,
      commitDraft,
      distribute: distributeSelection,
      draftElement,
      draftPageId,
      duplicate: duplicateNodes,
      find: computed(() => getNodeById),
      get: computed(() => getNode),
      getByPage: computed(() => getByPage),
      getMany: computed(() => getMany),
      moveByDisplayIndex: moveElementByDisplayIndex,
      nudge: nudgeSelection,
      removeIds,
      removeSelected: removeSelection,
      rename: renameElement,
      reorder: reorderSelection,
      sendTo: sendSelectionTo,
      setDraft,
      toggleFlag: toggleNodeFlag,
      update: updateNode,
      updateDraft,
      updateMany,
      updateProps,
    }
  })()
}
