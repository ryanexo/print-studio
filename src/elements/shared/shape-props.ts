import type { InspectorField, InspectorSection } from '@/core/types'
/**
 * 形状类元素（矩形 / 椭圆 / 线条）共享的属性Schema片段与工具。
 * 预览组件与 HTML 输出都用"页面毫米"作为 SVG viewBox 单位，
 * 描边、虚线天然随缩放一致，打印时为物理尺寸。
 */

import { isNoColor } from '@/core/render/color'
import { dashArrayFor, dashArrayToCss } from '@/core/render/dash'
import { trans } from '@/locales/runtime'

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
      {
        get help() {
          return trans('elements.shapeProps.noFillHint')
        },
        key: 'fill',
        get label() {
          return trans('elements.shapeProps.fillLabel')
        },
        type: 'color',
      },
      {
        key: 'stroke',
        get label() {
          return trans('elements.shapeProps.borderColorLabel')
        },
        type: 'color',
      },
      {
        key: 'strokeWidth',
        get label() {
          return trans('elements.shapeProps.borderWidthLabel')
        },
        max: 10,
        min: 0,
        showIf: (props) => !isNoColor(props.stroke),
        step: 0.1,
        type: 'number',
        get unit() {
          return trans('elements.shapeProps.distanceUnit')
        },
      },
      {
        key: 'dash',
        get label() {
          return trans('elements.shapeProps.borderStyleLabel')
        },
        options: [
          {
            get label() {
              return trans('elements.shapeProps.solidOption')
            },
            value: 'solid',
          },
          {
            get label() {
              return trans('elements.shapeProps.dashedOption')
            },
            value: 'dashed',
          },
          {
            get label() {
              return trans('elements.shapeProps.dottedOption')
            },
            value: 'dotted',
          },
        ],
        showIf: (props) => !isNoColor(props.stroke),
        type: 'select',
      },
      ...extra,
    ],
    get title() {
      return trans('elements.shapeProps.styleSection')
    },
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
