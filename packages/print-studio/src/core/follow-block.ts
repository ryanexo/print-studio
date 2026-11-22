import { trans } from '@/locales/runtime'

import type { FollowBlock, LayoutTarget, PrintDocument } from './types'

import { DesignerException } from './errors'

/** 构造排布目标的唯一键（`kind:id`），用于跟随块挂接匹配。 */
export function layoutTargetKey(target: LayoutTarget): string {
  return `${target.kind}:${target.id}`
}

/**
 * 解析排布目标引用的实体，返回其成员元素 id 列表与名称。
 *
 * - `'element'`：页面上的单个元素。
 * - `'repeatGroup'` / `'followBlock'`：对应区块的全部成员元素。
 */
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

/**
 * 校验跟随块配置，返回问题码；配置合法时返回 `undefined`。
 *
 * 问题码：`invalidMembers`（成员缺失、重复或 gap 非法）、`memberConflict`（成员被其他区块占用）、
 * `invalidTarget`（目标不存在、被占用或不可挂接）、`cycle`（跟随链成环）。
 */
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

/** 校验文档中全部跟随块（含 id 重复），存在问题时抛出领域异常。 */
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

/** 原地清理跟随块：剔除已不存在的成员引用与校验不通过的块，循环剔除直至稳定。 */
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
