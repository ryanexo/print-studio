import type { Point } from '@/core/geometry'
/**
 * 线条元素：点驱动图形（ElementDefinition.pointBased）。
 * 线的真身是两个端点 node.points（页面坐标 mm），任意方向直接由端点表达，
 * x/y/width/height 只是端点的派生包围盒——不再依赖「水平线 + 旋转」。
 */
import type { ElementNode, InspectorSection } from '@/core/types'

import { defineElement } from '@/core/element-registry'
import { distancePointToSegment, rotatePointAround } from '@/core/geometry'
import { dashArrayFor } from '@/core/render/dash'
import { trans } from '@/locales/runtime'

interface LineProps {
  color: string
  dash: string
  strokeWidth: number
}

/** svg 视口在线宽之外额外外扩的余量（mm）：抗锯齿边缘 + 虚线端帽绘制余量 */
const LINE_VIEWPORT_MARGIN_MM = 0.5

const inspectorSections: InspectorSection[] = [
  {
    fields: [
      {
        key: 'color',
        get label() {
          return trans('elements.lineElement.colorLabel')
        },
        type: 'color',
      },
      {
        key: 'strokeWidth',
        get label() {
          return trans('elements.lineElement.strokeWidthLabel')
        },
        max: 10,
        min: 0.1,
        step: 0.1,
        type: 'number',
        get unit() {
          return trans('elements.lineElement.distanceUnit')
        },
      },
      {
        key: 'dash',
        get label() {
          return trans('elements.lineElement.strokeStyleLabel')
        },
        options: [
          {
            get label() {
              return trans('elements.lineElement.solidOption')
            },
            value: 'solid',
          },
          {
            get label() {
              return trans('elements.lineElement.dashedOption')
            },
            value: 'dashed',
          },
          {
            get label() {
              return trans('elements.lineElement.dottedOption')
            },
            value: 'dotted',
          },
        ],
        type: 'select',
      },
    ],
    get title() {
      return trans('elements.lineElement.lineSection')
    },
  },
]

/** 节点的两个端点（页面坐标）；数据缺失时按包围盒水平中线兜底 */
export function lineEndpoints(node: ElementNode): [Point, Point] {
  const points = node.points ?? []
  const first = points[0] ?? { x: node.x, y: node.y + node.height / 2 }
  const second = points[1] ?? {
    x: node.x + node.width,
    y: node.y + node.height / 2,
  }
  return [first, second]
}

export const lineElement = defineElement({
  createProps: () => {
    return {
      color: '#333333',
      dash: 'solid',
      strokeWidth: 0.4,
    }
  },
  defaultSize: { height: 1, width: 80 },
  icon: 'line',
  inspectorSections,
  get label() {
    return trans('elements.lineElement.lineSection')
  },
  order: 40,
  pointBased: {
    createPoints: (start, end) => [start, end],
    hitTest({ node, point, points }) {
      const first = points[0] ?? { x: node.x, y: node.y + node.height / 2 }
      const second = points[1] ?? {
        x: node.x + node.width,
        y: node.y + node.height / 2,
      }
      const strokeHalf = (Number(node.props.strokeWidth) || 0.4) / 2
      // 命中容差：线宽一半 + 余量，保证细线也容易点中
      return (
        distancePointToSegment(point, first, second) <=
        Math.max(strokeHalf, 0.4)
      )
    },
    // 旧版「水平线 + 旋转」迁移：取元素框水平中线两端，绕中心旋转原角度
    migrateRect(node) {
      const center = { x: node.x + node.width / 2, y: node.y + node.height / 2 }
      const first = { x: node.x, y: center.y }
      const second = { x: node.x + node.width, y: center.y }
      if (!node.rotation) {
        return [first, second]
      }
      return [
        rotatePointAround(first, center, node.rotation),
        rotatePointAround(second, center, node.rotation),
      ]
    },
  },
  shortcut: 'l',
  toHtml(ctx) {
    const props = ctx.props as unknown as LineProps
    const dash = dashArrayFor(props.dash)
    const dashAttr =
      dash.length === 0
        ? ''
        : ` stroke-dasharray="${dash.map((v) => `${v}mm`).join(' ')}"`
    const [first, second] = lineEndpoints(ctx.node)
    // 坐标 / 线宽直接用 mm 物理单位（相对包围盒原点），不用 viewBox：
    // 水平线 / 竖直线的包围盒宽或高为 0，退化 viewBox 会破坏缩放计算。
    // svg 视口必须显式为非零尺寸：0 尺寸 svg 浏览器不绘制溢出内容（即使
    // overflow:visible），因此视口向外扩出半个线宽的 pad，坐标同步偏移。
    // 0.5mm 额外余量：抗锯齿边缘 + 虚线端帽的绘制余量，避免贴边被裁。
    const pad = props.strokeWidth / 2 + LINE_VIEWPORT_MARGIN_MM
    const width = ctx.node.width + pad * 2
    const height = ctx.node.height + pad * 2
    const rel = (point: Point) => {
      const x = roundAttr(point.x - ctx.node.x + pad)
      const y = roundAttr(point.y - ctx.node.y + pad)
      return { x, y }
    }
    const from = rel(first)
    const to = rel(second)
    return [
      `<svg xmlns="http://www.w3.org/2000/svg" style="position:absolute;left:-${roundAttr(pad)}mm;top:-${roundAttr(pad)}mm;width:${roundAttr(width)}mm;height:${roundAttr(height)}mm;overflow:visible">`,
      `<line x1="${from.x}mm" y1="${from.y}mm" x2="${to.x}mm" y2="${to.y}mm" stroke="${props.color}" stroke-width="${props.strokeWidth}mm"${dashAttr} />`,
      '</svg>',
    ].join('')
  },
  toPdf(ctx) {
    const props = ctx.props as unknown as LineProps
    const [first, second] = lineEndpoints(ctx.node)
    ctx.draw.line(first.x, first.y, second.x, second.y, {
      color: props.color,
      dashMm: dashArrayFor(props.dash),
      widthMm: props.strokeWidth,
    })
  },
  type: 'line',
  worker: { canExpand: () => true, html: true },
})

/** 输出属性保留两位小数，避免浮点尾巴进入 HTML 字符串 */
function roundAttr(value: number): number {
  return Math.round(value * 100) / 100
}
