import type {
  AllValidateResult,
  FormInstanceFunctions,
  FormRule,
} from 'tdesign-vue-next'
import type { Component, VNodeChild } from 'vue'

import { Form, FormItem } from 'tdesign-vue-next'
import { validate as validateByRules } from 'tdesign-vue-next/es/form/utils/form-model'
import zhCnLocale from 'tdesign-vue-next/es/locale/zh_CN'
import { h } from 'vue'

import { trans } from '@/locales/runtime'

import type {
  SFormFieldMessages,
  SFormValidateStatus,
  SFormValues,
} from './types'

/**
 * 单条规则的校验结果（adapter 中立契约，UI 库差异收敛在 validateField 内）
 */
export interface SFormRuleCheckResult {
  message?: string
  result: boolean
  /** 失败分级：error 阻塞提交，warning 仅提示（无 warning 标记即按 error 处理） */
  type?: 'error' | 'warning'
}

/**
 * itemBindings 的解析输入：FieldRenderer 从 schema 一等属性与状态层归集后传入
 */
export interface SFormItemBindingInput {
  field: string
  /**
   * 手动帮助文案（恒展示，对齐 antd help 覆盖语义）
   */
  help?: string
  label?: string
  /**
   * 状态层派生的校验消息（展示与否由 showMessage 决定）
   */
  messages: SFormFieldMessages
  /**
   * 一等必填显示（对齐 antd Form.Item required）
   */
  required?: boolean
  /**
   * 表单级 requiredMark 是否已钉死（true / false）；未钉死为 undefined
   */
  requiredMarkPinned?: boolean
  rules?: unknown[]
  /**
   * 是否展示校验消息（回落 formProps.showErrorMessage，默认 true）
   */
  showMessage?: boolean
  /**
   * 最终解析后的校验状态（手动覆盖或自动推导，validating 直接透传）
   */
  status?: SFormValidateStatus
}

export interface SFormAdapter {
  clearValidate(instance: unknown, fields?: string[]): void
  form: Component
  formBindings(
    values: SFormValues,
    props: Record<string, unknown>,
  ): Record<string, unknown>
  formItem: Component
  itemBindings(
    input: SFormItemBindingInput,
    props: Record<string, unknown>,
  ): Record<string, unknown>
  /**
   * 校验单字段：按 UI 库规则语义执行全部规则，返回失败项（已补默认消息）
   */
  validateField(
    value: unknown,
    rules: unknown[],
    context: { field: string; label?: string; values: SFormValues },
  ): Promise<SFormRuleCheckResult[]>
}

/* ------------------------------------------------------------------ */
/* TDesign adapter 实现                                                 */
/* ------------------------------------------------------------------ */

/**
 * 无 message 的失败结果回落 zh_CN 默认文案表（${name} / ${validate} 插值），
 * 与 TDesign FormItem 内部的消息模板化逻辑保持一致
 */
const DEFAULT_ERROR_MESSAGES = zhCnLocale.form?.errorMessage ?? {}

const NON_RULE_KEYS = new Set(['message', 'result', 'type'])

function templateMessage(
  template: string,
  params: { name: string; validate: unknown },
): string {
  return template
    .replaceAll('${name}', params.name)
    .replaceAll('${validate}', String(params.validate ?? ''))
}

/**
 * 补全失败结果的默认消息（对齐 TDesign FormItem 的 errorMessage 模板化）。
 * TDesign 的 type 可能带 'success'（校验通过的残留项），此处统一收敛为 error/warning。
 */
function resolveCheckMessage(
  item: AllValidateResult,
  context: { field: string; label?: string },
): SFormRuleCheckResult {
  const failed = item as AllValidateResult & Record<string, unknown>
  const type = failed.type === 'warning' ? 'warning' : 'error'
  if (typeof failed.message === 'string' && failed.message.length > 0) {
    return {
      message: failed.message,
      result: false,
      type,
    }
  }
  for (const key of Object.keys(failed)) {
    if (NON_RULE_KEYS.has(key)) {
      continue
    }
    const template = (DEFAULT_ERROR_MESSAGES as Record<string, string>)[key]
    if (typeof template === 'string') {
      const name = context.label ?? context.field
      return {
        message: templateMessage(template, {
          name,
          validate: failed[key],
        }),
        result: false,
        type,
      }
    }
  }
  return {
    message: trans('components.adapter.validationFailed'),
    result: false,
    type: 'error',
  }
}

/**
 * form-item 的 help 内容：手动 help 覆盖校验消息（antd 语义）；
 * 否则在 showMessage 开启时渲染错误 + 警告消息，多条堆叠展示
 */
function resolveFormItemHelp(
  input: SFormItemBindingInput,
): (() => VNodeChild) | string | undefined {
  if (input.help) {
    return input.help
  }
  if (input.showMessage === false) {
    return undefined
  }
  const lines = [
    ...input.messages.errorMessages,
    ...input.messages.warningMessages,
  ]
  if (lines.length === 0) {
    return undefined
  }
  if (lines.length === 1) {
    return lines[0]
  }
  return () =>
    h(
      'div',
      lines.map((line) => h('div', { class: 's-form__help-line' }, line)),
    )
}

/**
 * 必填星号推导：
 * 1. 一等 required 显式控制（true / false 均生效）
 * 2. 表单级 requiredMark 已钉死时交给 TDesign 级联
 * 3. rules 含 required 且 itemProps 未显式设置 requiredMark → 补偿 true
 *    （rules 不再透传 FormItem，星号必须由此补偿）
 */
function resolveRequiredMark(
  input: SFormItemBindingInput,
  props: Record<string, unknown>,
): boolean | undefined {
  if (input.required !== undefined) {
    return input.required
  }
  if (input.requiredMarkPinned !== undefined) {
    return undefined
  }
  const hasRequiredRule = (input.rules ?? []).some((rule) => {
    if (typeof rule !== 'object' || rule === null) {
      return false
    }
    return Boolean((rule as Record<string, unknown>).required)
  })
  if (hasRequiredRule && props.requiredMark === undefined) {
    return true
  }
  return undefined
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
  itemBindings(input, props) {
    const bindings: Record<string, unknown> = {
      ...props,
      label: input.label ?? props.label,
      name: input.field,
    }
    if (input.status) {
      bindings.status = input.status
    }
    // itemProps.help 是完整 TNode 配置的逃生口，优先于 schema help 与校验消息
    if (props.help === undefined) {
      const helpContent = resolveFormItemHelp(input)
      if (helpContent !== undefined) {
        bindings.help = helpContent
      }
    }
    const requiredMark = resolveRequiredMark(input, props)
    if (requiredMark !== undefined) {
      bindings.requiredMark = requiredMark
    }
    return bindings
  },
  async validateField(value, rules, context) {
    const results: AllValidateResult[] = await validateByRules(
      value,
      rules as FormRule[],
      {
        formData: context.values,
        name: context.field,
      },
    )
    return results
      .filter((item) => !item.result)
      .map((item) => resolveCheckMessage(item, context))
  },
}

let currentAdapter = tdesignSFormAdapter

export function setSFormAdapter(adapter: SFormAdapter): void {
  currentAdapter = adapter
}

export function getSFormAdapter(): SFormAdapter {
  return currentAdapter
}
