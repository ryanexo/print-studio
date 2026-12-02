/**
 * 几何计算工具：矩形、旋转、选框、缩放手柄的数学。
 * 所有函数均工作在"页面毫米坐标系"（页面左上角为原点，y 轴向下）。
 */

import type { ElementNode } from './types'

import { clamp, round } from './units'

/** 页面坐标点（mm）。 */
export interface Point {
  /** 水平坐标（mm），向右为正。 */
  x: number
  /** 垂直坐标（mm），向下为正。 */
  y: number
}

/** 轴对齐矩形（mm）：`x`/`y` 为左上角。 */
export interface Rect {
  /** 矩形高度（mm）。 */
  height: number
  /** 矩形宽度（mm）。 */
  width: number
  /** 左上角 X 坐标（mm）。 */
  x: number
  /** 左上角 Y 坐标（mm）。 */
  y: number
}

/** 八向缩放手柄标识：四角与四边。 */
export const HANDLE_IDS = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const
/** 八向缩放手柄标识类型，取值见 {@link HANDLE_IDS}。 */
export type HandleId = (typeof HANDLE_IDS)[number]

/** 每个缩放手柄在元素局部坐标系（u = 元素右方向, v = 元素下方向）中的方向分量 */
export const HANDLE_DIRS: Record<HandleId, { u: number; v: number }> = {
  e: { u: 1, v: 0 },
  n: { u: 0, v: -1 },
  ne: { u: 1, v: -1 },
  nw: { u: -1, v: -1 },
  s: { u: 0, v: 1 },
  se: { u: 1, v: 1 },
  sw: { u: -1, v: 1 },
  w: { u: -1, v: 0 },
}

/** 判断两个矩形是否严格相交（仅边界接触不算）。 */
export function rectsIntersect(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  )
}

/** 判断点是否在矩形内（含边界）。 */
export function rectContainsPoint(rect: Rect, point: Point): boolean {
  return (
    point.x >= rect.x &&
    point.x <= rect.x + rect.width &&
    point.y >= rect.y &&
    point.y <= rect.y + rect.height
  )
}

/** 角度归一化到 [-180, 180)，消除连续拖拽累积出的 735° 之类的脏值 */
export function normalizeDegrees(deg: number): number {
  return (((deg % 360) + 540) % 360) - 180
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
    height: halfH * 2,
    width: halfW * 2,
    x: cx - halfW,
    y: cy - halfH,
  }
}

/** 合并矩形集为包围矩形；空数组返回 null。 */
export function unionRects(rects: Rect[]): null | Rect {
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
  return { height: maxY - minY, width: maxX - minX, x: minX, y: minY }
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
  options: {
    /** 固定宽高比；提供时优先于 keepRatio */
    aspectRatio?: number
    /** 保持起始宽高比 */
    keepRatio?: boolean
    /** 最小高度（mm）；缺省 1 */
    minHeight?: number
    /** minWidth / minHeight 的统一回退值 */
    minSize?: number
    /** 最小宽度（mm）；缺省 1 */
    minWidth?: number
  } = {},
): Rect {
  const minWidth = options.minWidth ?? options.minSize ?? 1
  const minHeight = options.minHeight ?? options.minSize ?? 1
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
    width = Math.max(minWidth, start.width + dirs.u * du)
  }
  if (dirs.v !== 0) {
    height = Math.max(minHeight, start.height + dirs.v * dv)
  }

  if (options.aspectRatio || keepRatio) {
    const ratio = options.aspectRatio ?? start.width / start.height
    const scaleX = width / start.width
    const scaleY = height / start.height
    if (dirs.v === 0 || (dirs.u !== 0 && scaleX >= scaleY)) {
      height = Math.max(minHeight, width / ratio)
    } else {
      width = Math.max(minWidth, height * ratio)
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
    height: round(height),
    width: round(width),
    x: round(newCx - width / 2),
    y: round(newCy - height / 2),
  }
}

/** 多选整体缩放：把节点矩形关于锚点做线性缩放 */
export function scaleRectAboutAnchor(
  rect: Rect,
  anchor: Point,
  sx: number,
  sy: number,
): Rect {
  return {
    height: round(Math.max(1, rect.height * sy)),
    width: round(Math.max(1, rect.width * sx)),
    x: round(anchor.x + (rect.x - anchor.x) * sx),
    y: round(anchor.y + (rect.y - anchor.y) * sy),
  }
}

