import type { InspectorField, InspectorSection } from '../../core/types'
/**
 * 形状类元素（矩形 / 椭圆 / 线条）共享的属性Schema片段与工具。
 */

import { isNoColor } from '../../core/render/color'
import { trans } from '../../locales/runtime'

/** 形状类元素（矩形 / 椭圆 / 线条）的公共外观属性。 */
export interface ShapeProps {
  /** 边框线型：`solid` / `dashed` / `dotted`。 */
  dash: string
  /** 填充色；`transparent` 表示不填充。 */
  fill: string
  /** 边框色；`transparent` 表示无边框。 */
  stroke: string
  /** 边框宽度（mm）。 */
  strokeWidth: number
}

/**
 * 形状类元素共用的「样式」属性面板区块：填充色、边框色、边框宽度、边框线型，
 * 并把 extra 中的元素专属字段追加到区块末尾。
 *
 * @param extra - 元素专属的附加字段（如矩形的圆角）。
 */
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
    panel: { primary: ['fill', 'stroke'] },
    get title() {
      return trans('elements.shapeProps.styleSection')
    },
  },
]
