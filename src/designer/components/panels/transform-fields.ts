import type { ElementDefinition } from '@/core/element-registry'
import type { ElementNode, InspectorField } from '@/core/types'

import { trans } from '@/locales/runtime'

/** 变换属性（ElementNode 公共字段）伪装成 InspectorField */
function transformField(
  key: keyof ElementNode & string,
  labelKey: string,
  extra: Partial<InspectorField> = {},
): InspectorField {
  return {
    key,
    get label() {
      return trans(labelKey)
    },
    type: 'number',
    ...extra,
  }
}

const xField = transformField('x', 'designer.transformFields.positionX', {
  step: 0.5,
  get unit() {
    return trans('designer.transformFields.distanceUnit')
  },
})
const yField = transformField('y', 'designer.transformFields.positionY', {
  step: 0.5,
  get unit() {
    return trans('designer.transformFields.distanceUnit')
  },
})
const wField = transformField('width', 'designer.transformFields.widthLabel', {
  min: 1,
  step: 0.5,
  get unit() {
    return trans('designer.transformFields.distanceUnit')
  },
})
const hField = transformField(
  'height',
  'designer.transformFields.heightLabel',
  {
    min: 1,
    step: 0.5,
    get unit() {
      return trans('designer.transformFields.distanceUnit')
    },
  },
)
const rotationField = transformField(
  'rotation',
  'designer.transformFields.rotationLabel',
  { step: 1, unit: '°' },
)
const opacityField = transformField(
  'opacity',
  'designer.transformFields.opacityLabel',
  {
    max: 1,
    min: 0,
    step: 0.05,
  },
)
const lengthField = transformField(
  'width',
  'designer.transformFields.lengthLabel',
  {
    min: 0.1,
    step: 0.5,
    get unit() {
      return trans('designer.transformFields.distanceUnit')
    },
  },
)

/** 单选元素的变换字段列表：按几何形态选择常规（宽 / 高 / 旋转）或点驱动（长度 / 旋转） */
export function transformFieldsFor(
  definition: ElementDefinition | undefined,
): InspectorField[] {
  if (definition?.pointBased) {
    return [xField, yField, lengthField, rotationField, opacityField]
  }
  return [xField, yField, wField, hField, rotationField, opacityField]
}
