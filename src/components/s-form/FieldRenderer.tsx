import type { PropType } from 'vue'

import { computed, defineComponent, h, inject, provide } from 'vue'

import { trans } from '@/locales/runtime'

import type { SFormItemBindingInput } from './adapter'
import type { SFormContext } from './context'
import type { SFormSchemaItem, SFormSlotConfig } from './types'

import { SFormContextKey } from './context'
import { reportError, reportWarning } from './diagnostics'
import { SFormFieldContextKey } from './field-status'
import { getSFormComponent } from './registry'
import { resolveFieldStatus } from './states'

/**
 * 已报告过的未注册类型（去重，避免渲染帧内重复刷屏）
 */
const reportedTypes = new Set<string>()

/**
 * 把插槽配置（字符串引用 / 渲染函数）解析为可传给组件的 slots 对象
 */
function resolveSlotConfig(
  config: SFormSlotConfig | undefined,
  formSlots: Record<string, unknown>,
  field: string,
): Record<string, (...args: unknown[]) => unknown> | undefined {
  if (!config) {
    return undefined
  }
  const resolved: Record<string, (...args: unknown[]) => unknown> = {}
  for (const [slotName, value] of Object.entries(config)) {
    if (typeof value === 'function') {
      resolved[slotName] = value as (...args: unknown[]) => unknown
      continue
    }
    const slotFn = formSlots[value]
    if (typeof slotFn === 'function') {
      resolved[slotName] = slotFn as (...args: unknown[]) => unknown
    } else {
      reportWarning(
        trans('components.fieldRenderer.missingSlot', {
          fieldName: field,
          slotName: value,
        }),
      )
    }
  }
  return resolved
}

/**
 * 单个字段的渲染器：t-form-item（label / 状态 / 消息展示）+ 已注册的表单组件。
 * 值经 SFormContext 读写，插槽经 SForm 透传；
 * 用户输入路径负责置 touched 并调度校验，失焦路径调度 blur 校验。
 */
export default defineComponent({
  name: 'SFormFieldRenderer',
  props: {
    item: { required: true, type: Object as PropType<SFormSchemaItem> },
  },
  setup(props) {
    const context = inject(SFormContextKey, undefined) as
      SFormContext | undefined
    const component = computed(() => getSFormComponent(props.item.type))
    const value = computed(() =>
      context ? getFieldValue(context, props.item.field) : undefined,
    )
    const fieldState = computed(() => {
      if (!context) {
        return undefined
      }
      return context.fieldStates[props.item.field]
    })

    /**
     * 向字段内注册的自定义控件下发实时校验状态（antd Form.Item.useStatus 对等物）
     */
    provide(SFormFieldContextKey, {
      errors: computed(() => fieldState.value?.errorMessages ?? []),
      status: computed(() =>
        resolveFieldStatus(props.item.status, fieldState.value),
      ),
      touched: computed(() => fieldState.value?.touched ?? false),
      warnings: computed(() => fieldState.value?.warningMessages ?? []),
    })

    function getFieldValue(ctx: SFormContext, field: string): unknown {
      // 直接读取，保持对 values 对应路径的响应式依赖
      let current: unknown = ctx.values
      for (const key of field.split('.')) {
        if (current === null || typeof current !== 'object') {
          return undefined
        }
        current = (current as Record<string, unknown>)[key]
      }
      return current
    }

    /**
     * 归集 adapter.itemBindings 所需的字段状态视图
     */
    function buildBindingInput(): SFormItemBindingInput {
      const state = fieldState.value
      return {
        field: props.item.field,
        help: props.item.help,
        label: props.item.label,
        messages: {
          errorMessages: state?.errorMessages ?? [],
          warningMessages: state?.warningMessages ?? [],
        },
        required: props.item.required,
        requiredMarkPinned: context?.requiredMarkPinned,
        rules: props.item.rules,
        showMessage: context?.showMessage ?? true,
        status: resolveFieldStatus(props.item.status, state),
      }
    }

    return () => {
      const { item } = props
      const control = component.value
      if (!control) {
        // 字段会静默消失，属于数据正确性问题，全环境报告
        if (!reportedTypes.has(item.type)) {
          reportedTypes.add(item.type)
          reportError(
            trans('components.fieldRenderer.unregisteredComponent', {
              componentType: item.type,
            }),
          )
        }
        return null
      }

      const itemProps = item.itemProps ?? {}
      if (!context) {
        return null
      }
      const formItemBindings = context.adapter.itemBindings(
        buildBindingInput(),
        itemProps,
      )

      const userProps = (item.props ?? {}) as Record<string, unknown>
      const userModelUpdate = userProps['onUpdate:modelValue']
      const userBlur = userProps['onBlur']
      const controlBindings: Record<string, unknown> = {
        ...userProps,
        disabled: Boolean(userProps.disabled) || context.disabled,
        modelValue: value.value,
        onBlur: (event: unknown) => {
          if (typeof userBlur === 'function') {
            userBlur(event)
          }
          context.markFieldBlur(item.field)
        },
        'onUpdate:modelValue': (next: unknown) => {
          if (typeof userModelUpdate === 'function') {
            userModelUpdate(next)
          }
          context.setFieldValue(item.field, next)
          context.markFieldInput(item.field)
        },
        readonly: Boolean(userProps.readonly) || context.readonly,
      }

      const controlVNode = h(
        control,
        {
          ref: (instance: unknown) => {
            context?.collectFieldRef(item.field, instance)
          },
          ...controlBindings,
        },
        resolveSlotConfig(item.slots, context?.slots ?? {}, item.field) ?? {},
      )

      return h(
        context.adapter.formItem,
        { 'data-sform-field': item.field, ...formItemBindings },
        {
          default: () => [controlVNode],
          ...resolveSlotConfig(item.itemSlots, context.slots, item.field),
        },
      )
    }
  },
})
