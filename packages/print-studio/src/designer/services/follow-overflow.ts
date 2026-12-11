import type { ElementRegistry } from '../../core/element-registry'
import type { Rect } from '../../core/geometry'
import type { ElementNode, FollowBlock, PageNode } from '../../core/types'

import { rectsIntersect, unionRects } from '../../core/geometry'
import {
  getElementLayoutBounds,
  getLayoutBounds,
} from '../../core/layout-bounds'

const PAGE_EDGE_TOLERANCE_MM = 1e-6

/**
 * 读取跟随块在设计页上的排版包围盒；贴边及浮点误差范围内的位置视为页内。
 *
 * @example
 * ```ts
 * const { overflow } = getFollowBlockGeometry(page, block, elements)
 * ```
 */
export function getFollowBlockGeometry(
  page: PageNode,
  block: FollowBlock,
  elements: ElementRegistry,
) {
  const memberIds = new Set(block.elementIds)
  const bounds = getLayoutBounds(
    page.elements.filter((node) => memberIds.has(node.id)),
    elements,
  )
  const overflow =
    bounds !== null &&
    (bounds.x < -PAGE_EDGE_TOLERANCE_MM ||
      bounds.y < -PAGE_EDGE_TOLERANCE_MM ||
      bounds.x + bounds.width > page.width + PAGE_EDGE_TOLERANCE_MM ||
      bounds.y + bounds.height > page.height + PAGE_EDGE_TOLERANCE_MM)

  return { bounds, overflow }
}

/**
 * 合并与纸张相交的可见元素的排版边界；没有可见锚点时返回 `null`。
 *
 * @example
 * ```ts
 * const anchor = getVisibleTargetBounds(targetNodes, page, elements)
 * ```
 */
export function getVisibleTargetBounds(
  nodes: readonly ElementNode[],
  page: Pick<PageNode, 'height' | 'width'>,
  elements: ElementRegistry,
): null | Rect {
  const paper = { height: page.height, width: page.width, x: 0, y: 0 }
  return unionRects(
    nodes
      .filter((node) => node.visible)
      .map((node) => getElementLayoutBounds(node, elements))
      .filter((bounds) => rectsIntersect(bounds, paper)),
  )
}
