import type { ElementDefinition } from '@/core/element-registry'
import type { ElementNode, InspectorField } from '@/core/types'

/** 变换属性（ElementNode 公共字段）伪装成 InspectorField */
function transformField(
  key: keyof ElementNode & string,
  label: string,
  extra: Partial<InspectorField> = {},
): InspectorField {
  return { key, label, type: 'number', ...extra }
}

const xField = transformField('x', 'X', { step: 0.5, unit: 'mm' })
const yField = transformField('y', 'Y', { step: 0.5, unit: 'mm' })
const wField = transformField('width', '宽', { min: 1, step: 0.5, unit: 'mm' })
const hField = transformField('height', '高', { min: 1, step: 0.5, unit: 'mm' })
const rotationField = transformField('rotation', '旋转', { step: 1, unit: '°' })
const opacityField = transformField('opacity', '不透明度', {
  max: 1,
  min: 0,
  step: 0.05,
})
const lengthField = transformField('width', '长度', {
  min: 0.1,
  step: 0.5,
  unit: 'mm',
})

/** 单选元素的变换字段列表：按几何形态选择常规（宽 / 高 / 旋转）或点驱动（长度 / 旋转） */
export function transformFieldsFor(
  definition: ElementDefinition | undefined,
): InspectorField[] {
  if (definition?.pointBased) {
    return [xField, yField, lengthField, rotationField, opacityField]
  }
  return [xField, yField, wField, hField, rotationField, opacityField]
}
