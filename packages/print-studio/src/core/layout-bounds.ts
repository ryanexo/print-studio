import type { ElementRegistry } from './element-registry'
import type { Rect } from './geometry'
import type { ElementNode } from './types'

import { elementRegistry } from './element-registry'
import { rotatedAabb, unionRects } from './geometry'

export function getElementLayoutBounds(
  node: ElementNode,
  elements: ElementRegistry,
): Rect {
  return (
    elements.get(node.type)?.getLayoutBounds?.(node) ??
    rotatedAabb(node, node.rotation)
  )
}

export function getLayoutBounds(
  nodes: readonly ElementNode[],
  elements: ElementRegistry = elementRegistry,
): null | Rect {
  return unionRects(nodes.map((node) => getElementLayoutBounds(node, elements)))
}
