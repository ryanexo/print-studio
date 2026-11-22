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

/** 可通过属性面板 / 集成 API 读写的变换属性键（位置、尺寸、旋转、透明度）。 */
export type TransformKey =
  'height' | 'opacity' | 'rotation' | 'width' | 'x' | 'y'

/** 查询元素定义的最小尺寸限制（mm）；定义未声明时为 1×1。 */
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

/**
 * 按元素定义约束尺寸补丁：定义声明了宽高比时由一边推导另一边，
 * 并将宽高抬升到最小尺寸（`enforceMinimum: false` 可跳过最小尺寸检查）。
 * 返回约束后的补丁，原补丁对象不会被修改。
 */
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

/** 读取元素的变换值；线段类（points）元素的宽与旋转由端点几何推算。 */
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

/**
 * 把变换值转换为元素更新补丁：普通元素经 {@link constrainElementSize} 约束，
 * 线段类元素按端点几何换算（宽 = 末端点距离、旋转 = 线段方向、高 = 纵向缩放）。
 * 值不是有限数字时返回空补丁。
 */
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
