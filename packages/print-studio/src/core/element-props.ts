import type { ElementDefinition } from './element-registry'

/**
 * 元素属性的统一入口：以元素定义的 `createProps()` 默认值为基底合并 `props`
 * （`undefined` 值跳过），再交给元素定义的 `normalizeProps` 校正。
 * 创建、导入与输出共用，保证属性结构一致；嵌套配置由元素自己的 normalizeProps 处理。
 */
export function normalizeElementProps(
  definition: ElementDefinition,
  props: Record<string, unknown> = {},
): Record<string, unknown> {
  const normalized = definition.createProps()
  for (const [key, value] of Object.entries(props)) {
    if (value !== undefined) {
      normalized[key] = value
    }
  }
  return definition.normalizeProps?.(normalized) ?? normalized
}
