import type { InjectionKey, Slots } from 'vue'

import type { SFormAdapter } from './adapter'
import type { SFormValues } from './types'

/**
 * SForm 向字段渲染器下发的能力
 */
export interface SFormContext {
  adapter: SFormAdapter
  collectFieldRef: (field: string, instance: unknown) => void
  setFieldValue: (field: string, value: unknown) => void
  slots: Slots
  values: SFormValues
}

export const SFormContextKey: InjectionKey<SFormContext> =
  Symbol('s-form-context')
