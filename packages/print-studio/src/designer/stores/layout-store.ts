import { defineStore } from 'pinia'
import { markRaw, shallowReactive } from 'vue'

import type { ElementLayoutPatch } from '../../core/types'
import type { createDocumentStore } from './document-store'
import type { LayoutRule } from './types'

import { findElement } from '../../core/document-model'

/**
 * 布局领域 store：布局规则（LayoutRule）的注册与统一应用。
 *
 * 插件或领域 store 经 `register` 挂接布局规则（如跟随块的间距联动）；
 * 元素被移动或重塑后，`apply` 依次执行全部规则并把产生的布局补丁写回
 * 文档，返回实际应用的补丁列表。`register` 返回反注册函数。
 *
 * 经 `store.layout.*` 命名空间访问：
 *
 * @example
 * ```ts
 * const editor = useEditorStore()
 * const unregister = editor.layout.register('my-rule', (document, moved) => {
 *   return moved.length ? [{ id: moved[0], patch: { x: 0 } }] : []
 * })
 * editor.layout.apply(movedIds, reshapedIds)
 * unregister()
 * ```
 */
export function createLayoutStore(deps: {
  document: Pick<ReturnType<typeof createDocumentStore>, 'data'>
}) {
  return defineStore('editor-layout', () => {
    const rules = shallowReactive(new Map<string, LayoutRule>())

    function register(id: string, rule: LayoutRule): () => void {
      const previous = rules.get(id)
      rules.set(id, markRaw(rule))
      return () => {
        if (rules.get(id) !== rule) {
          return
        }
        if (previous) {
          rules.set(id, previous)
        } else {
          rules.delete(id)
        }
      }
    }

    function apply(
      movedElementIds: readonly string[] = [],
      reshapedElementIds: readonly string[] = [],
    ): ElementLayoutPatch[] {
      const patches: ElementLayoutPatch[] = []
      for (const rule of rules.values()) {
        for (const entry of rule(
          deps.document.data,
          movedElementIds,
          reshapedElementIds,
        )) {
          const found = findElement(deps.document.data, entry.id)
          if (!found) {
            continue
          }
          Object.assign(found.node, entry.patch)
          patches.push(entry)
        }
      }
      return patches
    }

    return { apply, register, rules }
  })()
}
