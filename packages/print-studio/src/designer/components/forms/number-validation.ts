import { trans } from '../../../locales/runtime'

/** 声明数字字段接受的空值、整数和区间约束。 */
export interface NumberConstraints {
  allowEmpty?: boolean
  exclusiveMax?: number
  integer?: boolean
  max?: number
  min?: number
}

/**
 * 返回无效数值草稿的提示；有限数值须满足声明的边界约束。
 *
 * @example
 * ```ts
 * const error = validateNumber(120, { max: 100 })
 * ```
 */
export function validateNumber(
  value: unknown,
  { allowEmpty, exclusiveMax, integer, max, min }: NumberConstraints,
): string | undefined {
  if (allowEmpty && value === undefined) {
    return
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return trans('designer.inspectorField.invalidNumber')
  }
  if (integer && !Number.isInteger(value)) {
    return trans('designer.inspectorField.integerNumber')
  }
  if (min !== undefined && value < min) {
    return trans('designer.inspectorField.minimumNumber', { min })
  }
  if (max !== undefined && value > max) {
    return trans('designer.inspectorField.maximumNumber', { max })
  }
  if (exclusiveMax !== undefined && value >= exclusiveMax) {
    return trans('designer.inspectorField.exclusiveMaximumNumber', {
      max: exclusiveMax,
    })
  }
}

/** 将十进制输入草稿转换为数值，空值与语法错误分别返回 undefined 与 NaN。 */
export function parseNumberDraft(text: string): number | undefined {
  const value = text.trim()
  if (!value) {
    return undefined
  }
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) ? Number(value) : NaN
}

/** 读取控件处理前的原始输入，保留可能被数字控件过滤的字符。 */
export function readNumberInputText(event: Event): string | undefined {
  return event.target instanceof HTMLInputElement
    ? event.target.value
    : undefined
}
