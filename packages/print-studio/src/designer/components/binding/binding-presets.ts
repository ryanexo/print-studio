import type { SchemaFieldType } from '../../../core/types'

export interface BindingPreset {
  expression: string
  key: string
  /** 适用的字段类型；省略表示所有类型（原始值） */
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
