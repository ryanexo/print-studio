import type { ElementDefinition } from './element-registry'

/** 创建、导入和输出共用的属性入口；嵌套配置由元素自己的 normalizeProps 处理。 */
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
