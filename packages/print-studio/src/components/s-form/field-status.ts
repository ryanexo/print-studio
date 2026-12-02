import type { ComputedRef, InjectionKey } from 'vue'

import { computed, inject } from 'vue'

import type { SFormValidateStatus } from './types'

/**
 * 表单字段包装层向内部自定义控件提供的实时校验状态，通过 {@link useSFormFieldStatus} 注入读取。
 *
 * 脱离字段包装层调用时，`status` 为 `undefined`、`touched` 为 `false`，`errors` 与 `warnings` 均为空数组。
 */
export interface SFormFieldStatus {
  /** 当前字段的错误消息列表计算属性。 */
  errors: ComputedRef<string[]>
  /** 当前字段解析后的校验展示状态计算属性（手动 `status` 优先，其次按 `validating` → `error` → `warning` 推导，无状态时为 `undefined`）。 */
  status: ComputedRef<SFormValidateStatus | undefined>
  /** 当前字段是否已被用户通过控件输入操作过的计算属性。 */
  touched: ComputedRef<boolean>
  /** 当前字段的警告消息列表计算属性。 */
  warnings: ComputedRef<string[]>
}

export const SFormFieldContextKey: InjectionKey<SFormFieldStatus> = Symbol(
  's-form-field-status',
)

const detachedFieldStatus: SFormFieldStatus = {
  errors: computed(() => []),
  status: computed(() => undefined),
  touched: computed(() => false),
  warnings: computed(() => []),
}

/**
 * 在已注册的表单控件内部调用，读取包装它的字段的实时校验状态
 * （对齐 antd Form.Item.useStatus：脱离字段包装层时 status 为 undefined）
 */
export function useSFormFieldStatus(): SFormFieldStatus {
  return inject(SFormFieldContextKey, detachedFieldStatus)
}
