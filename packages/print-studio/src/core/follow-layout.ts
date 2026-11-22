import type { ElementRegistry } from './element-registry'
import type { Rect } from './geometry'
import type { ElementLayoutPatch, FollowBlock, PrintDocument } from './types'

import { elementRegistry } from './element-registry'
import { validateFollowBlocks } from './follow-block'
import { translateNodePatch } from './geometry'
import { getLayoutBounds } from './layout-bounds'

export function computeFollowLayout(
  document: PrintDocument,
  elements: ElementRegistry = elementRegistry,
): ElementLayoutPatch[] {
  return resolveFollowLayout(document, elements).patches
}

export function computeFollowGapUpdates(
  document: PrintDocument,
  movedElementIds: readonly string[],
  reshapedElementIds: readonly string[] = [],
  elements: ElementRegistry = elementRegistry,
): { gap: number; id: string }[] {
  return resolveFollowLayout(
    document,
    elements,
    new Set(movedElementIds),
    new Set(reshapedElementIds),
  ).gaps
}

function resolveFollowLayout(
  document: PrintDocument,
  elements: ElementRegistry,
  movedElementIds = new Set<string>(),
  reshapedElementIds = new Set<string>(),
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
        elements,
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

      // 成员被移动或改变形状时，间距按实际几何重新度量，其余成员保持原位。
      // 不对结果做任何基于历史间距的钳制，否则布局结果会依赖拖拽路径，
      // 产生位置漂移（如旋转后的成员 AABB 越过目标底边再返回）。
      const gap = block.elementIds.some(
        (id) => reshapedElementIds.has(id) || movedElementIds.has(id),
      )
        ? bounds.y - targetBounds.y - targetBounds.height
        : block.gap

      if (gap !== block.gap) {
        gaps.push({ gap, id: block.id })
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
