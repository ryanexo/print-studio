import type { InjectionKey, Slots } from 'vue'

import type { SFormAdapter } from './adapter'
import type { SFormFieldState, SFormValues } from './types'

/**
 * SForm 向字段渲染器与自定义控件下发的能力
 */
export interface SFormContext {
  adapter: SFormAdapter
  collectFieldRef: (field: string, instance: unknown) => void
  /**
   * 表单级禁用（一等 disabled 与 formProps.disabled 合并后的最终值）
   */
  disabled: boolean
  /**
   * 字段 → 响应式校验状态记录（缺省 key 表示该字段尚无状态）；
   * 随用户输入与校验过程实时更新
   */
  fieldStates: Record<string, SFormFieldState>
  /**
   * 控件失焦路径：调度 blur 校验
   */
  markFieldBlur: (field: string) => void
  /**
   * 用户输入路径：置 touched + 调度 change 校验（含 dependencies 联动）
   */
  markFieldInput: (field: string) => void
  /**
   * 表单级只读（一等 readonly 与 formProps.readonly 合并后的最终值）
   */
  readonly: boolean
  /**
   * 表单级 requiredMark 是否钉死（true / false）；未设置时 undefined，
   * 供 adapter 做必填星号补偿判断
   */
  requiredMarkPinned: boolean | undefined
  setFieldValue: (field: string, value: unknown) => void
  /**
   * 校验消息是否展示（回落 formProps.showErrorMessage，默认 true）
   */
  showMessage: boolean
  slots: Slots
  values: SFormValues
}

export const SFormContextKey: InjectionKey<SFormContext> =
  Symbol('s-form-context')
