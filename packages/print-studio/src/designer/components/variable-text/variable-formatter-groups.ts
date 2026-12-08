import type { SchemaFieldType } from '../../../core/types'

import {
  bindingFormatterRegistry,
  builtinBindingFormatters,
  isFormatterCompatible,
} from '../../../core/binding-formatters'
import { trans } from '../../../locales/runtime'

interface VariableFormatterGroup {
  /** 使用相同参数面板、但有不同默认参数的表达式名称。 */
  aliases?: readonly string[]
  /** 覆盖类别标签；默认使用主格式化器的标签。 */
  label?: () => string
  /** 选择此类别时使用的格式化器。 */
  name: string
  /** 保留独立求值语义的子选项。 */
  variants?: {
    label: () => string
    labels?: Record<string, () => string>
    names: readonly string[]
  }
}

const groups: readonly VariableFormatterGroup[] = [
  { aliases: ['thousand'], name: 'number' },
  {
    name: 'currency',
    variants: {
      label: () => trans('designer.formatters.currencyStyleParam'),
      labels: { currency: () => trans('designer.formatters.currencyStandard') },
      names: ['currency', 'accounting', 'rmbUppercase'],
    },
  },
  {
    label: () => trans('designer.formatters.letterCase'),
    name: 'upper',
    variants: {
      label: () => trans('designer.formatters.letterCaseParam'),
      names: ['upper', 'lower'],
    },
  },
]

/** 仅给当前生效且适用于该字段的内置定义分组，保留插件覆盖的独立入口。 */
function isActiveBuiltin(name: string, type?: SchemaFieldType): boolean {
  const definition = bindingFormatterRegistry.get(name)
  return Boolean(
    definition &&
    builtinBindingFormatters.includes(definition) &&
    isFormatterCompatible(name, type),
  )
}

/** 查找变量弹窗中共享一个入口的格式；表达式仍按各自名称求值。 */
export function getVariableFormatterGroup(
  name: string,
  type?: SchemaFieldType,
): undefined | VariableFormatterGroup {
  const group = groups.find(
    ({ aliases, name: primary, variants }) =>
      primary === name ||
      aliases?.includes(name) ||
      variants?.names.includes(name),
  )
  if (
    group &&
    isActiveBuiltin(name, type) &&
    isActiveBuiltin(group.name, type)
  ) {
    return group
  }
  return undefined
}

/** 获取与当前格式共用设置的主格式，不合并独立求值的子选项。 */
export function getEditableFormatterName(
  name: string,
  type?: SchemaFieldType,
): string {
  const group = getVariableFormatterGroup(name, type)
  return group?.aliases?.includes(name) ? group.name : name
}
