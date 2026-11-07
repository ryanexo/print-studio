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
  if (!document.followBlocks?.length) {
    return []
  }
  validateFollowBlocks(document)
  const patches: ElementLayoutPatch[] = []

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
      const offsetY =
        targetBounds.y + targetBounds.height + block.gap - bounds.y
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

  return patches
}
