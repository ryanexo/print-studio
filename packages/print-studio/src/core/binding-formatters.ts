import type { SchemaFieldType } from './types'

import { trans } from '../locales/runtime'

/** 格式化器参数的下拉选项。 */
export interface FormatterParamOption {
  label: () => string
  value: string
}

interface FormatterParamBase {
  defaultValue: string
  key: string
  label: () => string
}

/** 格式化器参数描述：`number` 为带 min / max 的数字输入，`select` 为带 options 的下拉选择。 */
export type FormatterParam =
  | (FormatterParamBase & {
      kind: 'number'
      max: number
      min: number
    })
  | (FormatterParamBase & {
      kind: 'select'
      options: FormatterParamOption[]
    })

/**
 * 格式化修饰符的元数据：声明适用的字段类型与参数配置。
 * 运行时求值由 data-context 的格式化器负责，名称必须与其一致。
 */
export interface BindingFormatterDefinition {
  label: () => string
  name: string
  params: FormatterParam[]
  types: SchemaFieldType[]
}

/** 格式化器注册表：同名可重复注册，查找取最后注册的定义，注销后回退前一个。 */
class BindingFormatterRegistry {
  private readonly definitions = new Map<
    string,
    { definition: BindingFormatterDefinition }[]
  >()

  get(name: string): BindingFormatterDefinition | undefined {
    return this.definitions.get(name)?.at(-1)?.definition
  }

  list(): BindingFormatterDefinition[] {
    return [...this.definitions.keys()].flatMap((name) => {
      const definition = this.get(name)
      return definition ? [definition] : []
    })
  }

  /** 字段类型未知（如循环内相对路径）时无法约束，返回全部 */
  listForType(type: SchemaFieldType | undefined): BindingFormatterDefinition[] {
    if (!type) {
      return this.list()
    }
    return this.list().filter((definition) => {
      return definition.types.includes(type)
    })
  }

  register(definition: BindingFormatterDefinition): () => void {
    const registrations = this.definitions.get(definition.name) ?? []
    const registration = { definition }
    registrations.push(registration)
    this.definitions.set(definition.name, registrations)
    return () => {
      const index = registrations.indexOf(registration)
      if (index < 0) {
        return
      }
      registrations.splice(index, 1)
      if (registrations.length === 0) {
        this.definitions.delete(definition.name)
      }
    }
  }
}

/** 全局格式化器注册表，模块加载时已注册全部内置格式化器。 */
export const bindingFormatterRegistry = new BindingFormatterRegistry()

/**
 * 判断格式化器是否适用于字段类型：未注册的格式化器返回 `false`，
 * 字段类型未知（`undefined`）时视为兼容。
 */
export function isFormatterCompatible(
  name: string,
  type: SchemaFieldType | undefined,
): boolean {
  const definition = bindingFormatterRegistry.get(name)
  if (!definition) {
    return false
  }
  return !type || definition.types.includes(type)
}

/** 参数补全：缺省或空值取默认值，数量以定义为准 */
export function normalizeFormatterArgs(
  definition: BindingFormatterDefinition,
  args: string[],
): string[] {
  return definition.params.map((param, index) => {
    const value = args[index]
    return value === undefined || value === '' ? param.defaultValue : value
  })
}

/** 生成格式化器的缺省参数列表（全部取参数默认值）。 */
export function createDefaultFormatterArgs(
  definition: BindingFormatterDefinition,
): string[] {
  return normalizeFormatterArgs(definition, [])
}

function createDigitsParam(defaultValue: string): FormatterParam {
  return {
    defaultValue,
    key: 'digits',
    kind: 'number',
    label: () => trans('designer.formatters.digitsParam'),
    max: 20,
    min: 0,
  }
}

function createPatternOption(
  pattern: string,
  key: string,
): FormatterParamOption {
  return {
    label: () =>
      trans(
        `designer.formatters.datePattern${key[0].toUpperCase()}${key.slice(1)}`,
      ),
    value: pattern,
  }
}

/** 内置格式化器定义：number / thousand / currency / date / upper / lower。 */
export const builtinBindingFormatters: readonly BindingFormatterDefinition[] = [
  {
    label: () => trans('designer.formatters.number'),
    name: 'number',
    params: [createDigitsParam('2')],
    types: ['number'],
  },
  {
    label: () => trans('designer.formatters.thousand'),
    name: 'thousand',
    params: [createDigitsParam('2')],
    types: ['number'],
  },
  {
    label: () => trans('designer.formatters.currency'),
    name: 'currency',
    params: [
      {
        defaultValue: '¥',
        key: 'symbol',
        kind: 'select',
        label: () => trans('designer.formatters.symbolParam'),
        options: [
          { label: () => '¥', value: '¥' },
          { label: () => '$', value: '$' },
          { label: () => '€', value: '€' },
          { label: () => '£', value: '£' },
        ],
      },
      createDigitsParam('2'),
    ],
    types: ['number'],
  },
  {
    label: () => trans('designer.formatters.date'),
    name: 'date',
    params: [
      {
        defaultValue: 'yyyy-MM-dd',
        key: 'pattern',
        kind: 'select',
        label: () => trans('designer.formatters.patternParam'),
        options: [
          createPatternOption('yyyy-MM-dd', 'date'),
          createPatternOption('yyyy/MM/dd', 'slashDate'),
          createPatternOption('HH:mm:ss', 'time'),
          createPatternOption('HH:mm', 'shortTime'),
          createPatternOption('yyyy-MM-dd HH:mm:ss', 'dateTime'),
          createPatternOption('yyyy-MM-dd HH:mm', 'shortDateTime'),
        ],
      },
    ],
    types: ['date'],
  },
  {
    label: () => trans('designer.formatters.upper'),
    name: 'upper',
    params: [],
    types: ['string'],
  },
  {
    label: () => trans('designer.formatters.lower'),
    name: 'lower',
    params: [],
    types: ['string'],
  },
]

for (const definition of builtinBindingFormatters) {
  bindingFormatterRegistry.register(definition)
}
