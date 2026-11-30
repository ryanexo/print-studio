import { defineStore } from 'pinia'
import { computed } from 'vue'

import type { PageNode } from '../../core/types'
import type { EditingPagePatch, EditingScopeProvider } from './types'

/** 编辑作用域契约的重导出，供装配方声明依赖时使用。 */
export type { EditingScope, EditingScopeProvider } from './types'

/**
 * 编辑作用域 store：解析当前可编辑页面集合（普通文档或模板编辑态）。
 *
 * 按注册顺序轮询编辑范围提供者（EditingScopeProvider），以第一个解析出范围的提供者为当前编辑范围：
 * - `pages` / `active` / `get`：可编辑页面集合与活动页；
 * - `id` / `layoutMode` / `pageGap`：范围标识与画板布局参数；
 * - `activate(pageId)`：切换活动页；`updatePage(pageId, patch)`：修改页面设置。
 *
 * 经聚合入口注册提供者，通过 `store.scope.*` 命名空间访问。
 */
export function createScopeStore(providers: EditingScopeProvider[]) {
  return defineStore('editor-scope', () => {
    const current = computed(() => {
      for (const provider of providers) {
        const scope = provider.resolve()
        if (scope) {
          return { provider, scope }
        }
      }
      throw new Error('No editing scope available')
    })
    const id = computed(() => current.value.scope.id)
    const pages = computed(() => current.value.scope.pages)
    const layoutMode = computed(() => current.value.scope.layoutMode)
    const pageGap = computed(() => current.value.scope.pageGap)
    const active = computed(() => {
      return (
        pages.value.find((page) => page.id === current.value.scope.activeId) ??
        pages.value[0]
      )
    })
    const get = computed(() => {
      return function get(pageId: string): PageNode | undefined {
        return pages.value.find((page) => page.id === pageId)
      }
    })

    /** 切换活动页；页面不在当前范围时忽略。 */
    function activate(pageId: string): void {
      if (get.value(pageId)) {
        current.value.provider.activate(pageId)
      }
    }

    /** 修改范围内页面设置（背景、尺寸、页边距、名称）；页面不在当前范围时忽略。 */
    function updatePage(pageId: string, patch: EditingPagePatch): void {
      if (get.value(pageId)) {
        current.value.provider.updatePage(pageId, patch)
      }
    }

    return { activate, active, get, id, layoutMode, pageGap, pages, updatePage }
  })()
}
