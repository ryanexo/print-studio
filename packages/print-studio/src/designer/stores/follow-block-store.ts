import { defineStore } from 'pinia'
import { computed } from 'vue'

import type { ElementRegistry } from '@/core/element-registry'
import type { FollowBlock, LayoutTarget } from '@/core/types'

import { createId } from '@/core/document-model'
import {
  getFollowBlockIssue,
  pruneFollowBlocks,
  resolveLayoutTarget,
} from '@/core/follow-block'
import { computeFollowGapUpdates } from '@/core/follow-layout'
import { getLayoutBounds } from '@/core/layout-bounds'
import { trans } from '@/locales/runtime'

import type { createDocumentStore } from './document-store'
import type { createHistoryStore } from './history-store'
import type { createSelectionStore } from './selection-store'
import type { createUiStore } from './ui-store'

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

    function getSaveIssue(block: FollowBlock): string | undefined {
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
          return issue
        }
      }
      return undefined
    }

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
        deps.ui.toast(trans(`core.followBlock.${issue}`), 'error')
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
