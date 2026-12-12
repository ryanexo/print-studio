import { defineStore } from 'pinia'
import { computed } from 'vue'

import type { ElementRegistry } from '../../core/element-registry'
import type { FollowBlock, LayoutTarget } from '../../core/types'
import type { createDocumentStore } from './document-store'
import type { createHistoryStore } from './history-store'
import type { createSelectionStore } from './selection-store'
import type { createUiStore } from './ui-store'

import { createId } from '../../core/document-model'
import {
  getFollowBlockIssue,
  pruneFollowBlocks,
  resolveLayoutTarget,
} from '../../core/follow-block'
import { computeFollowGapUpdates } from '../../core/follow-layout'
import {
  hasPartialElementGroupOverlap,
  hasSameGroupMembers,
} from '../../core/layer-groups'
import { getLayoutBounds } from '../../core/layout-bounds'
import { trans } from '../../locales/runtime'

/**
 * 跟随块（FollowBlock）领域 store：成员元素排布在目标下方并保持固定垂直间距。
 *
 * 职责与语义：
 * - 创建（`create`）、更新（`update`）、删除（`remove`）与成员增减
 *   （`addMembers` / `removeMembers`），成员空缺的区块会被自动修剪；
 * - 写入前校验跟随链（`getSaveIssue`），冲突时提示原因并拒绝保存；
 * - `syncGaps` 在元素被移动或重塑后按跟随链重算并回写间距；
 * - 查询：`find` 按 id、`getByPage` / `getByElements` 返回集合、
 *   `selected` 返回完整覆盖当前选区的区块、`getJoinable` 返回可并入
 *   当前选中元素的区块。
 *
 * 经 `store.followBlock.*` 命名空间访问：
 *
 * @example
 * ```ts
 * const editor = useEditorStore()
 * editor.followBlock.create(pageId, memberIds, { id: targetId, kind: 'element' })
 * editor.followBlock.update(blockId, { gap: 6 })
 * ```
 */
