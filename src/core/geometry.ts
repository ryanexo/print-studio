/**
 * 几何计算工具：矩形、旋转、选框、缩放手柄的数学。
 * 所有函数均工作在"页面毫米坐标系"（页面左上角为原点，y 轴向下）。
 */

import { clamp, round } from './units'

export interface Point {
  x: number
  y: number
}

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export const HANDLE_IDS = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const
export type HandleId = (typeof HANDLE_IDS)[number]

/** 每个缩放手柄在元素局部坐标系（u = 元素右方向, v = 元素下方向）中的方向分量 */
const HANDLE_DIRS: Record<HandleId, { u: number, v: number }> = {
  nw: { u: -1, v: -1 },
  n: { u: 0, v: -1 },
  ne: { u: 1, v: -1 },
  e: { u: 1, v: 0 },
  se: { u: 1, v: 1 },
  s: { u: 0, v: 1 },
  sw: { u: -1, v: 1 },
  w: { u: -1, v: 0 },
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width
    && a.x + a.width > b.x
    && a.y < b.y + b.height
    && a.y + a.height > b.y
}

export function rectContainsPoint(rect: Rect, point: Point): boolean {
  return point.x >= rect.x
    && point.x <= rect.x + rect.width
    && point.y >= rect.y
    && point.y <= rect.y + rect.height
}

/** 角度归一化到 [-180, 180)，消除连续拖拽累积出的 735° 之类的脏值 */
export function normalizeDegrees(deg: number): number {
  return ((deg % 360) + 540) % 360 - 180
}

/** 旋转后元素在页面坐标系中的轴对齐包围盒（AABB） */
export function rotatedAabb(rect: Rect, rotationDeg: number): Rect {
  const rad = (rotationDeg * Math.PI) / 180
  const cos = Math.abs(Math.cos(rad))
  const sin = Math.abs(Math.sin(rad))
  const cx = rect.x + rect.width / 2
  const cy = rect.y + rect.height / 2
  const halfW = (rect.width / 2) * cos + (rect.height / 2) * sin
  const halfH = (rect.width / 2) * sin + (rect.height / 2) * cos
  return {
    x: cx - halfW,
    y: cy - halfH,
    width: halfW * 2,
    height: halfH * 2,
  }
}

export function unionRects(rects: Rect[]): Rect | null {
  if (rects.length === 0) {
    return null
  }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const rect of rects) {
    minX = Math.min(minX, rect.x)
    minY = Math.min(minY, rect.y)
    maxX = Math.max(maxX, rect.x + rect.width)
    maxY = Math.max(maxY, rect.y + rect.height)
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

/**
 * 拖拽缩放手柄时计算元素新矩形。
 *
 * 关键点：元素绕自身中心旋转，锚点（与被拖手柄相对的边/角）在页面坐标系
 * 中保持不动。算法先把手柄位移从页面坐标系旋转变换到元素局部坐标系
 * （u/v 轴），得到新宽高，再由固定锚点反推新中心，最后换回页面坐标系。
 */
export function resizeRectByHandle(
  start: Rect,
  rotationDeg: number,
  handle: HandleId,
  mouse: Point,
  startMouse: Point,
  options: { keepRatio?: boolean, minSize?: number } = {},
): Rect {
  const minSize = options.minSize ?? 1
  const keepRatio = options.keepRatio ?? false
  const rad = (rotationDeg * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const dirs = HANDLE_DIRS[handle]

  const dx = mouse.x - startMouse.x
  const dy = mouse.y - startMouse.y
  // 把页面坐标系的位移投影到元素局部坐标系
  const du = dx * cos + dy * sin
  const dv = -dx * sin + dy * cos

  let width = start.width
  let height = start.height
  if (dirs.u !== 0) {
    width = Math.max(minSize, start.width + dirs.u * du)
  }
  if (dirs.v !== 0) {
    height = Math.max(minSize, start.height + dirs.v * dv)
  }

  if (keepRatio && dirs.u !== 0 && dirs.v !== 0) {
    const ratio = start.width / start.height
    const scaleX = width / start.width
    const scaleY = height / start.height
    if (scaleX >= scaleY) {
      height = Math.max(minSize, width / ratio)
    }
    else {
      width = Math.max(minSize, height * ratio)
    }
  }

  // 锚点（对角/对边）在局部坐标系中相对旧中心的位置
  const anchorU = -dirs.u * (start.width / 2)
  const anchorV = -dirs.v * (start.height / 2)
  const startCx = start.x + start.width / 2
  const startCy = start.y + start.height / 2
  // 锚点在页面坐标系中的世界位置（拖拽期间保持不动）
  const anchorX = startCx + anchorU * cos - anchorV * sin
  const anchorY = startCy + anchorU * sin + anchorV * cos

  // 新中心相对固定锚点的局部偏移：沿拖拽方向半个新宽/新高
  const newCenterU = dirs.u !== 0 ? (dirs.u * width) / 2 : 0
  const newCenterV = dirs.v !== 0 ? (dirs.v * height) / 2 : 0
  const newCx = anchorX + newCenterU * cos - newCenterV * sin
  const newCy = anchorY + newCenterU * sin + newCenterV * cos

  return {
    x: round(newCx - width / 2),
    y: round(newCy - height / 2),
    width: round(width),
    height: round(height),
  }
}

/** 多选整体缩放：把节点矩形关于锚点做线性缩放 */
export function scaleRectAboutAnchor(rect: Rect, anchor: Point, sx: number, sy: number): Rect {
  return {
    x: round(anchor.x + (rect.x - anchor.x) * sx),
    y: round(anchor.y + (rect.y - anchor.y) * sy),
    width: round(Math.max(1, rect.width * sx)),
    height: round(Math.max(1, rect.height * sy)),
  }
}

/** 计算从元素顶部中心向上的旋转手柄锚点（页面坐标系） */
export function rotateHandleAnchor(rect: Rect, rotationDeg: number, offsetMm: number): Point {
  const rad = (rotationDeg * Math.PI) / 180
  const cx = rect.x + rect.width / 2
  const cy = rect.y
  // 元素的"上方向"在页面坐标系中为 (-sin, -cos)
  return {
    x: cx - Math.sin(rad) * offsetMm,
    y: cy - Math.cos(rad) * offsetMm,
  }
}

export function clampRectToSize(rect: Rect, maxWidth: number, maxHeight: number): Rect {
  const width = clamp(rect.width, 1, maxWidth)
  const height = clamp(rect.height, 1, maxHeight)
  const x = clamp(rect.x, 0, maxWidth - width)
  const y = clamp(rect.y, 0, maxHeight - height)
  return { x, y, width, height }
}
