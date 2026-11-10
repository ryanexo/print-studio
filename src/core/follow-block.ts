import { trans } from '@/locales/runtime'

import type { FollowBlock, LayoutTarget, PrintDocument } from './types'

import { DesignerException } from './errors'

export function layoutTargetKey(target: LayoutTarget): string {
  return `${target.kind}:${target.id}`
}

export function resolveLayoutTarget(
  document: PrintDocument,
  pageId: string,
  target: LayoutTarget,
): undefined | { elementIds: string[]; name: string } {
  if (target.kind === 'element') {
    const node = document.pages
      .find((page) => page.id === pageId)
      ?.elements.find((entry) => entry.id === target.id)
    return node ? { elementIds: [node.id], name: node.name } : undefined
  }

  const entries =
    target.kind === 'followBlock'
      ? document.followBlocks
      : document.repeatGroups
  const entry = entries?.find(
    (item) => item.id === target.id && item.pageId === pageId,
  )
  return entry ? { elementIds: entry.elementIds, name: entry.name } : undefined
}

export function getFollowBlockIssue(
  document: PrintDocument,
  block: FollowBlock,
): string | undefined {
  const page = document.pages.find((entry) => entry.id === block.pageId)
  const blocks = (document.followBlocks ?? []).filter(
    (entry) => entry.id !== block.id,
  )
  const repeats = document.repeatGroups ?? []
  if (
    !page ||
    !block.id ||
    !Number.isFinite(block.gap) ||
    block.gap < 0 ||
    block.elementIds.length === 0 ||
    new Set(block.elementIds).size !== block.elementIds.length ||
    block.elementIds.some((id) => !page.elements.some((node) => node.id === id))
  ) {
    return 'invalidMembers'
  }
  if (
    blocks.some((entry) =>
      entry.elementIds.some((id) => block.elementIds.includes(id)),
    ) ||
    repeats.some((entry) =>
      entry.elementIds.some((id) => block.elementIds.includes(id)),
    )
  ) {
    return 'memberConflict'
  }

  const allBlocks = [...blocks, block]
  const visited = new Set<string>([block.id])
  let current = block
  while (true) {
    const target = current.target
    if (target.kind === 'element') {
      if (
        !page.elements.some((node) => node.id === target.id) ||
        allBlocks.some((entry) => entry.elementIds.includes(target.id)) ||
        repeats.some((entry) => entry.elementIds.includes(target.id))
      ) {
        return 'invalidTarget'
      }
      return
    }
    if (target.kind === 'repeatGroup') {
      if (
        !repeats.some(
          (entry) => entry.id === target.id && entry.pageId === block.pageId,
        )
      ) {
        return 'invalidTarget'
      }
      return
    }
    const next = allBlocks.find(
      (entry) => entry.id === target.id && entry.pageId === block.pageId,
    )
    if (!next) {
      return 'invalidTarget'
    }
    if (visited.has(next.id)) {
      return 'cycle'
    }
    visited.add(next.id)
    current = next
  }
}

export function validateFollowBlocks(document: PrintDocument): void {
  const ids = new Set<string>()
  for (const block of document.followBlocks ?? []) {
    const issue = ids.has(block.id)
      ? 'invalidMembers'
      : getFollowBlockIssue(document, block)
    if (issue) {
      throw new DesignerException(trans(`core.followBlock.${issue}`), {
        code: `follow.${issue}`,
      })
    }
    ids.add(block.id)
  }
}

export function pruneFollowBlocks(document: PrintDocument): void {
  if (!document.followBlocks) {
    return
  }
  document.followBlocks = document.followBlocks.map((block) => {
    const page = document.pages.find((entry) => entry.id === block.pageId)
    return {
      ...block,
      elementIds: block.elementIds.filter((id) =>
        page?.elements.some((node) => node.id === id),
      ),
    }
  })
  let changed = true
  while (changed) {
    const blocks: FollowBlock[] = document.followBlocks ?? []
    const ids = new Set<string>()
    document.followBlocks = blocks.filter((block) => {
      if (ids.has(block.id) || getFollowBlockIssue(document, block)) {
        return false
      }
      ids.add(block.id)
      return true
    })
    changed = (document.followBlocks?.length ?? 0) !== blocks.length
  }
}
