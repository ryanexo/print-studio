import { describe, expect, it } from 'vitest'

import {
  parseBindingVariable,
  serializeBindingVariable,
} from '../binding-expression'
import {
  createDataContext,
  formatValue,
  resolveTemplateString,
  WarningCollector,
} from '../data-context'

describe('number binding formats', () => {
  it.each([
    ['percentage:1', '0.1235', '12.4%'],
    ['scientific:2', 0.0001234, '1.23E-04'],
    ['scientific:2', 99999, '1.00E+05'],
    ['fraction:2', -1.125, '-1 1/8'],
    ['fraction:/16', 1.125, '1 2/16'],
    ['accounting:$:2', -1234.5, '$ (1,234.50)'],
    ['accounting:$:2', '1,234.50', '$ 1,234.50'],
    ['accounting:¥:2', '0', '¥ -'],
    ['chineseNumber:lower', -100010.05, '负十万零一十点零五'],
    ['chineseNumber:lower', 1000010, '一百万零一十'],
    ['chineseNumber:lower', 10001000, '一千万一千'],
    ['chineseNumber:lower', 10, '十'],
    ['chineseNumber:upper', 100000001, '壹亿零壹'],
    ['rmbUppercase', '0.005', '零元壹分'],
    ['rmbUppercase', '0.049', '零元伍分'],
    ['rmbUppercase', '10.05', '壹拾元零伍分'],
    ['rmbUppercase', '9999.995', '壹万元整'],
    ['rmbUppercase', '-1234.56', '负壹仟贰佰叁拾肆元伍角陆分'],
    ['rmbUppercase', '-0.001', '零元整'],
    ['excel:00000', '42', '00042'],
    ['excel:#,##0.00;[Red](#,##0.00);"—"', -1234.5, '(1,234.50)'],
    ['excel:#,##0.00;[Red](#,##0.00);"—"', 0, '—'],
    ['excel:[h]:mm', 1.5, '36:00'],
    ['excel:0" a:b|c"', 42, '42 a:b|c'],
  ])('renders %s for %s', (format, value, expected) => {
    const warnings = new WarningCollector()
    expect(
      resolveTemplateString(
        `{{ value | ${format} }}`,
        createDataContext({ value }),
        warnings,
      ),
    ).toBe(expected)
    expect(warnings.list()).toEqual([])
  })

  it('round-trips custom format codes and reports invalid codes without losing values', () => {
    const inner = 'value | excel:0" a:b|c"'
    const variable = parseBindingVariable(inner)
    expect(variable.args).toEqual(['0" a:b|c"'])
    expect(serializeBindingVariable(variable)).toBe(`{{ ${inner} }}`)

    const warnings = new WarningCollector()
    expect(
      resolveTemplateString(
        '{{ value | excel:[broken] }}',
        createDataContext({ value: 123 }),
        warnings,
      ),
    ).toBe(123)
    expect(warnings.list()).toEqual([expect.stringContaining('Excel')])
    expect(formatValue(123, 'excel', ['[broken]'])).toBe('123')
    expect(formatValue(42, 'excel', ['   '])).toBe('42')
  })

  it.each([
    'accounting',
    'chineseNumber',
    'excel',
    'fraction',
    'percentage',
    'rmbUppercase',
    'scientific',
  ])('preserves blanks and non-numeric input in %s', (format) => {
    expect(formatValue(null, format)).toBe('')
    expect(formatValue('', format)).toBe('')
    expect(formatValue('N/A', format)).toBe('N/A')
  })
})
