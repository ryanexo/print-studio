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

import type {
  SFormFieldMessages,
  SFormValidateStatus,
  SFormValues,
} from './types'

import { trans } from '../../locales/runtime'

/**
 * 单条校验规则的执行结果，作为适配器层与状态层之间的中立契约，屏蔽不同 UI 库的校验返回差异。
 */
export interface SFormRuleCheckResult {
  /** 校验失败时的提示文案；适配器在返回前会补齐默认模板消息。 */
  message?: string
  /** 该条规则是否校验通过（`true` 表示通过，`false` 表示失败）。 */
  result: boolean
  /** 失败严重级别：`'error'` 阻塞提交，`'warning'` 仅提示而不阻塞提交；缺省按 `'error'` 处理。 */
  type?: 'error' | 'warning'
}

/**
 * 传给 {@link SFormAdapter.itemBindings} 的字段状态视图，由 `FieldRenderer` 汇总 schema 属性与状态层数据后传入。
 */
export interface SFormItemBindingInput {
  /** 字段值路径，映射为底层表单项的字段标识（如 `name`）。 */
  field: string
  /** schema 配置的手动帮助文案；设置时覆盖状态层校验消息展示（优先级低于 `itemProps.help`）。 */
  help?: string
  /** schema 配置的表单项标签文案。 */
  label?: string
  /** 状态层当前派生的错误与警告消息集合，是否在界面展示由 `showMessage` 决定。 */
  messages: SFormFieldMessages
  /** schema 上显式声明的必填星号开关。 */
  required?: boolean
  /** 表单级 `requiredMark` 是否已固定为布尔值；未指定时为 `undefined`，供适配器判断是否依据 `rules` 补偿必填星号。 */
  requiredMarkPinned?: boolean
  /** 字段配置的校验规则列表，供适配器判断是否含 `required` 规则以补偿必填星号。 */
  rules?: unknown[]
  /** 是否展示状态层派生的校验消息；回落表单级 `formProps.showErrorMessage`，缺省为 `true`。 */
  showMessage?: boolean
  /** 经手动覆盖与状态层自动推导解析后的最终校验展示状态。 */
  status?: SFormValidateStatus
}

/**
 * `SForm` 的 UI 库适配器契约，封装底层表单容器、表单项组件、属性映射与单字段校验逻辑，可通过 `setSFormAdapter` 替换。
 */
export interface SFormAdapter {
  /**
   * 清除底层表单实例上的校验状态；缺省 `fields` 时清除全部字段。
   *
   * @param instance - 底层表单组件实例。
   * @param fields - 待清除校验状态的字段路径列表。
   */
  clearValidate(instance: unknown, fields?: string[]): void
  /** 底层表单根容器组件（默认适配器为 TDesign `Form`）。 */
  form: Component
  /**
   * 将实时表单值与透传 `formProps` 转换为底层表单容器可接收的 props 对象。
   *
   * @param values - 表单当前实时值对象。
   * @param props - 合并禁用与只读状态后的表单透传 props。
   */
  formBindings(
    values: SFormValues,
    props: Record<string, unknown>,
  ): Record<string, unknown>
  /** 底层表单项包装组件（默认适配器为 TDesign `FormItem`）。 */
  formItem: Component
  /**
   * 将字段状态视图与透传 `itemProps` 转换为底层表单项组件可接收的 props 对象。
   *
   * @param input - 当前字段的状态与基础配置视图。
   * @param props - schema 上配置的 `itemProps` 透传属性。
   */
  itemBindings(
    input: SFormItemBindingInput,
    props: Record<string, unknown>,
  ): Record<string, unknown>
  /**
   * 按底层 UI 库规则语义校验单个字段，返回包含默认提示文案的失败结果列表。
   *
   * @param value - 当前字段值。
   * @param rules - 待执行的校验规则列表。
   * @param context - 校验上下文，供跨字段校验器与默认错误消息模板使用。
   */
  validateField(
    value: unknown,
    rules: unknown[],
    context: {
      /** 待校验字段的路径。 */
      field: string
      /** 字段标签文案，用于填充默认错误消息模板中的字段名占位符。 */
      label?: string
      /** 当前表单的实时值对象，供跨字段自定义校验器读取。 */
      values: SFormValues
    },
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
      lines.map((line) => h('div', line)),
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
