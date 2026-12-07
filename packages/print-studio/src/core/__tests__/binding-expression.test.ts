import { describe, expect, it } from 'vitest'

import {
  parseBindingVariable,
  parseTemplateSegments,
  resolveBindingVariableField,
  serializeBindingVariable,
} from '../binding-expression'
import {
  bindingFormatterRegistry,
  createDefaultFormatterArgs,
  isFormatterCompatible,
  normalizeFormatterArgs,
} from '../binding-formatters'
import {
  createDataContext,
  resolveTemplateString,
  WarningCollector,
} from '../data-context'

describe('binding expression segments', () => {
  it('splits text and variables while keeping the raw expressions', () => {
    const segments = parseTemplateSegments(
      'No. {{ order.id }} / {{order.total | currency:¥:2}}!',
    )

    expect(segments.map((segment) => segment.kind)).toEqual([
      'text',
      'variable',
      'text',
      'variable',
      'text',
    ])
    expect(segments[3]).toMatchObject({
      expression: '{{order.total | currency:¥:2}}',
      variable: {
        args: ['¥', '2'],
        formatter: 'currency',
        path: 'order.total',
      },
    })
  })

  it('serializes variables with colon-containing date patterns', () => {
    const variable = parseBindingVariable(
      '$document.now | date:yyyy-MM-dd HH:mm:ss',
    )

    expect(variable.args).toEqual(['yyyy-MM-dd HH:mm:ss'])
    expect(serializeBindingVariable(variable)).toBe(
      '{{ $document.now | date:yyyy-MM-dd HH:mm:ss }}',
    )
  })

  it('resolves fields and their origins for document variables and data sources', () => {
    const sources = [
      {
        key: 'order',
        label: 'Order',
        schema: [{ label: '金额', name: 'total', type: 'number' as const }],
        type: 'object' as const,
      },
    ]

    expect(resolveBindingVariableField('order.total', sources)).toEqual({
      label: '金额',
      source: { key: 'order', kind: 'dataSource', label: 'Order' },
      type: 'number',
    })
    expect(resolveBindingVariableField('$document.now', sources)).toMatchObject(
      {
        source: { kind: 'document' },
        type: 'date',
      },
    )
    expect(resolveBindingVariableField('missing.path', sources)).toBeUndefined()
  })
})

describe('binding formatter registry', () => {
  it('offers only formatters compatible with the field type', () => {
    const names = (
      type: Parameters<typeof bindingFormatterRegistry.listForType>[0],
    ) => {
      return bindingFormatterRegistry.listForType(type).map((item) => item.name)
    }

    expect(names('number')).toEqual([
      'number',
      'thousand',
      'currency',
      'accounting',
      'percentage',
      'fraction',
      'scientific',
      'chineseNumber',
      'rmbUppercase',
      'excel',
    ])
    expect(names('string')).toEqual(['upper', 'lower'])
    expect(names('date')).toEqual(['date'])
    expect(names('boolean')).toEqual([])
    expect(isFormatterCompatible('upper', 'number')).toBe(false)
    expect(isFormatterCompatible('upper', undefined)).toBe(true)
    expect(isFormatterCompatible('missing', 'string')).toBe(false)
  })

  it('produces default arguments that the runtime formatters accept', () => {
    const warnings = new WarningCollector()
    const samples: Record<string, unknown> = {
      date: '2026-11-07 14:30:00',
      number: 1234.5,
      string: 'abc',
    }

    for (const definition of bindingFormatterRegistry.list()) {
      const args = createDefaultFormatterArgs(definition)
      const type = definition.types[0]
      const text = [definition.name, ...args].join(':')
      const result = resolveTemplateString(
        `{{ value | ${text} }}`,
        createDataContext({ value: samples[type] }),
        warnings,
      )

      expect(result).not.toBe('')
      for (const param of definition.params) {
        if (param.kind === 'select') {
          expect(param.options.map((option) => option.value)).toContain(
            param.defaultValue,
          )
        }
      }
    }
    expect(warnings.list()).toEqual([])
  })

  it('fills missing arguments with parameter defaults', () => {
    const currency = bindingFormatterRegistry.get('currency')
    if (!currency) {
      throw new Error('Missing currency formatter')
    }

    expect(normalizeFormatterArgs(currency, [])).toEqual(['¥', '2'])
    expect(normalizeFormatterArgs(currency, ['$'])).toEqual(['$', '2'])
  })
})
