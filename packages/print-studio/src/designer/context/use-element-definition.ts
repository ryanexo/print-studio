import { computed, onScopeDispose, ref } from 'vue'

import type { ElementRegistry } from '../../core/element-registry'

import { useEditorContext } from './editor-context'

/**
 * 在元素注册表上执行查询并保持响应式：`elements:changed` 事件触发时重新计算。
 *
 * @param query - 接收元素注册表的查询函数，返回派生数据。
 * @returns 只读计算属性，取值为 `query` 的返回值。
 */
export function useElementRegistryQuery<T>(
  query: (elements: ElementRegistry) => T,
) {
  const ctx = useEditorContext()
  const revision = ref(0)
  const unsubscribe = ctx.events.on('elements:changed', () => {
    revision.value += 1
  })
  onScopeDispose(unsubscribe)

  return computed(() => {
    void revision.value
    return query(ctx.elements)
  })
}

/**
 * 按元素类型读取元素定义并保持响应式（定义变更时自动更新）。
 *
 * @param getType - 返回元素类型的 getter；返回 `undefined` 时结果为 `undefined`。
 * @returns 只读计算属性，取值为对应的元素定义。
 */
export function useElementDefinition(getType: () => string | undefined) {
  return useElementRegistryQuery((elements) => {
    const type = getType()
    return type ? elements.get(type) : undefined
  })
}
