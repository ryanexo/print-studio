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
import { styleToString } from '@/core/render/html'
import { trans } from '@/locales/runtime'

import { lineBorderStyle, lineGeometryStyle } from '../shared/line-style'

interface LineProps {
  color: string
  dash: string
  strokeWidth: number
}

const inspectorSections: InspectorSection[] = [
  {
    fields: [
      {
        batchEditable: true,
        key: 'color',
        get label() {
          return trans('elements.lineElement.colorLabel')
        },
        type: 'color',
      },
      {
        batchEditable: true,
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
        batchEditable: true,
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
    const geometry = styleToString(lineGeometryStyle(ctx.node, 1, 'mm'))
    const border = styleToString(
      lineBorderStyle(props.color, props.dash, props.strokeWidth, 'mm'),
    )
    return `<div style="${geometry}"><div style="${border}"></div></div>`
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
