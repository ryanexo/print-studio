import type { Point } from '@/core/geometry'
import type { ElementNode } from '@/core/types'

export interface PenAnchor {
  incoming: Point
  outgoing: Point
  point: Point
}

export interface PenPath {
  anchors: PenAnchor[]
  closed: boolean
  viewHeight: number
  viewWidth: number
}

export function createAnchor(point: Point): PenAnchor {
  return { incoming: { ...point }, outgoing: { ...point }, point: { ...point } }
}

export function penPathData(anchors: PenAnchor[], closed = false): string {
  const first = anchors[0]
  if (!first) {
    return ''
  }
  const commands = [`M ${first.point.x} ${first.point.y}`]
  const count = closed ? anchors.length : anchors.length - 1
  for (let index = 0; index < count; index += 1) {
    const start = anchors[index]
    const end = anchors[(index + 1) % anchors.length]
    commands.push(
      `C ${start.outgoing.x} ${start.outgoing.y} ${end.incoming.x} ${end.incoming.y} ${end.point.x} ${end.point.y}`,
    )
  }
  if (closed) {
    commands.push('Z')
  }
  return commands.join(' ')
}

export function readPenPath(props: Record<string, unknown>): PenPath {
  const anchors = Array.isArray(props.anchors) ? props.anchors : []
  return {
    anchors: anchors.filter((anchor): anchor is PenAnchor => isAnchor(anchor)),
    closed: props.closed === true,
    viewHeight: positiveNumber(props.viewHeight, 1),
    viewWidth: positiveNumber(props.viewWidth, 1),
  }
}

function positiveNumber(value: unknown, fallback: number): number {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : fallback
}

function isPoint(value: unknown): value is Point {
  return (
    typeof value === 'object' &&
    value !== null &&
    'x' in value &&
    'y' in value &&
    Number.isFinite(value.x) &&
    Number.isFinite(value.y)
  )
}

function isAnchor(value: unknown): value is PenAnchor {
  return (
    typeof value === 'object' &&
    value !== null &&
    'point' in value &&
    'incoming' in value &&
    'outgoing' in value &&
    isPoint(value.point) &&
    isPoint(value.incoming) &&
    isPoint(value.outgoing)
  )
}

/** 控制点凸包作为定界框，局部坐标随已有元素变换一起缩放。 */
export function createPenPatch(
  anchors: PenAnchor[],
  closed: boolean,
): Pick<ElementNode, 'height' | 'props' | 'rotation' | 'width' | 'x' | 'y'> {
  const points = anchors.flatMap((anchor) => [
    anchor.point,
    anchor.incoming,
    anchor.outgoing,
  ])
  const padding = 0.5
  const x = Math.min(...points.map((point) => point.x)) - padding
  const y = Math.min(...points.map((point) => point.y)) - padding
  const width = Math.max(...points.map((point) => point.x)) - x + padding
  const height = Math.max(...points.map((point) => point.y)) - y + padding
  function local(point: Point): Point {
    return { x: point.x - x, y: point.y - y }
  }
  return {
    height,
    props: {
      anchors: anchors.map((anchor) => {
        return {
          incoming: local(anchor.incoming),
          outgoing: local(anchor.outgoing),
          point: local(anchor.point),
        }
      }),
      closed,
      fill: 'none',
      stroke: '#333333',
      strokeWidth: 0.4,
      viewHeight: height,
      viewWidth: width,
    },
    rotation: 0,
    width,
    x,
    y,
  }
}

export function penStrokeWidth(props: Record<string, unknown>): number {
  return positiveNumber(props.strokeWidth, 0.4)
}