/** 计算从元素顶部中心向上的旋转手柄锚点（页面坐标系） */
export function rotateHandleAnchor(
  rect: Rect,
  rotationDeg: number,
  offsetMm: number,
): Point {
  const rad = (rotationDeg * Math.PI) / 180
  const cx = rect.x + rect.width / 2
  const cy = rect.y
  // 元素的"上方向"在页面坐标系中为 (-sin, -cos)
  return {
    x: cx - Math.sin(rad) * offsetMm,
    y: cy - Math.cos(rad) * offsetMm,
  }
}

/** 把矩形约束到 [1, maxWidth] × [1, maxHeight] 内，位置随之钳制使矩形不越界。 */
export function clampRectToSize(
  rect: Rect,
  maxWidth: number,
  maxHeight: number,
): Rect {
  const width = clamp(rect.width, 1, maxWidth)
  const height = clamp(rect.height, 1, maxHeight)
  const x = clamp(rect.x, 0, maxWidth - width)
  const y = clamp(rect.y, 0, maxHeight - height)
  return { height, width, x, y }
}

/* ------------------------------------------------------------------ */
/* 点驱动几何：线 / 钢笔路径等自由图形（节点真身为 points，            */
/* x/y/width/height 是点集的派生包围盒，rotation 恒为 0）。            */
/* ------------------------------------------------------------------ */

/** 点集的轴对齐包围盒（空点集返回 1×1 的零位矩形，避免调用方判空） */
export function pointsAabb(points: Point[]): Rect {
  if (points.length === 0) {
    return { height: 1, width: 1, x: 0, y: 0 }
  }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const point of points) {
    minX = Math.min(minX, point.x)
    minY = Math.min(minY, point.y)
    maxX = Math.max(maxX, point.x)
    maxY = Math.max(maxY, point.y)
  }
  return { height: maxY - minY, width: maxX - minX, x: minX, y: minY }
}

/** 平移点集（结果按两位小数舍入）。 */
export function translatePoints(
  points: Point[],
  dx: number,
  dy: number,
): Point[] {
  return points.map((point) => {
    return {
      x: round(point.x + dx),
      y: round(point.y + dy),
    }
  })
}

/** 把点集关于锚点做线性缩放（多选整体缩放 / 定界框数值缩放共用） */
export function scalePointsAboutAnchor(
  points: Point[],
  anchor: Point,
  sx: number,
  sy: number,
): Point[] {
  return points.map((point) => {
    return {
      x: round(anchor.x + (point.x - anchor.x) * sx),
      y: round(anchor.y + (point.y - anchor.y) * sy),
    }
  })
}

/** 矩形中心点。 */
export function rectCenter(rect: Rect): Point {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
}

/** 旋转位移向量（deg，顺时针为正），保留计算精度。 */
export function rotateVector(vector: Point, rotationDeg: number): Point {
  const radians = (rotationDeg * Math.PI) / 180
  const cos = Math.cos(radians)
  const sin = Math.sin(radians)
  return {
    x: vector.x * cos - vector.y * sin,
    y: vector.x * sin + vector.y * cos,
  }
}

/** 点绕中心旋转（deg，顺时针为正） */
export function rotatePointAround(
  point: Point,
  center: Point,
  rotationDeg: number,
): Point {
  const offset = rotateVector(
    { x: point.x - center.x, y: point.y - center.y },
    rotationDeg,
  )
  return { x: round(center.x + offset.x), y: round(center.y + offset.y) }
}

/** 点集绕自身包围盒中心整体旋转（deg，顺时针为正），点数不足时不旋转 */
export function rotatePointsAroundAabbCenter(
  points: Point[],
  deltaDeg: number,
): Point[] {
  if (points.length === 0) {
    return points
  }
  const aabb = pointsAabb(points)
  const center = { x: aabb.x + aabb.width / 2, y: aabb.y + aabb.height / 2 }
  return points.map((point) => rotatePointAround(point, center, deltaDeg))
}

/**
 * 点集方向角：首末点连线的方向角（deg，-180 ~ 180，屏幕坐标系 y 向下，
 * 与节点 rotation 同一约定——rotation 每转过 1° 方向角也增加 1°）。
 */
