import type { Point } from '../../core/geometry'
import type { ElementNode } from '../../core/types'
import type { ElementPatch } from '../../designer-types'
import type { PenAnchor } from '../../elements/pen/geometry'

import {
  createAnchor,
  createPenPageTransform,
  createPenPatch,
  readPenPath,
} from '../../elements/pen/geometry'

/** 钢笔路径锚点上可拖动的控制点键名（`'point'`、`'incoming'` 或 `'outgoing'`）。 */
export type PenControl = keyof PenAnchor

/** 钢笔路径上距离目标坐标最近的线段命中结果。 */
export interface PenSegmentHit {
  /** 命中线段的起始锚点索引（闭合线段时为末锚点索引） */
  index: number
  /** 命中点在路径坐标系中的坐标 */
  point: Point
  /** 命中点在三次贝塞尔线段上的参数 `t`（范围 `[0, 1]`） */
  t: number
}

function interpolate(start: Point, end: Point, t: number): Point {
  return {
    x: start.x + (end.x - start.x) * t,
    y: start.y + (end.y - start.y) * t,
  }
}

function segmentPoint(start: PenAnchor, end: PenAnchor, t: number): Point {
  const first = interpolate(start.point, start.outgoing, t)
  const middle = interpolate(start.outgoing, end.incoming, t)
  const last = interpolate(end.incoming, end.point, t)
  return interpolate(
    interpolate(first, middle, t),
    interpolate(middle, last, t),
    t,
  )
}

/**
 * 近似查找指定坐标在贝塞尔路径上的最近位置，跳过退化为点的线段。
 * @param anchors - 与查询坐标处于同一坐标系的锚点。
 * @param closed - 是否包含末锚点到首锚点的线段。
 * @param point - 待投影的坐标。
 * @returns 最近的位置。没有有效线段时返回 `undefined`。
 * @example
 * ```ts
 * const hit = closestPenSegment(anchors, false, { x: 10, y: 20 })
 * ```
 */
export function closestPenSegment(
  anchors: readonly PenAnchor[],
  closed: boolean,
  point: Point,
): PenSegmentHit | undefined {
  let best: PenSegmentHit | undefined
  let bestDistance = Infinity
  const count = closed ? anchors.length : anchors.length - 1
  const samples = 40
  for (let index = 0; index < count; index++) {
    const start = anchors[index]
    const end = anchors[(index + 1) % anchors.length]
    if (
      [start.outgoing, end.incoming, end.point].every(
        (control) => control.x === start.point.x && control.y === start.point.y,
      )
    ) {
      continue
    }

    function distance(t: number): number {
      const candidate = segmentPoint(start, end, t)
      return (candidate.x - point.x) ** 2 + (candidate.y - point.y) ** 2
    }
    function consider(t: number, candidateDistance: number): void {
      if (candidateDistance < bestDistance) {
        bestDistance = candidateDistance
        best = { index, point: segmentPoint(start, end, t), t }
      }
    }

    const distances = Array.from({ length: samples + 1 }, (_, sample) =>
      distance(sample / samples),
    )
    consider(0, distances[0])
    consider(1, distances[samples])
    for (let sample = 0; sample <= samples; sample++) {
      if (
        distances[sample] > (distances[sample - 1] ?? Infinity) ||
        distances[sample] > (distances[sample + 1] ?? Infinity)
      ) {
        continue
      }
      let left = Math.max(0, (sample - 1) / samples)
      let right = Math.min(1, (sample + 1) / samples)
      for (let iteration = 0; iteration < 24; iteration++) {
        const first = left + (right - left) / 3
        const second = right - (right - left) / 3
        if (distance(first) < distance(second)) {
          right = second
        } else {
          left = first
        }
      }
      const candidateT = (left + right) / 2
      consider(candidateT, distance(candidateT))
    }
  }
  return best
}

/**
 * 在指定贝塞尔线段内部插入锚点，保留原曲线形状。
 * @param anchors - 原路径锚点。
 * @param index - 线段起始锚点索引。闭合线段使用末锚点索引。
 * @param t - 线段内部的贝塞尔参数，须大于 0 且小于 1。
 * @returns 插入锚点并调整相邻控制柄后的锚点序列。
 * @example
 * ```ts
 * const updated = splitPenSegment(anchors, 0, 0.5)
 * ```
 */
export function splitPenSegment(
  anchors: readonly PenAnchor[],
  index: number,
  t: number,
): PenAnchor[] {
  const next = (index + 1) % anchors.length
  const start = anchors[index]
  const end = anchors[next]
  const first = interpolate(start.point, start.outgoing, t)
  const middle = interpolate(start.outgoing, end.incoming, t)
  const last = interpolate(end.incoming, end.point, t)
  const incoming = interpolate(first, middle, t)
  const outgoing = interpolate(middle, last, t)
  const point = interpolate(incoming, outgoing, t)
  const result = [...anchors]
  result[index] = { ...start, outgoing: first }
  result[next] = { ...end, incoming: last }
  result.splice(index + 1, 0, { incoming, outgoing, point })
  return result
}

export function penPointFromPage(node: ElementNode, point: Point): Point {
  const path = readPenPath(node.props)
  const radians = (node.rotation * Math.PI) / 180
  const x = point.x - node.x - node.width / 2
  const y = point.y - node.y - node.height / 2
  return {
    x:
      ((x * Math.cos(radians) + y * Math.sin(radians)) / node.width + 0.5) *
      path.viewWidth,
    y:
      ((-x * Math.sin(radians) + y * Math.cos(radians)) / node.height + 0.5) *
      path.viewHeight,
  }
}

export function movePenControl(
  anchor: PenAnchor,
  control: PenControl,
  point: Point,
  independent: boolean,
): PenAnchor {
  const result = {
    incoming: { ...anchor.incoming },
    outgoing: { ...anchor.outgoing },
    point: { ...anchor.point },
  }
  result[control] = point
  if (control === 'point') {
    for (const handle of ['incoming', 'outgoing'] as const) {
      result[handle] = {
        x: anchor[handle].x + point.x - anchor.point.x,
        y: anchor[handle].y + point.y - anchor.point.y,
      }
    }
  } else if (!independent) {
    const opposite = control === 'incoming' ? 'outgoing' : 'incoming'
    result[opposite] = {
      x: 2 * anchor.point.x - point.x,
      y: 2 * anchor.point.y - point.y,
    }
  }
  return result
}

export function resetPenAnchor(anchor: PenAnchor): PenAnchor {
  const { incoming, outgoing, point } = anchor
  if (
    incoming.x === point.x &&
    incoming.y === point.y &&
    outgoing.x === point.x &&
    outgoing.y === point.y
  ) {
    return anchor
  }
  return createAnchor(point)
}

/** 重新定界时保持已有缩放和旋转，让未修改的锚点在页面上保持原位。 */
export function createPenEditPatch(
  node: ElementNode,
  anchors: PenAnchor[],
): ElementPatch {
  const path = readPenPath(node.props)
  const patch = createPenPatch(anchors, path.closed)
  const { toPage } = createPenPageTransform(node, path)
  const center = toPage({
    x: patch.x + patch.width / 2,
    y: patch.y + patch.height / 2,
  })
  const width = (patch.width / path.viewWidth) * node.width
  const height = (patch.height / path.viewHeight) * node.height
  return {
    height,
    props: {
      ...node.props,
      anchors: patch.props.anchors,
      viewHeight: patch.height,
      viewWidth: patch.width,
    },
    width,
    x: center.x - width / 2,
    y: center.y - height / 2,
  }
}
