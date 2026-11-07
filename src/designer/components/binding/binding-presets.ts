export interface BindingPreset {
  expression: string
  key: string
}

export const bindingPresets: BindingPreset[] = [
  { expression: '', key: 'original' },
  { expression: 'number:0', key: 'integer' },
  { expression: 'number:2', key: 'decimal' },
  { expression: 'thousand:2', key: 'thousand' },
  { expression: 'currency:¥:2', key: 'cny' },
  { expression: 'currency:$:2', key: 'usd' },
  { expression: 'date:yyyy-MM-dd', key: 'date' },
  { expression: 'date:yyyy/MM/dd', key: 'slashDate' },
  { expression: 'date:yyyy-MM-dd HH:mm:ss', key: 'dateTime' },
  { expression: 'date:HH:mm:ss', key: 'time' },
  { expression: 'upper', key: 'upper' },
  { expression: 'lower', key: 'lower' },
]
