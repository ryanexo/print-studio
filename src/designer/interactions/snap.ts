/**
 * 吸附计算：元素边/中心、参考线、网格三级吸附。
 * 输入输出均使用页面毫米坐标系。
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

export function computeSnap(bounds: Rect, page: PageNode, excludeIds: Set<string>, options: SnapOptions): SnapResult {
  const vTargets: number[] = [0, page.width / 2, page.width]
  const hTargets: number[] = [0, page.height / 2, page.height]

  if (options.snapElements) {
    for (const node of page.elements) {
      if (excludeIds.has(node.id) || !node.visible) {
        continue
      }
      const aabb = rotatedAabb({ x: node.x, y: node.y, width: node.width, height: node.height }, node.rotation)
      vTargets.push(aabb.x, aabb.x + aabb.width / 2, aabb.x + aabb.width)
      hTargets.push(aabb.y, aabb.y + aabb.height / 2, aabb.y + aabb.height)
    }
  }
  if (options.snapGuides) {
    for (const guide of page.guides) {
      if (guide.orientation === 'vertical') {
        vTargets.push(guide.position)
      }
      else {
        hTargets.push(guide.position)
      }
    }
  }

  const movingV = [bounds.x, bounds.x + bounds.width / 2, bounds.x + bounds.width]
  const movingH = [bounds.y, bounds.y + bounds.height / 2, bounds.y + bounds.height]

  let bestV: { delta: number, dist: number, line: number } | null = null
  let bestH: { delta: number, dist: number, line: number } | null = null

  for (const point of movingV) {
    for (const target of vTargets) {
      const dist = Math.abs(target - point)
      if (dist <= options.threshold && (!bestV || dist < bestV.dist)) {
        bestV = { delta: target - point, dist, line: target }
      }
    }
  }
  for (const point of movingH) {
    for (const target of hTargets) {
      const dist = Math.abs(target - point)
      if (dist <= options.threshold && (!bestH || dist < bestH.dist)) {
        bestH = { delta: target - point, dist, line: target }
      }
    }
  }

  let dx = bestV?.delta ?? 0
  let dy = bestH?.delta ?? 0
  const vLines = bestV ? [bestV.line] : []
  const hLines = bestH ? [bestH.line] : []

  // 元素/参考线未命中时回退到网格吸附
  if (!bestV && options.snapGrid && options.gridSize > 0) {
    dx = Math.round(bounds.x / options.gridSize) * options.gridSize - bounds.x
  }
  if (!bestH && options.snapGrid && options.gridSize > 0) {
    dy = Math.round(bounds.y / options.gridSize) * options.gridSize - bounds.y
  }

  return { dx, dy, vLines, hLines }
}
