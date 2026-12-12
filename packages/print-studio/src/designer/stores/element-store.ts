import { cloneDeep } from 'es-toolkit'
import { defineStore } from 'pinia'
import { computed, reactive, ref, toRefs } from 'vue'

import type {
  AlignAxis,
  AlignItem,
  AlignMode,
  AlignOffsets,
  AlignOptions,
  DistributeSpacingOptions,
  SpacingDirection,
} from '../../core/align'
import type {
  GroupMovePlacement,
  GroupReorderMode,
  GroupTreeKey,
  GroupTreeNode,
} from '../../core/element-group'
import type { ElementRegistry } from '../../core/element-registry'
import type { NodeGeometry, Point, Rect } from '../../core/geometry'
import type {
  ElementLayoutPatch,
  ElementNode,
  PageNode,
} from '../../core/types'
import type { createDocumentStore } from './document-store'
import type { createHistoryStore } from './history-store'
import type { createLayoutStore } from './layout-store'
import type { createScopeStore } from './scope-store'
import type { createSelectionStore } from './selection-store'
import type { ElementQueryOptions, MutationOptions } from './types'
import type { createUiStore } from './ui-store'

import {
  alignModeAxis,
  computeAlignOffsets,
  computeDistributeOffsets,
  computeDistributeSpacingOffsets,
  spacingDirectionAxis,
} from '../../core/align'
import {
  applyMeasureSize,
  cloneElement,
  createElement,
  createId,
  findElement,
  findElementContainer,
  iterateElementContainers,
} from '../../core/document-model'
import {
  applyGroupTree,
  buildGroupTree,
  flattenGroupTree,
  moveTreeNodes,
  pruneElementGroups,
  reorderTreeUnits,
} from '../../core/element-group'
import { elementRegistry } from '../../core/element-registry'
import {
  constrainElementSize,
  getElementMinSize,
} from '../../core/element-transform'
import { pruneFollowBlocks } from '../../core/follow-block'
import { translateNodePatch } from '../../core/geometry'
import {
  getLayerGroups,
  hasPartialGroupOverlap,
  layerGroupKey,
  remapLayerSelection,
} from '../../core/layer-groups'
import { getLayoutBounds } from '../../core/layout-bounds'
import {
  captureLayoutReferences,
  copyLayoutReferences,
} from '../../core/layout-references'
import {
  assertPageExtensionReferences,
  assertRequiredElementMutation,
  copyPageExtensions,
  prunePageExtensions,
  reconcilePageExtensions,
  resolvePageExtensionNode,
} from '../../core/page-extensions'
import { clamp, round } from '../../core/units'
import { trans } from '../../locales/runtime'
import {
  buildLayerTree,
  collectLayerTreeMembership,
  reorderLayerElements,
} from './build-layer-tree'

/**
 * 元素领域 store：元素（ElementNode）的增删改查、对齐与分布。
 *
 * 职责与语义：
 * - 查询（`get` / `find` / `getMany` / `getByPage`）返回当前模型引用，
 *   单项缺失返回 `undefined`，集合缺失返回空数组，批量查询按输入 id
 *   顺序保留并跳过缺失项；
 * - `add` / `commitDraft` 返回文档中的响应式元素引用，可直接继续修改；
 * - 写操作（`update` / `updateMany` / `updateProps` / `removeIds` 等）提交
 *   历史；拖拽、连续输入等中间态传 `{ transient: true }`，完成后统一
 *   `store.history.commit()`；
 * - `align` / `distribute` / `distributeSpacing` 作用于当前选区内未锁定
 *   元素，目标为页面时以页面边界为参照；
 * - 草稿（`setDraft` / `commitDraft` / `cancelDraft`）与工具默认属性
 *   （`toolProps`）服务创建工具的拖拽画制流程。
 *
 * 经 `store.element.*` 命名空间访问：
 *
 * @example
 * ```ts
 * const editor = useEditorStore()
 * const node = editor.element.add('text', { x: 10, y: 10 })
 * editor.element.updateProps(node.id, { content: 'Hello' })
 * editor.element.align('left')
 * ```
 */
