import type { Point, Rect } from '../../core/geometry'
import type { ElementNode } from '../../core/types'

import { pointsAabb } from '../../core/geometry'
import { isNoColor } from '../../core/render/color'

/**
 * 钢笔路径锚点：锚点位置与两侧控制手柄，
 * 坐标为路径局部视口坐标（viewWidth × viewHeight，单位 mm）。
 */
export interface PenAnchor {
  /** 进入该锚点的控制手柄位置。 */
  incoming: Point
  /** 离开该锚点的控制手柄位置。 */
  outgoing: Point
  /** 锚点位置。 */
  point: Point
}

/** 归一化后的钢笔路径数据，由元素属性经 {@link readPenPath} 解析校验得出。 */
export interface PenPath {
  /** 贝塞尔锚点序列。 */
  anchors: PenAnchor[]
  /** 是否闭合路径（首尾锚点相连，可按 fill 填充）。 */
  closed: boolean
  /** 路径局部视口高度（mm），锚点坐标基于该视口。 */
  viewHeight: number
  /** 路径局部视口宽度（mm），锚点坐标基于该视口。 */
  viewWidth: number
}

/** 创建控制手柄收拢于锚点自身的初始锚点。 */
export function createAnchor(point: Point): PenAnchor {
  return { incoming: { ...point }, outgoing: { ...point }, point: { ...point } }
}

/** 将锚点序列序列化为 SVG `path` 的 `d` 属性（三次贝塞尔曲线命令）。 */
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

/**
 * 从元素属性读取并校验钢笔路径：过滤非法锚点，
 * 视口尺寸非法时回退 1 × 1 mm，closed 仅在显式 `true` 时成立。
 */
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
function penPathBounds(anchors: PenAnchor[], closed: boolean): Rect {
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
  return pointsAabb(points)
}

/**
 * 创建路径局部坐标 → 页面坐标（mm）的变换：先按节点尺寸相对视口缩放，
 * 再绕节点中心旋转。返回缩放 / 旋转参数与逐点变换函数 toPage。
 */
export function createPenPageTransform(
  node: ElementNode,
  path: Pick<PenPath, 'viewHeight' | 'viewWidth'>,
) {
  const radians = (node.rotation * Math.PI) / 180
  const scaleX = node.width / path.viewWidth
  const scaleY = node.height / path.viewHeight
  const cos = Math.cos(radians)
  const sin = Math.sin(radians)

  function toPage(point: Point): Point {
    const x = (point.x - path.viewWidth / 2) * scaleX
    const y = (point.y - path.viewHeight / 2) * scaleY
    return {
      x: node.x + node.width / 2 + x * cos - y * sin,
      y: node.y + node.height / 2 + x * sin + y * cos,
    }
  }

  return { cos, scaleX, scaleY, sin, toPage }
}

/** 把路径局部坐标点换算为页面坐标（mm），计入节点缩放与旋转。 */
export function penPointToPage(node: ElementNode, point: Point): Point {
  return createPenPageTransform(node, readPenPath(node.props)).toPage(point)
}

/**
 * 钢笔路径的排版边界（页面毫米坐标轴对齐包围盒）：按曲线实际极值定界
 * （控制手柄可位于节点矩形外），有描边时外扩描边半径；
 * 无可见笔画或锚点数量不足时返回 undefined（回退节点矩形）。
 */
export function getPenLayoutBounds(node: ElementNode): Rect | undefined {
  const path = readPenPath(node.props)
  const hasStroke = !isNoColor(node.props.stroke ?? '#333333')
  const hasFill = path.closed && !isNoColor(node.props.fill)
  if ((!hasStroke && !hasFill) || path.anchors.length < (path.closed ? 1 : 2)) {
    return undefined
  }

  const { cos, scaleX, scaleY, sin, toPage } = createPenPageTransform(
    node,
    path,
  )
  const anchors = path.anchors.map(({ incoming, outgoing, point }) => {
    return {
      incoming: toPage(incoming),
      outgoing: toPage(outgoing),
      point: toPage(point),
    }
  })
  const bounds = penPathBounds(anchors, path.closed)
  if (!hasStroke) {
    return bounds
  }

  // 圆端点和圆连接的描边随 SVG 视口缩放和旋转，圆在页面上成为椭圆。
  const radius = penStrokeWidth(node.props) / 2
  const padX = radius * Math.hypot(scaleX * cos, scaleY * sin)
  const padY = radius * Math.hypot(scaleX * sin, scaleY * cos)
  return {
    height: bounds.height + 2 * padY,
    width: bounds.width + 2 * padX,
    x: bounds.x - padX,
    y: bounds.y - padY,
  }
}

/**
 * 由锚点序列生成钢笔元素补丁：按路径实际极值外扩 0.5 mm 余量确定节点
 * 矩形与局部视口，锚点坐标平移为相对节点左上角的局部坐标，rotation 恒为 0。
 * 钢笔绘制完成与编辑提交时使用。
 */
export function createPenPatch(
  anchors: PenAnchor[],
  closed: boolean,
  appearance: Record<string, unknown> = {},
): Pick<ElementNode, 'height' | 'props' | 'rotation' | 'width' | 'x' | 'y'> {
  const bounds = penPathBounds(anchors, closed)
  const padding = 0.5
  const x = bounds.x - padding
  const y = bounds.y - padding
  const width = bounds.width + 2 * padding
  const height = bounds.height + 2 * padding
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

/** 读取描边宽度（mm），非法值回退 0.4。 */
export function penStrokeWidth(props: Record<string, unknown>): number {
  return positiveNumber(props.strokeWidth, 0.4)
}
