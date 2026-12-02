import type { InjectionKey, Slots } from 'vue'

import type { SFormAdapter } from './adapter'
import type { SFormFieldState, SFormValues } from './types'

/**
 * `SForm` 通过 {@link SFormContextKey} 向字段渲染器与自定义控件提供的响应式上下文。
 */
export interface SFormContext {
  /** 当前表单实例使用的 UI 库适配器。 */
  adapter: SFormAdapter
  /**
   * 登记或注销指定字段控件的组件实例引用；`instance` 为 `null` 或 `undefined` 时移除记录。
   *
   * @param field - 目标字段路径。
   * @param instance - 控件组件实例或 DOM 引用。
   */
  collectFieldRef: (field: string, instance: unknown) => void
  /** 表单级最终禁用状态，由 `props.disabled` 与 `formProps.disabled` 合并得出。 */
  disabled: boolean
  /**
   * 字段路径到响应式校验状态的映射表；未建立状态的字段无对应键，随用户输入与校验过程实时更新。
   */
  fieldStates: Record<string, SFormFieldState>
  /**
   * 控件失焦入口：为指定字段调度 `blur` 触发时机的校验。
   *
   * @param field - 目标字段路径。
   */
  markFieldBlur: (field: string) => void
  /**
   * 控件用户输入入口：置位 `touched` 并为本字段及其 `dependencies` 下游字段调度 `change` 校验。
   *
   * @param field - 目标字段路径。
   */
  markFieldInput: (field: string) => void
  /** 表单级最终只读状态，由 `props.readonly` 与 `formProps.readonly` 合并得出。 */
  readonly: boolean
  /**
   * 表单级 `formProps.requiredMark` 显式指定的布尔值；未指定时为 `undefined`，供适配器判断是否依据 `rules` 补偿必填星号。
   */
  requiredMarkPinned: boolean | undefined
  /**
   * 按字段路径写入内部表单值，清除该路径及子路径的已有校验消息，并向外部派发 `update:modelValue`。
   *
   * @param field - 目标字段路径（支持点分路径）。
   * @param value - 写入的新值。
   */
  setFieldValue: (field: string, value: unknown) => void
  /** 是否展示校验错误与警告消息，回落 `formProps.showErrorMessage`，缺省为 `true`。 */
  showMessage: boolean
  /** `SForm` 接收到的外部插槽集合，供字段 `slots` 与 `itemSlots` 按名称字符串引用。 */
  slots: Slots
  /** 表单当前的内部响应式值对象。 */
  values: SFormValues
}

export const SFormContextKey: InjectionKey<SFormContext> =
  Symbol('s-form-context')
