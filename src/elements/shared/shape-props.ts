/**
 * 形状类元素（矩形 / 椭圆 / 线条）共享的属性Schema片段与工具。
 * 预览组件与 HTML 输出都用"页面毫米"作为 SVG viewBox 单位，
 * 描边、虚线天然随缩放一致，打印时为物理尺寸。
 */

import type { InspectorField, InspectorSection } from '@/core/types'
import { dashArrayFor, dashArrayToCss } from '@/core/render/dash'
import { isNoColor } from '@/core/render/color'

export interface ShapeProps {
  fill: string
  stroke: string
  strokeWidth: number
  dash: string
}

export const shapeColorSections = (extra: InspectorField[] = []): InspectorSection[] => [
  {
    title: '样式',
    fields: [
      { key: 'fill', label: '填充', type: 'color', help: '选择"无"表示不填充' },
      { key: 'stroke', label: '边框', type: 'color' },
      { key: 'strokeWidth', label: '边框宽度', type: 'number', min: 0, max: 10, step: 0.1, unit: 'mm', showIf: props => !isNoColor(props.stroke) },
      { key: 'dash', label: '边框线型', type: 'select', options: [{ label: '实线', value: 'solid' }, { label: '虚线', value: 'dashed' }, { label: '点线', value: 'dotted' }], showIf: props => !isNoColor(props.stroke) },
      ...extra,
    ],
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
