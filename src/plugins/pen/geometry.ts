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

function cubicValue(
  start: number,
  outgoing: number,
  incoming: number,
  end: number,
  t: number,
): number {
  const remaining = 1 - t
  return (
    remaining ** 3 * start +
    3 * remaining ** 2 * t * outgoing +
    3 * remaining * t ** 2 * incoming +
    t ** 3 * end
  )
}

/** 三次贝塞尔曲线的内部极值；退化为二次或直线时同样适用。 */
function cubicExtrema(
  start: number,
  outgoing: number,
  incoming: number,
  end: number,
): number[] {
  const a = -start + 3 * outgoing - 3 * incoming + end
  const b = 2 * (start - 2 * outgoing + incoming)
  const c = outgoing - start
  const tolerance =
    Number.EPSILON * Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) * 8
  let roots: number[] = []
  if (Math.abs(a) <= tolerance) {
    if (Math.abs(b) > tolerance) {
      roots = [-c / b]
    }
  } else {
    const discriminant = b * b - 4 * a * c
    if (discriminant >= 0) {
      // 避免两个相近数相减导致其中一个根丢失精度。
      const q = -0.5 * (b + (b < 0 ? -1 : 1) * Math.sqrt(discriminant))
      roots = q === 0 ? [-b / (2 * a)] : [q / a, c / q]
    }
  }
  return roots
    .filter((t) => t > 0 && t < 1)
    .map((t) => cubicValue(start, outgoing, incoming, end, t))
}

/** 按实际路径定界，控制手柄可以位于局部定界框外。 */
export function createPenPatch(
  anchors: PenAnchor[],
  closed: boolean,
  appearance: Record<string, unknown> = {},
): Pick<ElementNode, 'height' | 'props' | 'rotation' | 'width' | 'x' | 'y'> {
  const points = anchors.map((anchor) => anchor.point)
  const count = closed ? anchors.length : anchors.length - 1
  for (let index = 0; index < count; index += 1) {
    const start = anchors[index]
    const end = anchors[(index + 1) % anchors.length]
    for (const axis of ['x', 'y'] as const) {
      for (const value of cubicExtrema(
        start.point[axis],
        start.outgoing[axis],
        end.incoming[axis],
        end.point[axis],
      )) {
        points.push({ ...start.point, [axis]: value })
      }
    }
  }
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
      fill: appearance.fill ?? 'none',
      stroke: appearance.stroke ?? '#333333',
      strokeWidth: appearance.strokeWidth ?? 0.4,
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
