/**
 * 对齐与分布的纯计算（对齐 Adobe Illustrator 的 Align 面板）：
 * - 对齐对象：6 种边缘 / 中心对齐；
 * - 分布对象：按边缘或中心点等距，首尾对象不动；
 * - 分布间距：按相邻对象之间的实际空白等距，可指定固定间距。
 *
 * 全部以轴对齐包围盒（AABB）计算，只返回沿所属轴的平移量，不触碰文档模型。
 */

import type { Rect } from './geometry'

import { unionRects } from './geometry'

/**
 * 对齐 / 分布模式：
 * - `'left'` / `'right'` / `'top'` / `'bottom'`：对齐到参照范围的对应边缘；
 * - `'hcenter'` / `'vcenter'`：对齐到参照范围的水平 / 垂直中心。
 */
export type AlignMode =
  'bottom' | 'hcenter' | 'left' | 'right' | 'top' | 'vcenter'

/** 对齐 / 分布计算作用的坐标轴。 */
export type AlignAxis = 'x' | 'y'

/** 间距分布方向：h 为水平间距，v 为垂直间距 */
export type SpacingDirection = 'h' | 'v'

/** 对齐基准：选区范围 / 页面（画板）/ 关键对象 */
export type AlignTarget = 'key' | 'page' | 'selection'

/** 参与对齐 / 分布计算的对象。 */
export interface AlignItem {
  /** 轴对齐包围盒（页面局部坐标，mm）。 */
  box: Rect
  /** 对象的元素 ID，对应 {@link AlignOffsets} 偏移表中的键。 */
  id: string
}

/** 对齐与分布的公共选项。 */
export interface AlignOptions {
  /** `key` 基准的关键对象 ID；不在参与对象内时退化为选区 */
  keyId?: string
  /** `page` 基准的页面范围 */
  pageBounds?: Rect
  /** 对齐基准；缺省为 `'selection'`。 */
  target?: AlignTarget
}

/** 分布间距的选项。 */
export interface DistributeSpacingOptions extends AlignOptions {
  /** 固定间距（mm，可为负）；缺省按范围自动计算 */
  spacing?: null | number
}

/** 各对象沿所属轴的平移量；零位移的对象不出现 */
export type AlignOffsets = Map<string, number>

const MODE_AXIS: Record<AlignMode, AlignAxis> = {
  bottom: 'y',
  hcenter: 'x',
  left: 'x',
  right: 'x',
  top: 'y',
  vcenter: 'y',
}

const EPSILON = 1e-6

/** 返回对齐 / 分布模式作用的坐标轴。 */
export function alignModeAxis(mode: AlignMode): AlignAxis {
  return MODE_AXIS[mode]
}

/** 返回间距分布方向作用的坐标轴。 */
export function spacingDirectionAxis(direction: SpacingDirection): AlignAxis {
  return direction === 'h' ? 'x' : 'y'
}

/** 对象在指定轴上的 [起点, 终点] */
function getAxisSpan(
  box: Rect,
  axis: AlignAxis,
): { end: number; start: number } {
  if (axis === 'x') {
    return { end: box.x + box.width, start: box.x }
  }
  return { end: box.y + box.height, start: box.y }
}

/** 按模式取对象在所属轴上的基准点（边缘或中心） */
function getReferencePoint(box: Rect, mode: AlignMode): number {
  const { end, start } = getAxisSpan(box, MODE_AXIS[mode])
  if (mode === 'left' || mode === 'top') {
    return start
  }
  if (mode === 'right' || mode === 'bottom') {
    return end
  }
  return (start + end) / 2
}

function createAlignOffsets(entries: [string, number][]): AlignOffsets {
  const offsets: AlignOffsets = new Map()
  for (const [id, delta] of entries) {
    if (Math.abs(delta) > EPSILON) {
      offsets.set(id, delta)
    }
  }
  return offsets
}

/**
 * 解析对齐 / 分布的参照范围。
 * 单个对象且基准为选区时，参照页面（与 Illustrator 的「对齐到画板」一致）。
 */
function resolveReference(
  items: AlignItem[],
  options: AlignOptions,
): null | Rect {
  const { keyId, pageBounds, target = 'selection' } = options
  if (
    pageBounds &&
    (target === 'page' || (target === 'selection' && items.length === 1))
  ) {
    return pageBounds
  }
  if (target === 'key') {
    const key = items.find((item) => item.id === keyId)
    if (key) {
      return key.box
    }
  }
  return unionRects(items.map((item) => item.box))
}

