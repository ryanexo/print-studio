import type { ElementNode } from './types'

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
    return { [key]: value }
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
