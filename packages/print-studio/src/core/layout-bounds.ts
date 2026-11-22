import type { ElementRegistry } from './element-registry'
import type { Rect } from './geometry'
import type { ElementNode } from './types'

import { elementRegistry } from './element-registry'
import { rectCenter, rotatedAabb, rotateVector, unionRects } from './geometry'

/** 未旋转的选择框，使用页面坐标。 */
export function getElementUnrotatedSelectionBox(
  node: ElementNode,
  elements: ElementRegistry = elementRegistry,
): Rect {
  const definition = elements.get(node.type)
  if (
    !definition?.useLayoutBoundsForSelection ||
    node.width <= 0 ||
    node.height <= 0
  ) {
    return node
  }

  const bounds = definition.getLayoutBounds?.({ ...node, rotation: 0 })
  if (!bounds || bounds.width <= 0 || bounds.height <= 0) {
    return node
  }
  return bounds
}

/** 选择框保留元素局部轴，其中心随元素绕节点中心旋转。 */
export function getElementSelectionBox(
  node: ElementNode,
  elements: ElementRegistry = elementRegistry,
): Rect {
  const bounds = getElementUnrotatedSelectionBox(node, elements)
  if (bounds === node || node.rotation === 0) {
    return bounds
  }

  const center = rectCenter(node)
  const boundsCenter = rectCenter(bounds)
  const offset = rotateVector(
    { x: boundsCenter.x - center.x, y: boundsCenter.y - center.y },
    node.rotation,
  )
  return {
    height: bounds.height,
    width: bounds.width,
    x: center.x + offset.x - bounds.width / 2,
    y: center.y + offset.y - bounds.height / 2,
  }
}

/** 单个元素的排版边界：含旋转的轴对齐包围盒（页面局部坐标，mm）；元素定义可通过 `getLayoutBounds` 自定义。 */
export function getElementLayoutBounds(
  node: ElementNode,
  elements: ElementRegistry = elementRegistry,
): Rect {
  return (
    elements.get(node.type)?.getLayoutBounds?.(node) ??
    rotatedAabb(node, node.rotation)
  )
}

/** 多个元素排版边界的并集（轴对齐包围盒）；空列表返回 `null`。 */
export function getLayoutBounds(
  nodes: readonly ElementNode[],
  elements: ElementRegistry = elementRegistry,
): null | Rect {
  return unionRects(nodes.map((node) => getElementLayoutBounds(node, elements)))
}
