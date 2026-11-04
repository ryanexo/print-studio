/**
 * 形状类元素（矩形 / 椭圆 / 线条）共享的属性Schema片段与工具。
 * 预览组件与 HTML 输出都用"页面毫米"作为 SVG viewBox 单位，
 * 描边、虚线天然随缩放一致，打印时为物理尺寸。
 */

import type { InspectorField, InspectorSection } from '@/core/types'

import { isNoColor } from '@/core/render/color'
import { dashArrayFor, dashArrayToCss } from '@/core/render/dash'

export interface ShapeProps {
  dash: string
  fill: string
  stroke: string
  strokeWidth: number
}

export const shapeColorSections = (
  extra: InspectorField[] = [],
): InspectorSection[] => [
  {
    fields: [
      { help: '选择"无"表示不填充', key: 'fill', label: '填充', type: 'color' },
      { key: 'stroke', label: '边框', type: 'color' },
      {
        key: 'strokeWidth',
        label: '边框宽度',
        max: 10,
        min: 0,
        showIf: (props) => !isNoColor(props.stroke),
        step: 0.1,
        type: 'number',
        unit: 'mm',
      },
      {
        key: 'dash',
        label: '边框线型',
        options: [
          { label: '实线', value: 'solid' },
          { label: '虚线', value: 'dashed' },
          { label: '点线', value: 'dotted' },
        ],
        showIf: (props) => !isNoColor(props.stroke),
        type: 'select',
      },
      ...extra,
    ],
    title: '样式',
  },
]

/** 计算 SVG rect 内缩后的几何：描边以路径为中心，内缩半个线宽避免被裁剪 */
export function insetForStroke(props: ShapeProps): number {
  if (isNoColor(props.stroke)) {
    return 0
  }
  return (props.strokeWidth ?? 0) / 2
}

export function strokeDashCss(props: ShapeProps): string {
  return dashArrayToCss(dashArrayFor(props.dash))
}
