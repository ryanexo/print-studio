import { defineStore } from 'pinia'
import { computed } from 'vue'

import type { PageNode } from '@/core/types'

import type { EditingPagePatch, EditingScopeProvider } from './types'

export type { EditingScope, EditingScopeProvider } from './types'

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

    function activate(pageId: string): void {
      if (get.value(pageId)) {
        current.value.provider.activate(pageId)
      }
    }

    function updatePage(pageId: string, patch: EditingPagePatch): void {
      if (get.value(pageId)) {
        current.value.provider.updatePage(pageId, patch)
      }
    }

    return { activate, active, get, id, layoutMode, pageGap, pages, updatePage }
  })()
}
