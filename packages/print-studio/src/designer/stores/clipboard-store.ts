import { cloneDeep } from 'es-toolkit'
import { defineStore } from 'pinia'
import { computed, ref, toRefs } from 'vue'

import type { ElementRegistry } from '@/core/element-registry'
import type { Point } from '@/core/geometry'
import type { LayoutReferences } from '@/core/layout-references'
import type { ElementNode, PageTemplate } from '@/core/types'
import type { PastePosition } from '@/designer-types'

import {
  cloneElement,
  createId,
  iterateElementContainers,
} from '@/core/document-model'
import { elementRegistry } from '@/core/element-registry'
import { translateNodePatch } from '@/core/geometry'
import {
  captureLayoutReferences,
  copyLayoutReferences,
} from '@/core/layout-references'
import { copyPageExtensions } from '@/core/page-extensions'
import { resolvePastePlacement } from '@/designer/interactions/paste-position'
import { trans } from '@/locales/runtime'

import type { createDocumentStore } from './document-store'
import type { createElementStore } from './element-store'
import type { createHistoryStore } from './history-store'
import type { createScopeStore } from './scope-store'
import type { createSelectionStore } from './selection-store'
import type { createUiStore } from './ui-store'
import type { createViewStore } from './view-store'

export function createClipboardStore(deps: {
  document: Pick<ReturnType<typeof createDocumentStore>, 'data'>
  element: Pick<ReturnType<typeof createElementStore>, 'removeSelected'>
  elements?: ElementRegistry
  history: Pick<ReturnType<typeof createHistoryStore>, 'commit'>
  scope: Pick<
    ReturnType<typeof createScopeStore>,
    'activate' | 'active' | 'pages'
  >
  selection: Pick<
    ReturnType<typeof createSelectionStore>,
    'set' | 'unlockedNodes'
  >
  ui: Pick<ReturnType<typeof createUiStore>, 'toast'>
  view: Pick<
    ReturnType<typeof createViewStore>,
    'cursorContent' | 'originOf' | 'viewportCenter'
  >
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

    const sourceOrigins = ref(new Map<string, Point>())

    function captureSourceOrigins(nodes: ElementNode[]): Map<string, Point> {
      const ids = new Set(nodes.map((node) => node.id))
      const origins = new Map<string, Point>()
      for (const page of iterateElementContainers(deps.document.data)) {
        const origin = deps.view.originOf(page.id) ?? page.position
        if (!origin) {
          continue
        }
        for (const node of page.elements) {
          if (ids.has(node.id)) {
            origins.set(node.id, { ...origin })
          }
        }
      }
      return origins
    }

    const copySelection = action((): void => {
      const nodes = selectedNodes.value
      if (nodes.length === 0) {
        return
      }
      sourceOrigins.value = captureSourceOrigins(nodes)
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

    const pasteClipboard = action(
      (position: PastePosition = 'viewport', cursor?: Point): void => {
        if (clipboard.value.length === 0) {
          return
        }
        const active = activePage.value
        if (!active) {
          return
        }

        const { offsetOf, page } = resolvePastePlacement({
          active,
          cursor: cursor ?? deps.view.cursorContent,
          nodes: clipboard.value,
          originOf: deps.view.originOf,
          pages: deps.scope.pages,
          position,
          sourceOrigins: sourceOrigins.value,
          viewportCenter: deps.view.viewportCenter,
        })

        const created: string[] = []
        const mapping = new Map<string, string>()
        for (const source of clipboard.value) {
          const clone = cloneElement(source)
          clone.id = createId('el')
          const { x, y } = offsetOf(source.id)
          if (x !== 0 || y !== 0) {
            Object.assign(clone, translateNodePatch(clone, x, y))
          }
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
        if (page.id !== active.id) {
          deps.scope.activate(page.id)
        }
        deps.selection.set(created)
        pushHistory()
        toast(
          trans('designer.clipboardStore.selectionPastedMessage', {
            count: created.length,
          }),
          'success',
        )
      },
      'paste',
    )
    return {
      copy: copySelection,
      cut: cutSelection,
      isEmpty: computed(() => clipboard.value.length === 0),
      nodes: clipboard,
      paste: pasteClipboard,
    }
  })()
}
