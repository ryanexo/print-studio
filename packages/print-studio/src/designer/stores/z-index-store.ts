import { defineStore } from 'pinia'
import { computed, reactive } from 'vue'

import type { ZIndexOptions } from '../../core/z-index'

import { createZIndexState, ZIndexManager } from '../../core/z-index'

/**
 * 弹层层级领域 store：对话框、浮层等弹层的 z-index 分配与置顶判定。
 *
 * 围绕 {@link ZIndexManager} 提供响应式包装：`open` 登记弹层并分配递增
 * 层级，`close` 注销，`bringToFront` 置顶，`isTop` 判断弹层是否为最上层
 * 可交互弹层；`configure` 调整层级起始基准。
 *
 * 经 `store.zIndex.*` 命名空间访问：
 *
 * @example
 * ```ts
 * const editor = useEditorStore()
 * const id = editor.zIndex.open({ interactive: true })
 * editor.zIndex.isTop(id)  // 当前弹层是否在最上层
 * editor.zIndex.close(id)
 * ```
 */
export function createZIndexStore() {
  return defineStore('editor-z-index', () => {
    const state = reactive(createZIndexState())
    const manager = new ZIndexManager(state)
    const initialZIndex = computed(() => manager.initialZIndex)
    const currentZIndex = computed(() => manager.currentZIndex)
    const get = computed(() => manager.get.bind(manager))
    const isTop = computed(() => manager.isTop.bind(manager))

    function configure(value: number): void {
      manager.configure(value)
    }

    function nextZIndex(): number {
      return manager.nextZIndex()
    }

    function open(options?: ZIndexOptions): number {
      return manager.open(options)
    }

    function close(id: number): void {
      manager.close(id)
    }

    function bringToFront(id: number): number | undefined {
      return manager.bringToFront(id)
    }

    return {
      bringToFront,
      close,
      configure,
      currentZIndex,
      get,
      initialZIndex,
      isTop,
      nextZIndex,
      open,
      state,
    }
  })()
}