export function pointsDirectionDeg(points: Point[]): number {
  if (points.length < 2) {
    return 0
  }
  const first = points[0]
  const last = points[points.length - 1]
  const deg = (Math.atan2(last.y - first.y, last.x - first.x) * 180) / Math.PI
  return normalizeDegrees(deg)
}

/** 点集首末点的直线距离（线条的「长度」：属性面板宽度字段对线条展示 / 编辑该值） */
export function pointsSpanLength(points: Point[]): number {
  if (points.length < 2) {
    return 0
  }
  const first = points[0]
  const last = points[points.length - 1]
  return Math.hypot(last.x - first.x, last.y - first.y)
}

/* ---------------- 端点网格吸附：让派生几何值精确落在录入值上 ---------------- */
/* 端点按 0.01mm 存储舍入，方向角 / 长度由舍入后的端点反推时会带上尾巴，      */
/* 属性面板会出现 0.9976371791534575 之类的脏值。在末点的网格邻域内搜索最优    */
/* 格点，把派生值残差压到半个格步以内，两位小数展示即与录入值一致。            */

const ENDPOINT_GRID_MM = 0.01

/**
 * 在末点 0.01mm 网格九邻域内选出残差最小的格点（平手保持原地）。
 * 残差由调用方闭包给出：角度类残差需先归一化差值再取绝对值，
 * 否则 ±180° 两侧的线性差会变成 ≈360 的噪声。
 * keep 给出时优先在满足条件的格点中选择（如保持另一几何量的显示值不变），
 * 邻域内无满足者时退回全局最小残差。
 */
function snapEndpointByResidual(
  first: Point,
  last: Point,
  residual: (candidate: Point) => number,
  keep?: (candidate: Point) => boolean,
): Point {
  let best: Point = last
  let bestResidual = residual(last)
  // keep 子集以原点为种子（原点满足 keep 时），保持「平手不动」语义：
  // 残差相等的邻域格点不得挤掉原末点
  let kept: null | Point = keep && keep(last) ? last : null
  let keptResidual = kept ? bestResidual : Infinity
  for (let stepX = -1; stepX <= 1; stepX += 1) {
    for (let stepY = -1; stepY <= 1; stepY += 1) {
      const candidate = {
        x: round(last.x + stepX * ENDPOINT_GRID_MM),
        y: round(last.y + stepY * ENDPOINT_GRID_MM),
      }
      const candidateResidual = residual(candidate)
      if (candidateResidual < bestResidual) {
        best = candidate
        bestResidual = candidateResidual
      }
      // keep 未提供时只走全局最优分支，kept 子集不得参与
      if (!keep) {
        continue
      }
      if (!keep(candidate)) {
        continue
      }
      if (candidateResidual < keptResidual) {
        kept = candidate
        keptResidual = candidateResidual
      }
    }
  }
  return kept ?? best
}

/** 末点网格微调：使首末点方向角最接近 targetDeg（角度录入精确化） */
export function snapSegmentAngle(
  first: Point,
  last: Point,
  targetDeg: number,
  keep?: (candidate: Point) => boolean,
): Point {
  const target = normalizeDegrees(targetDeg)
  return snapEndpointByResidual(
    first,
    last,
    (candidate) => {
      const derived = pointsDirectionDeg([first, candidate])
      return Math.abs(normalizeDegrees(derived - target))
    },
    keep,
  )
}

/** 末点网格微调：使首末点距离最接近 targetLength（长度录入精确化） */
export function snapSegmentLength(
  first: Point,
  last: Point,
  targetLength: number,
  keep?: (candidate: Point) => boolean,
): Point {
  return snapEndpointByResidual(
    first,
    last,
    (candidate) =>
      Math.abs(
        Math.hypot(candidate.x - first.x, candidate.y - first.y) - targetLength,
      ),
    keep,
  )
}

/** 末点理想落点：首点沿方向角 radiusMm 处，舍入到 0.01mm 存储网格 */
function polarEndpoint(
  first: Point,
  angleDeg: number,
  radiusMm: number,
): Point {
  const rad = (angleDeg * Math.PI) / 180
  return {
    x: round(first.x + Math.cos(rad) * radiusMm),
    y: round(first.y + Math.sin(rad) * radiusMm),
  }
}

