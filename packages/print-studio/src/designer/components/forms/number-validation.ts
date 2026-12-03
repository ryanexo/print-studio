import { trans } from '../../../locales/runtime'

/**
 * 返回无效数值草稿的提示；有限数值须落在声明的闭区间内。
 *
 * @example
 * ```ts
 * const error = validateNumber(120, { max: 100 })
 * ```
 */
export function validateNumber(
  value: unknown,
  { max, min }: { max?: number; min?: number },
): string | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return trans('designer.inspectorField.invalidNumber')
  }
  if (min !== undefined && value < min) {
    return trans('designer.inspectorField.minimumNumber', { min })
  }
  if (max !== undefined && value > max) {
    return trans('designer.inspectorField.maximumNumber', { max })
  }
}
