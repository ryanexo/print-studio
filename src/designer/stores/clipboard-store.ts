import { cloneDeep } from 'es-toolkit'
import { defineStore } from 'pinia'
import { computed, ref, toRefs } from 'vue'

import type { ElementRegistry } from '@/core/element-registry'
import type { LayoutReferences } from '@/core/layout-references'
import type { ElementNode, PageTemplate } from '@/core/types'

import { cloneElement, createId } from '@/core/document-model'
import { elementRegistry } from '@/core/element-registry'
import { translateNodePatch } from '@/core/geometry'
import {
  captureLayoutReferences,
  copyLayoutReferences,
} from '@/core/layout-references'
import { copyPageExtensions } from '@/core/page-extensions'
import { trans } from '@/locales/runtime'

import type { createDocumentStore } from './document-store'
import type { createElementStore } from './element-store'
import type { createHistoryStore } from './history-store'
import type { createScopeStore } from './scope-store'
import type { createSelectionStore } from './selection-store'
import type { createUiStore } from './ui-store'

export function createClipboardStore(deps: {
  document: Pick<ReturnType<typeof createDocumentStore>, 'data'>
  element: Pick<ReturnType<typeof createElementStore>, 'removeSelected'>
  elements?: ElementRegistry
  history: Pick<ReturnType<typeof createHistoryStore>, 'commit'>
  scope: Pick<ReturnType<typeof createScopeStore>, 'active'>
  selection: Pick<
    ReturnType<typeof createSelectionStore>,
    'set' | 'unlockedNodes'
  >
  ui: Pick<ReturnType<typeof createUiStore>, 'toast'>
}) {
  return defineStore('editor-clipboard', ({ action }) => {
    const { unlockedNodes: selectedNodes } = toRefs(deps.selection)
    const toast = deps.ui.toast
    const removeSelection = deps.element.removeSelected
    const { active: activePage } = toRefs(deps.scope)
    const pushHistory = deps.history.commit

    const clipboard = ref<ElementNode[]>([])
    const pageExtensions = ref<PageTemplate[]>([])
    const references = ref<LayoutReferences>({
      elementGroups: [],
      followBlocks: [],
      repeatGroups: [],
    })

    const copySelection = action((): void => {
      const nodes = selectedNodes.value
      if (nodes.length === 0) {
        return
      }
      clipboard.value = nodes.map((node) => cloneElement(node))
      pageExtensions.value = cloneDeep(deps.document.data.templates ?? [])
      references.value = captureLayoutReferences(
        deps.document.data,
        nodes.map((node) => node.id),
      )
      toast(
        trans('designer.clipboardStore.selectionCopiedMessage', {
          count: nodes.length,
        }),
      )
    }, 'copy')

    const cutSelection = action((): void => {
      copySelection()
      removeSelection()
    }, 'cut')

    const pasteClipboard = action((): void => {
      if (clipboard.value.length === 0) {
        return
      }
      const page = activePage.value
      if (!page) {
        return
      }
      const created: string[] = []
      const mapping = new Map<string, string>()
      for (const source of clipboard.value) {
        const clone = cloneElement(source)
        clone.id = createId('el')
        // translateNodePatch：点驱动元素（线）连带平移顶点
        Object.assign(clone, translateNodePatch(clone, 3, 3))
        copyPageExtensions(
          deps.document.data,
          source,
          clone,
          deps.elements ?? elementRegistry,
          { ...deps.document.data, templates: pageExtensions.value },
        )
        page.elements.push(clone)
        created.push(clone.id)
        mapping.set(source.id, clone.id)
      }
      if (deps.document.data.pages.some((entry) => entry.id === page.id)) {
        copyLayoutReferences(
          deps.document.data,
          references.value,
          mapping,
          page.id,
          createId,
        )
      }
      deps.selection.set(created)
      pushHistory()
      toast(
        trans('designer.clipboardStore.selectionPastedMessage', {
          count: created.length,
        }),
        'success',
      )
    }, 'paste')
    return {
      copy: copySelection,
      cut: cutSelection,
      isEmpty: computed(() => clipboard.value.length === 0),
      nodes: clipboard,
      paste: pasteClipboard,
    }
  })()
}
