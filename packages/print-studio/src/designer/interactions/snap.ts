/**
 * 吸附计算：元素边/中心、参考线、网格三级吸附。
 * 输入输出均使用页面毫米坐标系。
 * - computeSnap：整体移动（包围盒左/中/右、上/中/下三条移动线全参与）；
 * - computeEdgeSnap：缩放（仅被拖动的那条边参与，冻结轴不吸附），
 *   供拖动选择框 / 定界框手柄时使用。
 */

import type { ElementRegistry } from '../../core/element-registry'
import type { Point, Rect } from '../../core/geometry'
import type { PageNode } from '../../core/types'

import { getElementLayoutBounds } from '../../core/layout-bounds'
import { getPageContentRect } from '../../core/page-layout'
import { round } from '../../core/units'

/** 吸附计算选项。 */
export interface SnapOptions {
  /** 元素注册表，用于计算元素的布局包围盒 */
  elements?: ElementRegistry
  /** 网格间距，单位 mm */
  gridSize: number
  /** 是否启用对其他可见元素边缘与中心的吸附 */
  snapElements: boolean
  /** 是否在未命中元素或参考线时回退到网格吸附 */
  snapGrid: boolean
  /** 是否启用对页面参考线的吸附 */
  snapGuides: boolean
  /** 是否启用对页面页边距内容区边界的吸附 */
  snapMargins?: boolean
  /** 吸附触发距离阈值，单位 mm（通常由 4px 按当前画布缩放换算） */
  threshold: number
}

/** 整体移动吸附的计算结果。 */
export interface SnapResult {
  /** 水平方向的吸附修正偏移量，单位 mm */
  dx: number
  /** 垂直方向的吸附修正偏移量，单位 mm */
  dy: number
  /** 命中的水平吸附目标线位置列表（页面 y 坐标，单位 mm），用于绘制吸附提示线 */
  hLines: number[]
  /** 命中的竖直吸附目标线位置列表（页面 x 坐标，单位 mm），用于绘制吸附提示线 */
  vLines: number[]
}

/** 4 CSS px 换算为毫米的吸附触发阈值（随画布缩放变化） */
export function snapThresholdMm(zoom: number): number {
  return 4 / ((96 / 25.4) * zoom)
}

/** 吸附目标线集合：v 为竖直线（x 值），h 为水平线（y 值） */
interface SnapTargets {
  h: number[]
  v: number[]
}

/** 收集吸附目标：页面边/中心 + 其他元素边/中心 + 参考线 */
function collectTargets(
  page: PageNode,
  excludeIds: Set<string>,
  options: SnapOptions,
): SnapTargets {
  const v: number[] = [0, page.width / 2, page.width]
  const h: number[] = [0, page.height / 2, page.height]

  if (options.snapMargins) {
    const contentRect = getPageContentRect(page)
    v.push(contentRect.x, contentRect.x + contentRect.width)
    h.push(contentRect.y, contentRect.y + contentRect.height)
  }

  if (options.snapElements) {
    for (const node of page.elements) {
      if (excludeIds.has(node.id) || !node.visible) {
        continue
      }
      const aabb = getElementLayoutBounds(node, options.elements)
      v.push(aabb.x, aabb.x + aabb.width / 2, aabb.x + aabb.width)
      h.push(aabb.y, aabb.y + aabb.height / 2, aabb.y + aabb.height)
    }
  }
  if (options.snapGuides) {
    for (const guide of page.guides) {
      if (guide.orientation === 'vertical') {
        v.push(guide.position)
      } else {
        h.push(guide.position)
      }
    }
  }
  return { h, v }
}

