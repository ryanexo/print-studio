import type { SchemaFieldType } from '../../../core/types'

/** 数据绑定格式化预设项，用于在属性面板中快速选择常用格式化表达式。 */
export interface BindingPreset {
  /** 绑定表达式中的格式化片段（空字符串表示保持原始值） */
  expression: string
  /** 预设的唯一标识键，用于匹配国际化文案 */
  key: string
  /** 适用的字段类型列表；省略表示适用于所有类型 */
  types?: SchemaFieldType[]
}

export const bindingPresets: BindingPreset[] = [
  { expression: '', key: 'original' },
  { expression: 'number:0', key: 'integer', types: ['number'] },
  { expression: 'number:2', key: 'decimal', types: ['number'] },
  { expression: 'thousand:2', key: 'thousand', types: ['number'] },
  { expression: 'currency:¥:2', key: 'cny', types: ['number'] },
  { expression: 'currency:$:2', key: 'usd', types: ['number'] },
  { expression: 'date:yyyy-MM-dd', key: 'date', types: ['date'] },
  { expression: 'date:yyyy/MM/dd', key: 'slashDate', types: ['date'] },
  {
    expression: 'date:yyyy-MM-dd HH:mm:ss',
    key: 'dateTime',
    types: ['date'],
  },
  { expression: 'date:HH:mm:ss', key: 'time', types: ['date'] },
  { expression: 'upper', key: 'upper', types: ['string'] },
  { expression: 'lower', key: 'lower', types: ['string'] },
]

export function listPresetsForType(
  type: SchemaFieldType | undefined,
): BindingPreset[] {
  return bindingPresets.filter((preset) => {
    return !preset.types || (type !== undefined && preset.types.includes(type))
  })
}
