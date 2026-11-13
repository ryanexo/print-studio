import type { ElementRegistry } from './element-registry'
import type { ElementNode } from './types'

import { elementRegistry } from './element-registry'
import {
  isPointNode,
  pointsDirectionDeg,
  pointsNodePatch,
  pointsSpanLength,
  scalePointsAboutAnchor,
  segmentEndpointAtAngle,
  segmentEndpointAtLength,
  translateNodePatch,
} from './geometry'
import { round } from './units'

export type TransformKey =
  'height' | 'opacity' | 'rotation' | 'width' | 'x' | 'y'

export function getElementMinSize(
  node: ElementNode,
  elements: ElementRegistry = elementRegistry,
): { height: number; width: number } {
  const minimum = elements
    .get(node.type)
    ?.getMinSize?.({ node, props: node.props })

  return {
    height: Math.max(1, minimum?.height ?? 1),
    width: Math.max(1, minimum?.width ?? 1),
  }
}

export function constrainElementSize(
  node: ElementNode,
  patch: Partial<ElementNode>,
  elements: ElementRegistry = elementRegistry,
  options: { enforceMinimum?: boolean } = {},
): Partial<ElementNode> {
  const definition = elements.get(node.type)
  const ratio = definition?.aspectRatio
  let constrained = patch

  if (ratio && ratio > 0) {
    if (typeof patch.width === 'number') {
      constrained = { ...patch, height: round(patch.width / ratio) }
    } else if (typeof patch.height === 'number') {
      constrained = { ...patch, width: round(patch.height * ratio) }
    }
  }

  if (
    options.enforceMinimum !== false &&
    definition?.getMinSize &&
    ('width' in patch ||
      'height' in patch ||
      'props' in patch ||
      'type' in patch)
  ) {
    let candidate = { ...node, ...constrained }
    let minimum = getElementMinSize(candidate, elements)
    if (candidate.width < minimum.width) {
      constrained = { ...constrained, width: minimum.width }
      candidate = { ...node, ...constrained }
      minimum = getElementMinSize(candidate, elements)
    }
    if (candidate.height < minimum.height) {
      constrained = { ...constrained, height: minimum.height }
    }
  }

  return constrained
}

export function readTransformValue(
  node: ElementNode,
  key: TransformKey,
): number {
  if (isPointNode(node)) {
    if (key === 'width') {
      return round(pointsSpanLength(node.points))
    }
    if (key === 'rotation') {
      return round(pointsDirectionDeg(node.points))
    }
  }
  return node[key]
}

export function transformValuePatch(
  node: ElementNode,
  key: TransformKey,
  value: unknown,
): Partial<ElementNode> {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return {}
  }
  if (key === 'x') {
    return translateNodePatch(node, value - node.x, 0)
  }
  if (key === 'y') {
    return translateNodePatch(node, 0, value - node.y)
  }
  if (!isPointNode(node)) {
    return constrainElementSize(node, { [key]: value })
  }
  const points = node.points
  const first = points[0]
  const last = points[points.length - 1]
  if (key === 'width') {
    return pointsNodePatch(node, [
      ...points.slice(0, -1),
      segmentEndpointAtLength(first, last, value),
    ])
  }
  if (key === 'rotation') {
    return pointsNodePatch(node, [
      ...points.slice(0, -1),
      segmentEndpointAtAngle(first, last, value),
    ])
  }
  if (key === 'height') {
    const scaleY = node.height > 0 ? value / node.height : 1
    return pointsNodePatch(
      node,
      scalePointsAboutAnchor(points, { x: node.x, y: node.y }, 1, scaleY),
    )
  }
  return { [key]: value }
}