export function createFollowBlockStore(deps: {
  document: Pick<ReturnType<typeof createDocumentStore>, 'data'>
  elements?: ElementRegistry
  history: Pick<ReturnType<typeof createHistoryStore>, 'commit'>
  selection: Pick<ReturnType<typeof createSelectionStore>, 'ids'>
  ui: Pick<ReturnType<typeof createUiStore>, 'toast'>
}) {
  return defineStore('editor-followBlock', () => {
    const list = computed(() => deps.document.data.followBlocks ?? [])
    const find = computed(
      () => (id: string) => list.value.find((block) => block.id === id),
    )
    const getByPage = computed(
      () => (pageId: string) =>
        list.value.filter((block) => block.pageId === pageId),
    )
    const getByElements = computed(() => (elementIds: string[]) => {
      const blocks = new Set<FollowBlock>()
      for (const id of elementIds) {
        for (const block of list.value) {
          if (block.elementIds.includes(id)) {
            blocks.add(block)
          }
        }
      }
      return [...blocks]
    })
    const selected = computed(() => {
      const ids = deps.selection.ids
      if (ids.length === 0) {
        return undefined
      }

      return list.value.find((block) =>
        ids.every((id) => block.elementIds.includes(id)),
      )
    })
    const getJoinable = computed(() => (elementIds: string[]) => {
      return list.value.filter((block) => {
        const candidate = buildMembershipCandidate(block, elementIds)
        return (
          candidate.elementIds.length > block.elementIds.length &&
          !getSaveIssue(candidate)
        )
      })
    })

    function buildMembershipCandidate(
      block: FollowBlock,
      elementIds: string[],
    ): FollowBlock {
      return {
        ...block,
        elementIds: [...new Set([...block.elementIds, ...elementIds])],
      }
    }

    /** 校验成员范围与跟随链，供候选查询和实际保存共用。 */
    function getSaveIssue(block: FollowBlock): string | undefined {
      const existing = find.value(block.id)
      if (
        (!existing ||
          !hasSameGroupMembers(existing.elementIds, block.elementIds)) &&
        hasPartialElementGroupOverlap(
          deps.document.data,
          block.pageId,
          block.elementIds,
        )
      ) {
        return 'core.elementGroup.partialOverlap'
      }
      const candidate = {
        ...deps.document.data,
        followBlocks: [
          ...list.value.filter((entry) => entry.id !== block.id),
          block,
        ],
      }
      for (const entry of candidate.followBlocks) {
        const issue = getFollowBlockIssue(candidate, entry)
        if (issue) {
          return `core.followBlock.${issue}`
        }
      }
      return undefined
    }

    /** 元素被移动或重塑后，按跟随链重算并回写各区块的间距。 */
    function syncGaps(
      movedElementIds: readonly string[],
      reshapedElementIds: readonly string[] = [],
    ): void {
      for (const { gap, id } of computeFollowGapUpdates(
        deps.document.data,
        movedElementIds,
        reshapedElementIds,
        deps.elements,
      )) {
        const block = find.value(id)
        if (block) {
          block.gap = gap
        }
      }
    }

    function save(block: FollowBlock): boolean {
      const existing = find.value(block.id)
      const issue = getSaveIssue(block)
      if (issue) {
        deps.ui.toast(trans(issue), 'error')
        return false
      }

      if (existing) {
        Object.assign(existing, JSON.parse(JSON.stringify(block)))
      } else {
        deps.document.data.followBlocks = [
          ...list.value,
          JSON.parse(JSON.stringify(block)),
        ]
      }
      deps.history.commit()
      return true
    }

    function measureGap(
      pageId: string,
      elementIds: string[],
      target: LayoutTarget,
    ): number {
      const document = deps.document.data
      const page = document.pages.find((entry) => entry.id === pageId)
      const targetIds =
        resolveLayoutTarget(document, pageId, target)?.elementIds ?? []
      const bounds = getLayoutBounds(
        (page?.elements ?? []).filter((node) => elementIds.includes(node.id)),
        deps.elements,
      )
      const targetBounds = getLayoutBounds(
        (page?.elements ?? []).filter((node) => targetIds.includes(node.id)),
        deps.elements,
      )

      if (!bounds || !targetBounds) {
        return 0
      }

      return bounds.y - targetBounds.y - targetBounds.height
    }

    function create(
      pageId: string,
      elementIds: string[],
      target: LayoutTarget,
      gap: null | number = 2,
      name = trans('designer.followBlock.defaultName'),
      id = createId('follow'),
    ): FollowBlock | undefined {
      if (find.value(id)) {
        throw new Error(`Follow block already exists: ${id}`)
      }
      const block: FollowBlock = {
        elementIds: [...elementIds],
        gap: gap ?? measureGap(pageId, elementIds, target),
        id,
        name,
        pageId,
        target: { ...target },
      }
      return save(block) ? find.value(block.id) : undefined
    }

    function update(
      id: string,
      patch: Pick<FollowBlock, 'gap' | 'name' | 'target'>,
    ): boolean {
      const block = find.value(id)
      if (!block) {
        return false
      }
      return save({ ...block, ...patch })
    }

    function remove(id: string): void {
      if (!find.value(id)) {
        return
      }
      deps.document.data.followBlocks = list.value.filter(
        (block) => block.id !== id,
      )
      pruneFollowBlocks(deps.document.data)
      deps.history.commit()
    }

    function addMembers(id: string, elementIds: string[]): boolean {
      const block = find.value(id)
      if (!block) {
        return false
      }

      const candidate = buildMembershipCandidate(block, elementIds)
      if (candidate.elementIds.length === block.elementIds.length) {
        return false
      }

      return save(candidate)
    }

    function removeMembers(elementIds: string[]): void {
      const removed = new Set(elementIds)
      let changed = false
      const blocks = list.value.flatMap((block) => {
        const remaining = block.elementIds.filter((id) => !removed.has(id))
        if (remaining.length === block.elementIds.length) {
          return [block]
        }
        changed = true
        return remaining.length ? [{ ...block, elementIds: remaining }] : []
      })
      if (!changed) {
        return
      }

      deps.document.data.followBlocks = blocks
      pruneFollowBlocks(deps.document.data)
      deps.history.commit()
    }

    return {
      addMembers,
      create,
      find,
      getByElements,
      getByPage,
      getJoinable,
      list,
      remove,
      removeMembers,
      selected,
      syncGaps,
      update,
    }
  })()
}
