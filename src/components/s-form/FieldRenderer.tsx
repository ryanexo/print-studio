import type { PropType } from 'vue'

import { computed, defineComponent, h, inject } from 'vue'

import type { SFormContext } from './context'
import type { SFormSchemaItem, SFormSlotConfig } from './types'

import { SFormContextKey } from './context'
import { reportError, reportWarning } from './diagnostics'
import { getSFormComponent } from './registry'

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
      reportWarning(`字段 "${field}" 引用的插槽 "${value}" 在 SForm 上不存在`)
    }
  }
  return resolved
}

/**
 * 单个字段的渲染器：t-form-item（label / 校验 / 错误展示）+ 已注册的表单组件。
 * 值经 SFormContext 读写，插槽经 SForm 透传。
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

    return () => {
      const { item } = props
      const control = component.value
      if (!control) {
        // 字段会静默消失，属于数据正确性问题，全环境报告
        if (!reportedTypes.has(item.type)) {
          reportedTypes.add(item.type)
          reportError(
            `组件类型 "${item.type}" 未注册，请先调用 registerSFormComponent 完成全局注册（并同步扩展 SFormComponentRegistry 类型）`,
          )
        }
        return null
      }

      const itemProps = item.itemProps ?? {}
      if (!context) {
        return null
      }
      const formItemBindings = context.adapter.itemBindings(
        item.field,
        item.label,
        item.rules,
        itemProps,
      )

      const userProps = (item.props ?? {}) as Record<string, unknown>
      const userModelUpdate = userProps['onUpdate:modelValue']
      const controlBindings: Record<string, unknown> = {
        ...userProps,
        modelValue: value.value,
        'onUpdate:modelValue': (next: unknown) => {
          if (typeof userModelUpdate === 'function') {
            userModelUpdate(next)
          }
          context?.setFieldValue(item.field, next)
        },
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
