import type { Component } from 'vue'

import { shallowReactive } from 'vue'

import { trans } from '../../locales/runtime'
import { reportWarning } from './diagnostics'

/**
 * 全局注册表（模块级单例）：注册后全应用生效，无实例级注册入口。
 * 类型层的配套扩展见 types.ts 中 SFormComponentRegistry / SFormLayoutRegistry。
 */

export const BUILTIN_LAYOUT_TYPES = ['grid', 'flex'] as const

/**
 * 内置布局类型标识联合类型，由 {@link BUILTIN_LAYOUT_TYPES} 派生。
 *
 * 内置布局的容器参数平铺在布局配置对象顶层。
 */
export type SFormBuiltinLayoutType = (typeof BUILTIN_LAYOUT_TYPES)[number]

/**
 * 判断布局类型标识是否为内置布局（`'grid'` 或 `'flex'`）。
 */
export function isBuiltinSFormLayoutType(
  type: string,
): type is SFormBuiltinLayoutType {
  return (BUILTIN_LAYOUT_TYPES as readonly string[]).includes(type)
}

/**
 * 注册自定义表单控件或布局组件时的可选配置。
 */
export interface RegisterSFormOptions {
  /** 覆盖已注册的同名控件或布局时是否静默允许；为 `true` 时不输出开发环境覆盖告警，缺省为 `false`。 */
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