/**
 * 数值录入：保持首点与方向不变，把末点放到目标长度处。
 * 属性面板「长度」字段编辑线条用：方向取当前显示角度（两位小数）作不变量，
 * 避免上次端点舍入的残差滚进下次方向角造成累积漂移；吸附时优先保持
 * 显示角度不变，使改长度不联动角度。
 */
export function segmentEndpointAtLength(
  first: Point,
  last: Point,
  lengthMm: number,
): Point {
  const angleDeg = round(pointsDirectionDeg([first, last]))
  return snapSegmentLength(
    first,
    polarEndpoint(first, angleDeg, lengthMm),
    lengthMm,
    (candidate) => {
      return (
        round(normalizeDegrees(pointsDirectionDeg([first, candidate])), 2) ===
        round(normalizeDegrees(angleDeg), 2)
      )
    },
  )
}

/**
 * 数值录入：保持首点与长度不变，把末点转到目标方向角。
 * 属性面板「旋转」字段编辑线条用：长度取当前显示长度（两位小数）作不变量，
 * 吸附时优先保持显示长度不变，使改角度不联动长度，吸附策略同上。
 */
export function segmentEndpointAtAngle(
  first: Point,
  last: Point,
  angleDeg: number,
): Point {
  const lengthMm = round(pointsSpanLength([first, last]))
  return snapSegmentAngle(
    first,
    polarEndpoint(first, angleDeg, lengthMm),
    angleDeg,
    (candidate) => {
      return (
        round(Math.hypot(candidate.x - first.x, candidate.y - first.y), 2) ===
        lengthMm
      )
    },
  )
}

/**
 * 角度约束：把 moved 约束到相对 anchor 的 stepDeg 倍数方向上（Shift 画 45° 直线）。
 * 半径取两点的原始距离，方向按象限吸附到最近的约束角。
 */
export function constrainPointToAngle(
  anchor: Point,
  moved: Point,
  stepDeg = 45,
): Point {
  const dx = moved.x - anchor.x
  const dy = moved.y - anchor.y
  if (dx === 0 && dy === 0) {
    return { x: moved.x, y: moved.y }
  }
  const distance = Math.hypot(dx, dy)
  const step = (stepDeg * Math.PI) / 180
  const snapped = Math.round(Math.atan2(dy, dx) / step) * step
  return {
    x: round(anchor.x + Math.cos(snapped) * distance),
    y: round(anchor.y + Math.sin(snapped) * distance),
  }
}

/**
 * 轴对齐意图吸附：moved 落在 anchor 的水平/竖直容差带内时精确取齐，
 * 消除手抖造成的毫米级倾斜（点驱动元素拖拽创建用）。
 * 水平判定优先：线条以横向绘制为主，纵偏移在容差内即视为水平意图。
 */
export function alignPointToAxis(
  anchor: Point,
  moved: Point,
  toleranceMm: number,
): Point {
  const dx = Math.abs(moved.x - anchor.x)
  const dy = Math.abs(moved.y - anchor.y)
  if (dy <= toleranceMm) {
    return { x: moved.x, y: anchor.y }
  }
  if (dx <= toleranceMm) {
    return { x: anchor.x, y: moved.y }
  }
  return moved
}

/** 点到线段的最短距离 */
export function distancePointToSegment(
  point: Point,
  a: Point,
  b: Point,
): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSq = dx * dx + dy * dy
  if (lengthSq === 0) {
    return Math.hypot(point.x - a.x, point.y - a.y)
  }
  // 参数 t 截断到 [0, 1]：垂足落在线段外时取最近端点
  const t = clamp(
    ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSq,
    0,
    1,
  )
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy))
}

/** 线段与轴对齐矩形是否相交（端点在矩形内也算相交） */
export function segmentIntersectsRect(a: Point, b: Point, rect: Rect): boolean {
  const inside = (p: Point) => rectContainsPoint(rect, p)
  if (inside(a) || inside(b)) {
    return true
  }
  // 与四条边分别求交（Liang-Barsky 参数法）
  const edges: [Point, Point][] = [
    [
      { x: rect.x, y: rect.y },
      { x: rect.x + rect.width, y: rect.y },
    ],
    [
      { x: rect.x + rect.width, y: rect.y },
      { x: rect.x + rect.width, y: rect.y + rect.height },
    ],
    [
      { x: rect.x + rect.width, y: rect.y + rect.height },
      { x: rect.x, y: rect.y + rect.height },
    ],
    [
      { x: rect.x, y: rect.y + rect.height },
      { x: rect.x, y: rect.y },
    ],
  ]
  for (const [c, d] of edges) {
    if (segmentsIntersect(a, b, c, d)) {
      return true
    }
  }
  return false
}

