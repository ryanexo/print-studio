import type { InspectorFieldOption } from '../../core/types'

import { trans } from '../../locales/runtime'

/** 生成水平内容对齐选项；支持两端对齐的控件可包含该选项。 */
export function horizontalAlignOptions(
  justify = false,
): InspectorFieldOption[] {
  return [
    {
      icon: 'text-align-left',
      label: trans('designer.alignGrid.alignLeftLabel'),
      value: 'left',
    },
    {
      icon: 'text-align-center',
      label: trans('designer.alignGrid.alignCenterLabel'),
      value: 'center',
    },
    {
      icon: 'text-align-right',
      label: trans('designer.alignGrid.alignRightLabel'),
      value: 'right',
    },
    ...(justify
      ? [
          {
            icon: 'text-align-justify',
            label: trans('elements.textElement.justifyAlignOption'),
            value: 'justify',
          },
        ]
      : []),
  ]
}

/** 生成垂直内容对齐选项。 */
export function verticalAlignOptions(): InspectorFieldOption[] {
  return [
    {
      icon: 'align-top',
      label: trans('designer.alignGrid.alignTopLabel'),
      value: 'top',
    },
    {
      icon: 'align-vcenter',
      label: trans('designer.alignGrid.alignMiddleLabel'),
      value: 'middle',
    },
    {
      icon: 'align-bottom',
      label: trans('designer.alignGrid.alignBottomLabel'),
      value: 'bottom',
    },
  ]
}