/** 基础对齐：把每个对象的基准点移到参照范围的对应位置 */
export function computeAlignOffsets(
  items: AlignItem[],
  mode: AlignMode,
  options: AlignOptions = {},
): AlignOffsets {
  if (items.length === 0) {
    return new Map()
  }
  const reference = resolveReference(items, options)
  if (!reference) {
    return new Map()
  }

  const targetPoint = getReferencePoint(reference, mode)

  return createAlignOffsets(
    items.map((item) => [
      item.id,
      targetPoint - getReferencePoint(item.box, mode),
    ]),
  )
}

/**
 * 分布对象：按基准点（边缘或中心）等距，不保证空隙相等。
 * 基准为选区 / 关键对象时首尾对象不动；基准为页面时首尾对象的外侧边缘贴齐页面边缘。
 * 至少 3 个对象，否则返回 null。
 */
export function computeDistributeOffsets(
  items: AlignItem[],
  mode: AlignMode,
  options: AlignOptions = {},
): AlignOffsets | null {
  if (items.length < 3) {
    return null
  }
  const axis = MODE_AXIS[mode]
  const sorted = items
    .map((item) => {
      return { item, point: getReferencePoint(item.box, mode) }
    })
    .sort((a, b) => a.point - b.point)
  const first = sorted[0]
  const last = sorted[sorted.length - 1]

  let firstPoint = first.point
  let lastPoint = last.point
  if (options.target === 'page' && options.pageBounds) {
    const pageSpan = getAxisSpan(options.pageBounds, axis)
    const firstSpan = getAxisSpan(first.item.box, axis)
    const lastSpan = getAxisSpan(last.item.box, axis)
    firstPoint = pageSpan.start + (first.point - firstSpan.start)
    lastPoint = pageSpan.end - (lastSpan.end - last.point)
  }
  const step = (lastPoint - firstPoint) / (sorted.length - 1)

  return createAlignOffsets(
    sorted.map(({ item, point }, index) => [
      item.id,
      firstPoint + step * index - point,
    ]),
  )
}

/**
 * 分布间距：令相邻对象之间的空白距离相等。
 * - 未指定固定间距：基准为选区 / 关键对象时首尾对象不动，基准为页面时铺满页面；
 *   至少 3 个对象。
 * - 指定固定间距：有关键对象时关键对象不动、其余向两侧排布，否则以最先的对象为起点；
 *   至少 2 个对象。
 * 不足对象数量时返回 null。
 */
export function computeDistributeSpacingOffsets(
  items: AlignItem[],
  direction: SpacingDirection,
  options: DistributeSpacingOptions = {},
): AlignOffsets | null {
  const axis = spacingDirectionAxis(direction)
  const fixedGap =
    typeof options.spacing === 'number' && Number.isFinite(options.spacing)
      ? options.spacing
      : null
  if (items.length < (fixedGap === null ? 3 : 2)) {
    return null
  }

  const sorted = items
    .map((item) => {
      return { item, ...getAxisSpan(item.box, axis) }
    })
    .sort((a, b) => a.start - b.start || a.end - b.end)
  const sizes = sorted.map((entry) => entry.end - entry.start)

  // 各对象新的起点
  const starts: number[] = []
  if (fixedGap === null) {
    const first = sorted[0]
    const last = sorted[sorted.length - 1]
    let rangeStart = first.start
    let rangeEnd = last.end
    if (options.target === 'page' && options.pageBounds) {
      const pageSpan = getAxisSpan(options.pageBounds, axis)
      rangeStart = pageSpan.start
      rangeEnd = pageSpan.end
    }
    const totalSize = sizes.reduce((sum, size) => sum + size, 0)
    const gap = (rangeEnd - rangeStart - totalSize) / (sorted.length - 1)
    let cursor = rangeStart
    for (const size of sizes) {
      starts.push(cursor)
      cursor += size + gap
    }
  } else {
    const keyIndex =
      options.target === 'key'
        ? sorted.findIndex((entry) => entry.item.id === options.keyId)
        : -1
    const anchorIndex = keyIndex === -1 ? 0 : keyIndex
    starts[anchorIndex] = sorted[anchorIndex].start
    for (let index = anchorIndex + 1; index < sorted.length; index++) {
      starts[index] = starts[index - 1] + sizes[index - 1] + fixedGap
    }
    for (let index = anchorIndex - 1; index >= 0; index--) {
      starts[index] = starts[index + 1] - fixedGap - sizes[index]
    }
  }

  return createAlignOffsets(
    sorted.map((entry, index) => [entry.item.id, starts[index] - entry.start]),
  )
}
