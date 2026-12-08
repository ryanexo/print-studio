import type { SchemaFieldType } from './types'

import { trans } from '../locales/runtime'
import {
  createDecimalDisplayArgs,
  fractionOptions,
  isDecimalDisplayFormat,
  parseDecimalDisplayArgs,
} from './binding-number-formats'
import { MAX_DECIMAL_DIGITS } from './decimal-value'

/** 格式化器参数的下拉选项。 */
export interface FormatterParamOption {
  /** 选项的本地化显示文本。 */
  label: () => string
  /** 选中后写入表达式参数的值。 */
  value: string
}

interface FormatterParamBase {
  /** 参数缺省或为空时使用的默认值。 */
  defaultValue: string
  /** 参数键名，用于在界面中定位参数字段。 */
  key: string
  /** 参数的本地化显示名。 */
  label: () => string
}

/** 格式化器参数描述：数字输入、预设选择或自定义格式码输入。 */
export type FormatterParam =
  | ({
      /** 参数仅接受整数。 */
      integer?: boolean
      /** 参数种类标记：数字输入。 */
      kind: 'number'
      /** 允许输入的最大值。 */
      max: number
      /** 允许输入的最小值。 */
      min: number
    } & FormatterParamBase)
  | ({
      /** 参数种类标记：下拉选择。 */
      kind: 'select'
      /** 可选的选项列表。 */
      options: FormatterParamOption[]
    } & FormatterParamBase)
  | (FormatterParamBase & { kind: 'excelPattern' })

/**
 * 格式化修饰符的元数据：声明适用的字段类型与参数配置。
 * 运行时求值由 `data-context` 的格式化器负责，名称必须与其一致。
 */
export interface BindingFormatterDefinition {
  /** 返回当前语言下的格式化器显示名称。 */
  label: () => string
  /** 格式化器唯一标识（对应绑定表达式管道中的名称，如 `'currency'`、`'date'`）。 */
  name: string
  /** 该格式化器接受的可配置参数定义列表。 */
  params: FormatterParam[]
  /** 适用该格式化器的数据源字段类型列表。 */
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

/** 补全格式参数并规范化数值显示参数。 */
export function normalizeFormatterArgs(
  definition: BindingFormatterDefinition,
  args: string[],
): string[] {
  const params = definition.params.map((param, index) => {
    const value = args[index]
    return value === undefined || value === '' ? param.defaultValue : value
  })
  const name = definition.name
  return isDecimalDisplayFormat(name)
    ? createDecimalDisplayArgs(
        name,
        parseDecimalDisplayArgs(name, args),
        params[0],
      )
    : params
}

/** 生成格式化器的缺省参数列表（全部取参数默认值）。 */
export function createDefaultFormatterArgs(
  definition: BindingFormatterDefinition,
): string[] {
  return normalizeFormatterArgs(
    definition,
    definition.name === 'thousand' ? ['2'] : [],
  )
}

function createDigitsParam(defaultValue: string): FormatterParam {
  return {
    defaultValue,
    integer: true,
    key: 'digits',
    kind: 'number',
    label: () => trans('designer.formatters.digitsParam'),
    max: MAX_DECIMAL_DIGITS,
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

function createCurrencySymbolParam(): FormatterParam {
  return {
    defaultValue: '¥',
    key: 'symbol',
    kind: 'select',
    label: () => trans('designer.formatters.symbolParam'),
    options: ['¥', '$', '€', '£', 'HK$', 'NT$', '₩', '₹', '₽'].map((value) => {
      return { label: () => value, value }
    }),
  }
}

/** 变量格式面板支持的内置格式化器。 */
export const builtinBindingFormatters: readonly BindingFormatterDefinition[] = [
  {
    label: () => trans('designer.formatters.number'),
    name: 'number',
    params: [],
    types: ['number'],
  },
  {
    label: () => trans('designer.formatters.thousand'),
    name: 'thousand',
    params: [],
    types: ['number'],
  },
  {
    label: () => trans('designer.formatters.currency'),
    name: 'currency',
    params: [createCurrencySymbolParam()],
    types: ['number'],
  },
  {
    label: () => trans('designer.formatters.accounting'),
    name: 'accounting',
    params: [createCurrencySymbolParam()],
    types: ['number'],
  },
  {
    label: () => trans('designer.formatters.percentage'),
    name: 'percentage',
    params: [],
    types: ['number'],
  },
  {
    label: () => trans('designer.formatters.fraction'),
    name: 'fraction',
    params: [
      {
        defaultValue: '1',
        key: 'denominator',
        kind: 'select',
        label: () => trans('designer.formatters.denominatorParam'),
        options: fractionOptions.map((value) => {
          return {
            label: () =>
              value.startsWith('/')
                ? trans('designer.formatters.fixedDenominator', {
                    denominator: value.slice(1),
                  })
                : trans('designer.formatters.denominatorDigits', {
                    digits: value,
                  }),
            value,
          }
        }),
      },
    ],
    types: ['number'],
  },
  {
    label: () => trans('designer.formatters.scientific'),
    name: 'scientific',
    params: [createDigitsParam('2')],
    types: ['number'],
  },
  {
    label: () => trans('designer.formatters.chineseNumber'),
    name: 'chineseNumber',
    params: [
      {
        defaultValue: 'lower',
        key: 'style',
        kind: 'select',
        label: () => trans('designer.formatters.chineseStyleParam'),
        options: [
          {
            label: () => trans('designer.formatters.chineseLower'),
            value: 'lower',
          },
          {
            label: () => trans('designer.formatters.chineseUpper'),
            value: 'upper',
          },
        ],
      },
    ],
    types: ['number'],
  },
  {
    label: () => trans('designer.formatters.rmbUppercase'),
    name: 'rmbUppercase',
    params: [],
    types: ['number'],
  },
  {
    label: () => trans('designer.formatters.excel'),
    name: 'excel',
    params: [
      {
        defaultValue: 'General',
        key: 'pattern',
        kind: 'excelPattern',
        label: () => trans('designer.formatters.excelPatternParam'),
      },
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
