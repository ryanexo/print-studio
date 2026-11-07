import type { Rect } from './geometry'
import type {
  ElementLayoutPatch,
  ElementNode,
  FollowBlock,
  PrintDocument,
} from './types'

import { validateFollowBlocks } from './follow-block'
import { rotatedAabb, translateNodePatch, unionRects } from './geometry'

export function getLayoutBounds(nodes: ElementNode[]): null | Rect {
  return unionRects(nodes.map((node) => rotatedAabb(node, node.rotation)))
}

export function computeFollowLayout(
  document: PrintDocument,
): ElementLayoutPatch[] {
  return resolveFollowLayout(document).patches
}

export function computeFollowGapUpdates(
  document: PrintDocument,
  movedElementIds: readonly string[],
): { gap: number; id: string }[] {
  return resolveFollowLayout(document, new Set(movedElementIds)).gaps
}

function resolveFollowLayout(
  document: PrintDocument,
  movedElementIds = new Set<string>(),
): { gaps: { gap: number; id: string }[]; patches: ElementLayoutPatch[] } {
  const gaps: { gap: number; id: string }[] = []
  const patches: ElementLayoutPatch[] = []

  if (!document.followBlocks?.length) {
    return { gaps, patches }
  }

  validateFollowBlocks(document)

  for (const page of document.pages) {
    const blocks = (document.followBlocks ?? []).filter(
      (block) => block.pageId === page.id,
    )
    if (blocks.length === 0) {
      continue
    }
    const nodes = new Map(page.elements.map((node) => [node.id, { ...node }]))
    const completed = new Set<string>()

    function membersBounds(ids: string[]): null | Rect {
      return getLayoutBounds(
        ids.flatMap((id) => {
          const node = nodes.get(id)
          return node ? [node] : []
        }),
      )
    }

    function place(block: FollowBlock): void {
      if (completed.has(block.id)) {
        return
      }
      let targetIds: string[] = []
      if (block.target.kind === 'element') {
        targetIds = [block.target.id]
      } else if (block.target.kind === 'repeatGroup') {
        targetIds =
          document.repeatGroups?.find((group) => group.id === block.target.id)
            ?.elementIds ?? []
      } else {
        const targetBlock = blocks.find((entry) => entry.id === block.target.id)
        if (targetBlock) {
          place(targetBlock)
          targetIds = targetBlock.elementIds
        }
      }
      completed.add(block.id)
      const targetBounds = membersBounds(targetIds)
      const bounds = membersBounds(block.elementIds)
      if (!targetBounds || !bounds) {
        return
      }

      let gap = block.gap
      if (block.elementIds.some((id) => movedElementIds.has(id))) {
        gap = Math.max(0, bounds.y - targetBounds.y - targetBounds.height)
        if (gap !== block.gap) {
          gaps.push({ gap, id: block.id })
        }
      }

      const offsetY = targetBounds.y + targetBounds.height + gap - bounds.y
      for (const id of block.elementIds) {
        const node = nodes.get(id)
        if (!node) {
          continue
        }
        const patch = translateNodePatch(node, 0, offsetY)
        if (patch.y === node.y) {
          continue
        }
        Object.assign(node, patch)
        patches.push({ id, patch })
      }
    }

    for (const block of blocks) {
      place(block)
    }
  }

  return { gaps, patches }
}