export function createElementStore(deps: {
  document: Pick<ReturnType<typeof createDocumentStore>, 'data'>
  elements?: ElementRegistry
  history: Pick<ReturnType<typeof createHistoryStore>, 'commit'>
  layout: Pick<ReturnType<typeof createLayoutStore>, 'apply'>
  scope: Pick<ReturnType<typeof createScopeStore>, 'active'>
  selection: Pick<
    ReturnType<typeof createSelectionStore>,
    | 'groups'
    | 'isLocked'
    | 'isVisible'
    | 'nodes'
    | 'set'
    | 'setEditingId'
    | 'setTargets'
    | 'targetIds'
    | 'units'
    | 'unlockedNodes'
  >
  ui: Pick<ReturnType<typeof createUiStore>, 'toast'>
}) {
  const elements = deps.elements ?? elementRegistry
  return defineStore('editor-element', ({ action }) => {
    const { data: document } = toRefs(deps.document)
    const { active: targetContainer } = toRefs(deps.scope)
    const pushHistory = deps.history.commit
    const { nodes: selectedNodes } = toRefs(deps.selection)
    const toast = deps.ui.toast

    /** 容器统一解析：文档页面优先，其次页面模板容器 */
    function getContainer(containerId: string): PageNode | undefined {
      return findElementContainer(document.value, containerId)
    }

    const draftElement = ref<ElementNode | null>(null)

    const draftPageId = ref('')

    /** 创建工具的会话默认属性，不写入文档或历史。 */
    const toolProps = ref<Record<string, Record<string, unknown>>>({})

    function getToolProps(type: string): Record<string, unknown> {
      const definition = elements.get(type)
      const props = cloneDeep({
        ...definition?.createProps(),
        ...toolProps.value[type],
      })

      return definition?.normalizeProps?.(props) ?? props
    }

    function updateToolProps(
      type: string,
      patch: Record<string, unknown>,
    ): void {
      toolProps.value[type] = { ...toolProps.value[type], ...cloneDeep(patch) }

      const draft = draftElement.value
      if (draft?.type === type) {
        const props = { ...draft.props, ...cloneDeep(patch) }
        updateDraft({
          props: elements.get(type)?.normalizeProps?.(props) ?? props,
        })
      }
    }

    function createToolElement(type: string): ElementNode {
      return createElement(
        type,
        {
          props: getToolProps(type),
        },
        elements,
      )
    }

    function setDraft(node: ElementNode, pageId: string): void {
      Object.assign(
        node,
        constrainElementSize(node, { width: node.width }, elements, {
          enforceMinimum: false,
        }),
      )
      draftElement.value = node
      draftPageId.value = pageId
    }

    function updateDraft(patch: Partial<ElementNode>): void {
      if (draftElement.value) {
        Object.assign(
          draftElement.value,
          constrainElementSize(draftElement.value, patch, elements, {
            enforceMinimum: false,
          }),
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
          (options.visible === undefined ||
            deps.selection.isVisible(node) === options.visible) &&
          (options.locked === undefined ||
            deps.selection.isLocked(node) === options.locked)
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
        return reactive(node)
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
      if (!found || deps.selection.isLocked(found.node)) {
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
        if (!found || deps.selection.isLocked(found.node)) {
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

    const removeIds = action(
      (ids: string[], options: MutationOptions = {}): void => {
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
        const selectedGroups = new Set(
          deps.selection.groups.map((group) => group.id),
        )
        for (const page of iterateElementContainers(document.value)) {
          page.elements = page.elements.filter((node) => !idSet.has(node.id))
        }
        prunePageExtensions(document.value)
        pruneElementGroups(document.value)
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
        pruneFollowBlocks(document.value)
        const remainingGroups = new Set(
          deps.selection.groups.map((group) => group.id),
        )
        deps.selection.set(
          deps.selection.targetIds.filter((id) =>
            selectedGroups.has(id) ? remainingGroups.has(id) : !idSet.has(id),
          ),
        )
        deps.selection.setEditingId(null)
        if (!options.transient) {
          pushHistory()
        }
      },
      'removeIds',
    )

    const removeSelection = action((): void => {
      removeIds(deps.selection.unlockedNodes.map((node) => node.id))
    }, 'removeSelected')

    const duplicateNodes = action(
      (
        ids: string[],
        offset = 3,
        options: MutationOptions = {},
        targetIds: string[] = deps.selection.targetIds,
      ): string[] => {
        const references = captureLayoutReferences(document.value, ids)
        const created: string[] = []
        const mappings = new Map<string, Map<string, string>>()
        const copiedTargets = new Map<string, string>()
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
          Object.assign(clone, translateNodePatch(clone, offset, offset))
          copyPageExtensions(document.value, found.node, clone, elements)
          found.page.elements.push(clone)
          const mapping =
            mappings.get(found.page.id) ?? new Map<string, string>()
          mapping.set(id, clone.id)
          mappings.set(found.page.id, mapping)
          created.push(clone.id)
        }
        if (created.length > 0) {
          for (const [pageId, mapping] of mappings) {
            const copiedGroups = copyLayoutReferences(
              document.value,
              {
                elementGroups: references.elementGroups.filter(
                  (group) => group.pageId === pageId,
                ),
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
              {
                keepExternalTargets: targetIds.some((id) => !ids.includes(id)),
              },
            )
            for (const [id, copy] of copiedGroups) {
              copiedTargets.set(id, copy)
            }
          }
          if (targetIds.some((id) => copiedTargets.has(id))) {
            if (!options.transient) {
              deps.layout.apply(created)
            }
            deps.selection.setTargets(
              remapLayerSelection(
                targetIds,
                created,
                copiedTargets,
                getLayerGroups(document.value, targetContainer.value.id),
              ),
            )
          } else {
            deps.selection.set(created)
          }
          if (!options.transient) {
            pushHistory()
          }
        }
        return created
      },
      'duplicate',
    )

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

    /** 在容器的分组树上执行变更并写回：元素顺序与元素组成员关系同步更新 */
    function mutateGroupTree(
      container: PageNode,
      mutate: (tree: GroupTreeNode[]) => boolean,
    ): boolean {
      const tree = buildGroupTree(container, document.value.elementGroups ?? [])
      if (!mutate(tree)) {
        return false
      }
      applyGroupTree(document.value, container, tree)
      return true
    }

    const moveElementByDisplayIndex = action(
      (pageId: string, nodeId: string, targetDisplayIndex: number): void => {
        const page = getContainer(pageId)
        if (!page || !page.elements.some((node) => node.id === nodeId)) {
          return
        }
        const display = [...page.elements].reverse()
        const targetIndex = clamp(targetDisplayIndex, 0, display.length)
        const above = targetIndex < display.length
        const anchorNode = above
          ? display[targetIndex]
          : display[display.length - 1]
        if (anchorNode.id !== nodeId) {
          mutateGroupTree(page, (tree) => {
            return moveTreeNodes(
              tree,
              [{ id: nodeId, kind: 'element' }],
              { id: anchorNode.id, kind: 'element' },
              above ? 'above' : 'below',
            )
          })
        }
        pushHistory()
      },
      'moveByDisplayIndex',
    )

    /** 图层操作复用同一棵组树；验证成员后才写入叠放和普通组关系。 */
    function mutateLayerTree(
      page: PageNode,
      movedIds: string[],
      mutate: (tree: GroupTreeNode[]) => boolean,
    ): boolean {
      const groups = getLayerGroups(document.value, page.id)
      const tree = buildLayerTree(page, groups)
      if (flattenGroupTree(tree).length !== page.elements.length) {
        toast(trans('core.elementGroup.partialOverlap'))
        return false
      }
      if (!mutate(tree)) {
        return false
      }
      const { dynamic, ordinary } = collectLayerTreeMembership(tree)
      const same = (before: string[], after: string[] = []) =>
        before.length === after.length &&
        before.every((id) => after.includes(id))
      if (
        groups.some(
          (group) =>
            group.kind !== 'elementGroup' &&
            !same(group.elementIds, dynamic.get(group.id)),
        )
      ) {
        return false
      }
      if (
        ordinary.some((group) =>
          [...dynamic.values()].some((ids) =>
            hasPartialGroupOverlap(group.elementIds, ids),
          ),
        )
      ) {
        return false
      }
      const order = reorderLayerElements(page, tree, new Set(movedIds))
      const positions = new Map(order.map((node, index) => [node.id, index]))
      // 普通组的既有连续叠放约束不能因拖动其他组而损坏。
      if (
        ordinary.some((group) => {
          const indexes = group.elementIds.map((id) => positions.get(id) ?? -1)
          return (
            Math.max(...indexes) - Math.min(...indexes) + 1 !== indexes.length
          )
        })
      ) {
        return false
      }
      page.elements = order
      document.value.elementGroups = [
        ...(document.value.elementGroups ?? []).filter(
          (group) => group.pageId !== page.id,
        ),
        ...ordinary,
      ]
      return true
    }

    const moveLayerNodes = action(
      (
        pageId: string,
        movingKeys: GroupTreeKey[],
        anchor: GroupTreeKey,
        placement: GroupMovePlacement,
      ): void => {
        const page = getContainer(pageId)
        if (!page) {
          return
        }
        const groups = getLayerGroups(document.value, page.id)
        const qualify = (key: GroupTreeKey): GroupTreeKey =>
          key.kind === 'element' || groups.some((group) => group.id === key.id)
            ? key
            : { ...key, id: layerGroupKey('elementGroup', key.id) }
        const keys = movingKeys.map(qualify)
        const movedIds = keys.flatMap((key) =>
          key.kind === 'element'
            ? [key.id]
            : (groups.find((group) => group.id === key.id)?.elementIds ?? []),
        )
        const moved = mutateLayerTree(page, movedIds, (tree) =>
          moveTreeNodes(tree, keys, qualify(anchor), placement),
        )
        if (moved) {
          pushHistory()
        }
      },
      'moveLayerNodes',
    )

    function reorderSelectedNodes(mode: GroupReorderMode): void {
      const idsByContainer = new Map<string, string[]>()
      for (const node of selectedNodes.value) {
        const location = getNodeById(node.id)
        if (!location) {
          continue
        }
        const ids = idsByContainer.get(location.page.id) ?? []
        ids.push(node.id)
        idsByContainer.set(location.page.id, ids)
      }
      for (const [containerId, ids] of idsByContainer) {
        const container = getContainer(containerId)
        if (container) {
          if (
            !deps.selection.groups.length &&
            !getLayerGroups(document.value, containerId).some(
              (group) => group.kind !== 'elementGroup',
            )
          ) {
            mutateGroupTree(container, (tree) =>
              reorderTreeUnits(tree, ids, mode),
            )
          } else {
            const units = deps.selection.units.filter((unit) =>
              unit.nodes.every((node) => ids.includes(node.id)),
            )
            const keys = units
              .filter((unit) => !unit.locked)
              .map(({ id }): GroupTreeKey => {
                return { id, kind: ids.includes(id) ? 'element' : 'group' }
              })
            const moved = units
              .filter((unit) => !unit.locked)
              .flatMap((unit) => unit.nodes.map((node) => node.id))
            mutateLayerTree(container, moved, (tree) =>
              reorderTreeUnits(tree, ids, mode, keys),
            )
          }
        }
      }
      pushHistory()
    }

    const reorderSelection = action((offset: number): void => {
      reorderSelectedNodes({ offset })
    }, 'reorder')

    const sendSelectionTo = action((edge: 'back' | 'front'): void => {
      reorderSelectedNodes({ edge })
    }, 'sendTo')

    const setNodesFlag = action(
      (
        ids: string[],
        flag: 'locked' | 'visible',
        value: boolean,
        options: MutationOptions = {},
      ): void => {
        const nodes = getMany(ids).filter((node) => node[flag] !== value)
        if (nodes.length === 0) {
          return
        }
        if (flag === 'visible') {
          for (const node of nodes) {
            assertRequiredElementMutation(document.value, node, {
              visible: value,
            })
          }
        }
        for (const node of nodes) {
          node[flag] = value
        }
        if (!options.transient) {
          pushHistory()
        }
      },
      'setFlag',
    )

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

    /** 选区内未锁定元素的轴对齐包围盒，及其所在页面范围 */
    function collectAlignItems(): null | {
      items: AlignItem[]
      nodes: Map<string, ElementNode[]>
      pageBounds: Rect
    } {
      const units = deps.selection.units.filter((unit) => !unit.locked)
      const page = units[0]
        ? getNodeById(units[0].nodes[0].id)?.page
        : undefined
      if (!page) {
        return null
      }
      const pageIds = new Set(page.elements.map((node) => node.id))
      const local = units.filter((unit) =>
        unit.nodes.every((node) => pageIds.has(node.id)),
      )
      return {
        items: local.flatMap(({ id, nodes }) => {
          const box = getLayoutBounds(nodes, elements)
          return box ? [{ box, id }] : []
        }),
        nodes: new Map(local.map(({ id, nodes }) => [id, nodes])),
        pageBounds: { height: page.height, width: page.width, x: 0, y: 0 },
      }
    }

    /** 沿指定轴平移元素；点驱动元素（线）经补丁助手连带平移顶点 */
    function applyAxisOffsets(
      nodes: Map<string, ElementNode[]>,
      axis: AlignAxis,
      offsets: AlignOffsets,
    ): void {
      const moved: string[] = []
      for (const [id, delta] of offsets) {
        if (delta === 0) {
          continue
        }
        for (const node of nodes.get(id) ?? []) {
          Object.assign(
            node,
            axis === 'x'
              ? translateNodePatch(node, delta, 0)
              : translateNodePatch(node, 0, delta),
          )
          moved.push(node.id)
        }
      }
      if (!moved.length) {
        return
      }
      deps.layout.apply(axis === 'y' ? moved : [])
      pushHistory()
    }

    const alignSelection = action(
      (mode: AlignMode, options: AlignOptions = {}): void => {
        const collected = collectAlignItems()
        if (!collected) {
          return
        }
        const offsets = computeAlignOffsets(collected.items, mode, {
          ...options,
          pageBounds: collected.pageBounds,
        })
        applyAxisOffsets(collected.nodes, alignModeAxis(mode), offsets)
      },
      'align',
    )

    const distributeSelection = action(
      (mode: AlignMode, options: AlignOptions = {}): void => {
        const collected = collectAlignItems()
        if (!collected) {
          return
        }
        const offsets = computeDistributeOffsets(collected.items, mode, {
          ...options,
          pageBounds: collected.pageBounds,
        })
        if (!offsets) {
          toast(
            trans('designer.elementStore.insufficientDistributionSelection'),
          )
          return
        }
        applyAxisOffsets(collected.nodes, alignModeAxis(mode), offsets)
      },
      'distribute',
    )

    const distributeSpacingSelection = action(
      (
        direction: SpacingDirection,
        options: DistributeSpacingOptions = {},
      ): void => {
        const collected = collectAlignItems()
        if (!collected) {
          return
        }
        const offsets = computeDistributeSpacingOffsets(
          collected.items,
          direction,
          { ...options, pageBounds: collected.pageBounds },
        )
        if (!offsets) {
          const hasFixedSpacing =
            typeof options.spacing === 'number' &&
            Number.isFinite(options.spacing)
          toast(
            trans(
              hasFixedSpacing
                ? 'designer.elementStore.insufficientSpacingSelection'
                : 'designer.elementStore.insufficientDistributionSelection',
            ),
          )
          return
        }
        applyAxisOffsets(
          collected.nodes,
          spacingDirectionAxis(direction),
          offsets,
        )
      },
      'distributeSpacing',
    )

    return {
      add: addElement,
      align: alignSelection,
      cancelDraft,
      commitDraft,
      createToolElement,
      distribute: distributeSelection,
      distributeSpacing: distributeSpacingSelection,
      draftElement,
      draftPageId,
      duplicate: duplicateNodes,
      find: computed(() => getNodeById),
      get: computed(() => getNode),
      getByPage: computed(() => getByPage),
      getMany: computed(() => getMany),
      getToolProps: computed(() => getToolProps),
      moveByDisplayIndex: moveElementByDisplayIndex,
      moveLayerNodes,
      nudge: nudgeSelection,
      removeIds,
      removeSelected: removeSelection,
      rename: renameElement,
      reorder: reorderSelection,
      sendTo: sendSelectionTo,
      setDraft,
      setFlag: setNodesFlag,
      toggleFlag: toggleNodeFlag,
      toolProps,
      update: updateNode,
      updateDraft,
      updateMany,
      updateProps,
      updateToolProps,
    }
  })()
}
