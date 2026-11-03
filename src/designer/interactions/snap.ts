/**
 * 吸附计算：元素边/中心、参考线、网格三级吸附。
 * 输入输出均使用页面毫米坐标系。
 * - computeSnap：整体移动（包围盒左/中/右、上/中/下三条移动线全参与）；
 * - computeEdgeSnap：缩放（仅被拖动的那条边参与，冻结轴不吸附），
 *   供拖动选择框 / 定界框手柄时使用。
 */

import type { Rect } from '@/core/geometry'
import { rotatedAabb } from '@/core/geometry'
import type { PageNode } from '@/core/types'

export interface SnapOptions {
  /** 吸附触发距离（mm），一般取 4px 换算 */
  threshold: number
  gridSize: number
  snapGrid: boolean
  snapGuides: boolean
  snapElements: boolean
}

export interface SnapResult {
  dx: number
  dy: number
  /** 命中的竖直参考线（x 值），用于绘制吸附提示线 */
  vLines: number[]
  hLines: number[]
}

/** 4 CSS px 换算为毫米的吸附触发阈值（随画布缩放变化） */
export function snapThresholdMm(zoom: number): number {
  return 4 / ((96 / 25.4) * zoom)
}

/** 吸附目标线集合：v 为竖直线（x 值），h 为水平线（y 值） */
interface SnapTargets {
  v: number[]
  h: number[]
}

/** 收集吸附目标：页面边/中心 + 其他元素边/中心 + 参考线 */
function collectTargets(page: PageNode, excludeIds: Set<string>, options: SnapOptions): SnapTargets {
  const v: number[] = [0, page.width / 2, page.width]
  const h: number[] = [0, page.height / 2, page.height]

  if (options.snapElements) {
    for (const node of page.elements) {
      if (excludeIds.has(node.id) || !node.visible) {
        continue
      }
      const aabb = rotatedAabb({ x: node.x, y: node.y, width: node.width, height: node.height }, node.rotation)
      v.push(aabb.x, aabb.x + aabb.width / 2, aabb.x + aabb.width)
      h.push(aabb.y, aabb.y + aabb.height / 2, aabb.y + aabb.height)
    }
  }
  if (options.snapGuides) {
    for (const guide of page.guides) {
      if (guide.orientation === 'vertical') {
        v.push(guide.position)
      }
      else {
        h.push(guide.position)
      }
    }
  }
  return { v, h }
}

/** 在移动点与目标点中挑选阈值内最近的一条（无命中返回 null） */
function pickBest(
  points: number[],
  targets: number[],
  threshold: number,
): { delta: number, dist: number, line: number } | null {
  let best: { delta: number, dist: number, line: number } | null = null
  for (const point of points) {
    for (const target of targets) {
      const dist = Math.abs(target - point)
      if (dist <= threshold && (!best || dist < best.dist)) {
        best = { delta: target - point, dist, line: target }
      }
    }
  }
  return best
}

/** 网格回退吸附：把位置四舍五入到最近网格线（未开启时为 0） */
function gridDelta(position: number, options: SnapOptions): number {
  if (!options.snapGrid || options.gridSize <= 0) {
    return 0
  }
  return Math.round(position / options.gridSize) * options.gridSize - position
}

export function computeSnap(bounds: Rect, page: PageNode, excludeIds: Set<string>, options: SnapOptions): SnapResult {
  const { v: vTargets, h: hTargets } = collectTargets(page, excludeIds, options)

  const bestV = pickBest(
    [bounds.x, bounds.x + bounds.width / 2, bounds.x + bounds.width],
    vTargets,
    options.threshold,
  )
  const bestH = pickBest(
    [bounds.y, bounds.y + bounds.height / 2, bounds.y + bounds.height],
    hTargets,
    options.threshold,
  )

  let dx = bestV?.delta ?? 0
  let dy = bestH?.delta ?? 0
  const vLines = bestV ? [bestV.line] : []
  const hLines = bestH ? [bestH.line] : []

  // 元素/参考线未命中时回退到网格吸附
  if (!bestV) {
    dx = gridDelta(bounds.x, options)
  }
  if (!bestH) {
    dy = gridDelta(bounds.y, options)
  }

  return { dx, dy, vLines, hLines }
}

export interface EdgeSnapResult {
  dx: number
  dy: number
  vLines: number[]
  hLines: number[]
}

/**
 * 缩放吸附：仅把"正在移动的边"吸附到目标线（元素边/中心、参考线、页面边/中心）。
 * movingX / movingY 为该边当前的页面坐标；null 表示该轴没有移动边（完全冻结，不参与吸附）。
 * 固定锚边与矩形中心不作为吸附源，避免拖动手柄时锚点漂移。
 */
export function computeEdgeSnap(
  movingX: number | null,
  movingY: number | null,
  page: PageNode,
  excludeIds: Set<string>,
  options: SnapOptions,
): EdgeSnapResult {
  const { v: vTargets, h: hTargets } = collectTargets(page, excludeIds, options)

  const bestV = movingX === null ? null : pickBest([movingX], vTargets, options.threshold)
  const bestH = movingY === null ? null : pickBest([movingY], hTargets, options.threshold)

  const dx = bestV?.delta ?? (movingX === null ? 0 : gridDelta(movingX, options))
  const dy = bestH?.delta ?? (movingY === null ? 0 : gridDelta(movingY, options))

  return {
    dx,
    dy,
    vLines: bestV ? [bestV.line] : [],
    hLines: bestH ? [bestH.line] : [],
  }
}
