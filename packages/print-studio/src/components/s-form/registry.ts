import type { Component } from 'vue'

import { shallowReactive } from 'vue'

import { trans } from '../../locales/runtime'
import { reportWarning } from './diagnostics'

/**
 * 全局注册表（模块级单例）：注册后全应用生效，无实例级注册入口。
 * 类型层的配套扩展见 types.ts 中 SFormComponentRegistry / SFormLayoutRegistry。
 */

export const BUILTIN_LAYOUT_TYPES = ['grid', 'flex'] as const
export type SFormBuiltinLayoutType = (typeof BUILTIN_LAYOUT_TYPES)[number]

/**
 * 内置布局的配置参数平铺在 layout 配置上；自定义布局的参数收拢在 params 键下
 */
export function isBuiltinSFormLayoutType(
  type: string,
): type is SFormBuiltinLayoutType {
  return (BUILTIN_LAYOUT_TYPES as readonly string[]).includes(type)
}

export interface RegisterSFormOptions {
  /**
   * 覆盖已存在的注册项时不告警
   */
  override?: boolean
}

const componentRegistry = shallowReactive(new Map<string, Component>())
const layoutRegistry = shallowReactive(new Map<string, Component>())

export function registerSFormComponent(
  type: string,
  component: Component,
  options?: RegisterSFormOptions,
): void {
  if (
    import.meta.env.DEV &&
    typeof component === 'object' &&
    component !== null
  ) {
    const definition = component as {
      emits?: Record<string, unknown> | string[]
      props?: Record<string, unknown> | string[]
    }
    const hasModel = Array.isArray(definition.props)
      ? definition.props.includes('modelValue')
      : !!definition.props && 'modelValue' in definition.props
    const hasUpdate = Array.isArray(definition.emits)
      ? definition.emits.includes('update:modelValue')
      : !!definition.emits && 'update:modelValue' in definition.emits
    if (!hasModel || !hasUpdate) {
      reportWarning(
        trans('components.registry.invalidModelContract', {
          componentType: type,
        }),
      )
    }
  }
  if (componentRegistry.has(type) && !options?.override) {
    reportWarning(
      trans('components.registry.componentOverridden', { componentType: type }),
    )
  }
  componentRegistry.set(type, component)
}

export function registerSFormComponents(
  components: Record<string, Component>,
  options?: RegisterSFormOptions,
): void {
  for (const [type, component] of Object.entries(components)) {
    registerSFormComponent(type, component, options)
  }
}

export function unregisterSFormComponent(type: string): void {
  componentRegistry.delete(type)
}

/**
 * @internal
 */
export function getSFormComponent(type: string): Component | undefined {
  return componentRegistry.get(type)
}

export function registerSFormLayout(
  type: string,
  component: Component,
  options?: RegisterSFormOptions,
): void {
  if (layoutRegistry.has(type) && !options?.override) {
    reportWarning(
      trans('components.registry.layoutOverridden', { layoutType: type }),
    )
  }
  layoutRegistry.set(type, component)
}

export function registerSFormLayouts(
  layouts: Record<string, Component>,
  options?: RegisterSFormOptions,
): void {
  for (const [type, component] of Object.entries(layouts)) {
    registerSFormLayout(type, component, options)
  }
}

export function unregisterSFormLayout(type: string): void {
  layoutRegistry.delete(type)
}

/**
 * @internal
 */
export function getSFormLayout(type: string): Component | undefined {
  return layoutRegistry.get(type)
}