/** 在移动点与目标点中挑选阈值内最近的一条（无命中返回 null） */
function pickBest(
  points: number[],
  targets: number[],
  threshold: number,
): null | { delta: number; dist: number; line: number } {
  let best: null | { delta: number; dist: number; line: number } = null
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

export function computeSnap(
  bounds: Rect,
  page: PageNode,
  excludeIds: Set<string>,
  options: SnapOptions,
  axis?: 'x' | 'y',
): SnapResult {
  const { h: hTargets, v: vTargets } = collectTargets(page, excludeIds, options)

  const bestV =
    axis === 'y'
      ? null
      : pickBest(
          [bounds.x, bounds.x + bounds.width / 2, bounds.x + bounds.width],
          vTargets,
          options.threshold,
        )
  const bestH =
    axis === 'x'
      ? null
      : pickBest(
          [bounds.y, bounds.y + bounds.height / 2, bounds.y + bounds.height],
          hTargets,
          options.threshold,
        )

  let dx = bestV?.delta ?? 0
  let dy = bestH?.delta ?? 0
  const vLines = bestV ? [bestV.line] : []
  const hLines = bestH ? [bestH.line] : []

  // 元素/参考线未命中时回退到网格吸附
  if (!bestV && axis !== 'y') {
    dx = gridDelta(bounds.x, options)
  }
  if (!bestH && axis !== 'x') {
    dy = gridDelta(bounds.y, options)
  }

  return { dx, dy, hLines, vLines }
}

/** 调整尺寸时单边吸附的计算结果。 */
export interface EdgeSnapResult {
  /** 水平移动边的吸附修正偏移量，单位 mm（该轴冻结时为 0） */
  dx: number
  /** 垂直移动边的吸附修正偏移量，单位 mm（该轴冻结时为 0） */
  dy: number
  /** 命中的水平吸附目标线位置列表（页面 y 坐标，单位 mm），用于绘制吸附提示线 */
  hLines: number[]
  /** 命中的竖直吸附目标线位置列表（页面 x 坐标，单位 mm），用于绘制吸附提示线 */
  vLines: number[]
}

/**
 * 缩放吸附：仅把"正在移动的边"吸附到目标线（元素边/中心、参考线、页面边/中心）。
 * movingX / movingY 为该边当前的页面坐标；null 表示该轴没有移动边（完全冻结，不参与吸附）。
 * 固定锚边与矩形中心不作为吸附源，避免拖动手柄时锚点漂移。
 */
export function computeEdgeSnap(
  movingX: null | number,
  movingY: null | number,
  page: PageNode,
  excludeIds: Set<string>,
  options: SnapOptions,
): EdgeSnapResult {
  const { h: hTargets, v: vTargets } = collectTargets(page, excludeIds, options)

  const bestV =
    movingX === null ? null : pickBest([movingX], vTargets, options.threshold)
  const bestH =
    movingY === null ? null : pickBest([movingY], hTargets, options.threshold)

  const dx =
    bestV?.delta ?? (movingX === null ? 0 : gridDelta(movingX, options))
  const dy =
    bestH?.delta ?? (movingY === null ? 0 : gridDelta(movingY, options))

  return {
    dx,
    dy,
    hLines: bestH ? [bestH.line] : [],
    vLines: bestV ? [bestV.line] : [],
  }
}

/** 点驱动元素单点吸附的计算结果。 */
export interface PointSnapResult {
  /** 命中的水平吸附目标线位置列表（页面 y 坐标，单位 mm），用于绘制吸附提示线 */
  hLines: number[]
  /** 命中的竖直吸附目标线位置列表（页面 x 坐标，单位 mm），用于绘制吸附提示线 */
  vLines: number[]
  /** 吸附并舍入后的页面 X 坐标，单位 mm */
  x: number
  /** 吸附并舍入后的页面 Y 坐标，单位 mm */
  y: number
}

/** 筛选几何约束生效后，仍在最终点位置上的吸附提示线。 */
export function pointSnapLines(
  { hLines, vLines }: PointSnapResult,
  point: Point,
): { h: number[]; v: number[] } {
  return {
    h: hLines.filter((position) => round(position) === point.y),
    v: vLines.filter((position) => round(position) === point.x),
  }
}

/**
 * 点吸附：点驱动元素拖动顶点用。把单个点吸附到目标线（元素边/中心、
 * 参考线、页面边/中心），未命中时回退网格。语义与 computeEdgeSnap 一致，
 * 只是吸附源从"移动边"换成"移动点"。
 */
export function computePointSnap(
  point: { x: number; y: number },
  page: PageNode,
  excludeIds: Set<string>,
  options: SnapOptions,
): PointSnapResult {
  const { h: hTargets, v: vTargets } = collectTargets(page, excludeIds, options)

  const bestV = pickBest([point.x], vTargets, options.threshold)
  const bestH = pickBest([point.y], hTargets, options.threshold)

  return {
    hLines: bestH ? [bestH.line] : [],
    vLines: bestV ? [bestV.line] : [],
    x: round(point.x + (bestV?.delta ?? gridDelta(point.x, options))),
    y: round(point.y + (bestH?.delta ?? gridDelta(point.y, options))),
  }
}
