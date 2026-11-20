import type { ComputedRef, InjectionKey } from 'vue'

import { computed, inject } from 'vue'

import type { SFormValidateStatus } from './types'

/**
 * antd Form.Item.useStatus() 的对等物：
 * 自定义控件注入所在字段包装层的实时校验状态
 */
export interface SFormFieldStatus {
  errors: ComputedRef<string[]>
  status: ComputedRef<SFormValidateStatus | undefined>
  touched: ComputedRef<boolean>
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
