import type { InspectorField, InspectorSection } from '@/core/types'
/**
 * 形状类元素（矩形 / 椭圆 / 线条）共享的属性Schema片段与工具。
 */

import { isNoColor } from '@/core/render/color'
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
        batchEditable: true,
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
        batchEditable: true,
        key: 'stroke',
        get label() {
          return trans('elements.shapeProps.borderColorLabel')
        },
        type: 'color',
      },
      {
        batchEditable: true,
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
        batchEditable: true,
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
