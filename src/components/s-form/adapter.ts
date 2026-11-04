import type {
  FormInstanceFunctions,
  FormValidateResult,
} from 'tdesign-vue-next'
import type { Component } from 'vue'

import { Form, FormItem } from 'tdesign-vue-next'

import type { SFormValues } from './types'

export type SFormValidateResult = Record<string, unknown> | true

export interface SFormAdapter {
  clearValidate(instance: unknown, fields?: string[]): void
  form: Component
  formBindings(
    values: SFormValues,
    props: Record<string, unknown>,
  ): Record<string, unknown>
  formItem: Component
  getFirstErrorField(result: SFormValidateResult): string | undefined
  itemBindings(
    field: string,
    label: string | undefined,
    rules: unknown,
    props: Record<string, unknown>,
  ): Record<string, unknown>
  validate(instance: unknown): Promise<SFormValidateResult>
}

export const tdesignSFormAdapter: SFormAdapter = {
  clearValidate(instance, fields) {
    const form = instance as FormInstanceFunctions<SFormValues>
    form.clearValidate(fields)
  },
  form: Form,
  formBindings(values, props) {
    return { ...props, data: values }
  },
  formItem: FormItem,
  getFirstErrorField(result) {
    if (result === true) {
      return undefined
    }
    return Object.keys(result).find(function hasErrors(field) {
      const errors = result[field]
      return Array.isArray(errors) && errors.length > 0
    })
  },
  itemBindings(field, label, rules, props) {
    return {
      ...props,
      label: label ?? props.label,
      name: field,
      rules: rules ?? props.rules,
    }
  },
  async validate(instance) {
    const form = instance as FormInstanceFunctions<SFormValues>
    const result: FormValidateResult<SFormValues> = await form.validate()
    return result as SFormValidateResult
  },
}

let currentAdapter = tdesignSFormAdapter

export function setSFormAdapter(adapter: SFormAdapter): void {
  currentAdapter = adapter
}

export function getSFormAdapter(): SFormAdapter {
  return currentAdapter
}