/** 线段 AB 与 CD 是否严格相交（含端点接触） */
function segmentsIntersect(a: Point, b: Point, c: Point, d: Point): boolean {
  const d1 = crossProduct(c, d, a)
  const d2 = crossProduct(c, d, b)
  const d3 = crossProduct(a, b, c)
  const d4 = crossProduct(a, b, d)
  if (
    ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) &&
    ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))
  ) {
    return true
  }
  return false
}

function crossProduct(a: Point, b: Point, p: Point): number {
  return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)
}

/** 折线（依次连接的顶点序列）与轴对齐矩形是否相交；少于 2 点时退化为端点包含 */
export function pathIntersectsRect(points: Point[], rect: Rect): boolean {
  if (points.length === 0) {
    return false
  }
  if (points.length === 1) {
    return rectContainsPoint(rect, points[0])
  }
  for (let index = 0; index < points.length - 1; index += 1) {
    if (segmentIntersectsRect(points[index], points[index + 1], rect)) {
      return true
    }
  }
  return false
}

/* ---------------- 点驱动节点的统一补丁助手 ---------------- */
/* 移动 / 缩放 / 数值编辑等既有几何操作全部经这三个入口产生补丁，           */
/* 点驱动元素自动连带点集与包围盒，普通元素退化为普通矩形补丁。            */

/** 参与几何计算的节点字段：允许传入实时节点或交互开始时的几何快照 */
export type NodeGeometry = Pick<
  ElementNode,
  'height' | 'points' | 'rotation' | 'width' | 'x' | 'y'
>

/** 节点几何快照：交互拖拽期间以此为基准计算补丁，避免读到被逐帧修改的响应式节点 */
export function nodeGeometrySnapshot(node: NodeGeometry): NodeGeometry {
  return {
    height: node.height,
    rotation: node.rotation,
    width: node.width,
    x: node.x,
    y: node.y,
    ...(node.points
      ? {
          points: node.points.map((point) => {
            return { x: point.x, y: point.y }
          }),
        }
      : {}),
  }
}

/** 判断节点是否为点驱动（以实际数据为准，能力定义只决定交互形态），收窄 points 为必填 */
export function isPointNode<T extends { points?: Point[] }>(
  node: T,
): node is T & { points: Point[] } {
  return Array.isArray(node.points) && node.points.length > 0
}

/** 由新点集生成完整补丁：points 与包围盒、rotation 一起同步 */
export function pointsNodePatch(
  node: NodeGeometry,
  points: Point[],
): Partial<ElementNode> {
  const aabb = pointsAabb(points)
  return {
    height: round(Math.max(aabb.height, 0)),
    points: points.map((point) => {
      return { x: round(point.x), y: round(point.y) }
    }),
    rotation: 0,
    width: round(Math.max(aabb.width, 0)),
    x: round(aabb.x),
    y: round(aabb.y),
  }
}

/** 平移节点：点驱动元素连带平移点集 */
export function translateNodePatch(
  node: NodeGeometry,
  dx: number,
  dy: number,
): Partial<ElementNode> {
  if (isPointNode(node)) {
    return pointsNodePatch(node, translatePoints(node.points, dx, dy))
  }
  return { x: round(node.x + dx), y: round(node.y + dy) }
}

/** 关于锚点缩放节点：点驱动元素缩放点集，普通元素缩放定界框 */
export function scaleNodePatch(
  node: NodeGeometry,
  anchor: Point,
  sx: number,
  sy: number,
  minSize = 1,
): Partial<ElementNode> {
  if (isPointNode(node)) {
    return pointsNodePatch(
      node,
      scalePointsAboutAnchor(node.points, anchor, sx, sy),
    )
  }
  const scaled = scaleRectAboutAnchor(
    { height: node.height, width: node.width, x: node.x, y: node.y },
    anchor,
    sx,
    sy,
  )
  return {
    height: Math.max(minSize, scaled.height),
    width: Math.max(minSize, scaled.width),
    x: scaled.x,
    y: scaled.y,
  }
}
