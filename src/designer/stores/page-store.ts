import { defineStore } from 'pinia'
import { computed, ref, toRefs } from 'vue'

import type { ElementRegistry } from '@/core/element-registry'
import type { PageNode } from '@/core/types'

import {
  cloneElement,
  createId,
  createPage,
  findElementContainer,
  resolveDocumentPageLayout,
  resolveDocumentTemplate,
} from '@/core/document-model'
import { elementRegistry } from '@/core/element-registry'
import { DesignerException } from '@/core/errors'
import { pruneFollowBlocks } from '@/core/follow-block'
import {
  captureLayoutReferences,
  copyLayoutReferences,
} from '@/core/layout-references'
import { copyPageExtensions, prunePageExtensions } from '@/core/page-extensions'
import { resolvePageLayout } from '@/core/page-layout'
import { round } from '@/core/units'
import { trans } from '@/locales/runtime'

import type { createDocumentStore } from './document-store'
import type { createHistoryStore } from './history-store'
import type { createUiStore } from './ui-store'

export function createPageStore(deps: {
  document: Pick<ReturnType<typeof createDocumentStore>, 'data'>
  elements?: ElementRegistry
  history: Pick<ReturnType<typeof createHistoryStore>, 'commit'>
  ui: Pick<ReturnType<typeof createUiStore>, 'toast'>
}) {
  return defineStore('editor-page', () => {
    const { data: document } = toRefs(deps.document)
    const pushHistory = deps.history.commit
    const toast = deps.ui.toast

    const selectedPageId = ref('')

    const list = computed(() => document.value.pages)
    const canRemove = computed(() => list.value.length > 1)
    const activeIndex = computed(() => getPageIndex(activePageId.value))

    function getPage(id: string): PageNode | undefined {
      return list.value.find((page) => page.id === id)
    }

    function getPageIndex(id: string): number {
      return list.value.findIndex((page) => page.id === id)
    }

    const activePage = computed<PageNode>(() => {
      const page = getPage(selectedPageId.value) ?? list.value[0]
      if (!page) {
        throw new Error('Document must contain at least one page')
      }

      return page
    })
    const activePageId = computed(() => activePage.value.id)

    function setActivePage(id: string): void {
      if (getPage(id)) {
        selectedPageId.value = id
      }
    }

    function addPage(
      width: number,
      height: number,
      name?: string,
      overrides: Partial<
        Pick<
          PageNode,
          | 'background'
          | 'height'
          | 'id'
          | 'margins'
          | 'name'
          | 'templateId'
          | 'width'
        >
      > = {},
    ): PageNode {
      if (overrides.id && findElementContainer(document.value, overrides.id)) {
        throw new Error(`Page already exists: ${overrides.id}`)
      }
      const layout = resolveDocumentPageLayout(
        document.value,
        { height, width, ...overrides },
        document.value.pages.length + 1,
      )
      const page = createPage(
        width,
        height,
        name ??
          trans('designer.pageStore.numberedPageName', {
            pageNumber: document.value.pages.length + 1,
          }),
        { ...overrides, ...layout },
      )
      document.value.pages.push(page)
      selectedPageId.value = page.id
      pushHistory()
      return page
    }

    function copyPage(pageId: string): void {
      const index = getPageIndex(pageId)
      if (index < 0) {
        return
      }
      const source = document.value.pages[index]
      const references = captureLayoutReferences(
        document.value,
        source.elements.map((node) => node.id),
      )
      const clone: PageNode = {
        ...resolvePageLayout(source),
        background: source.background,
        elements: source.elements.map((node) => {
          return {
            ...cloneElement(node),
            id: createId('el'),
          }
        }),
        guides: source.guides.map((guide) => {
          return {
            ...guide,
            id: createId('guide'),
          }
        }),
        id: createId('page'),
        name: trans('designer.pageStore.duplicatePageName', {
          pageName: source.name,
        }),
        templateId: source.templateId,
      }
      for (const [nodeIndex, sourceNode] of source.elements.entries()) {
        copyPageExtensions(
          document.value,
          sourceNode,
          clone.elements[nodeIndex],
          deps.elements ?? elementRegistry,
        )
      }
      document.value.pages.splice(index + 1, 0, clone)
      copyLayoutReferences(
        document.value,
        references,
        new Map(
          source.elements.map((node, nodeIndex) => [
            node.id,
            clone.elements[nodeIndex].id,
          ]),
        ),
        clone.id,
        createId,
      )
      selectedPageId.value = clone.id
      pushHistory()
    }

    function removePage(pageId: string): void {
      if (!canRemove.value) {
        toast(trans('designer.pageStore.lastPageMessage'))
        return
      }
      const index = getPageIndex(pageId)
      if (index < 0) {
        return
      }

      const wasActive = activePageId.value === pageId
      if (wasActive) {
        selectedPageId.value = list.value[index > 0 ? index - 1 : 1].id
      }

      document.value.pages.splice(index, 1)
      prunePageExtensions(document.value)
      document.value.elementGroups = document.value.elementGroups?.filter(
        (group) => group.pageId !== pageId,
      )
      document.value.repeatGroups = document.value.repeatGroups?.filter(
        (group) => group.pageId !== pageId,
      )
      pruneFollowBlocks(document.value)
      pushHistory()
    }

    function updatePage(
      pageId: string,
      patch: Partial<
        Pick<
          PageNode,
          'background' | 'height' | 'margins' | 'name' | 'templateId' | 'width'
        >
      >,
    ): void {
      const page = getPage(pageId)
      if (!page) {
        return
      }
      if (
        document.value.templates?.find((item) => item.id === patch.templateId)
          ?.owner
      ) {
        throw new DesignerException(
          trans('core.pageExtensions.internalTemplate'),
          { code: 'template.internal-resource' },
        )
      }
      const candidate = { ...page, ...patch }
      const template = resolveDocumentTemplate(document.value, candidate)
      const layout = resolvePageLayout(template?.page ?? candidate)
      if (template) {
        candidate.background = page.background
      }

      Object.assign(page, candidate, layout)
      pushHistory()
    }

    /** 移动页面（画板）的全局位置；`null` 恢复自动布局。不触碰内部元素的局部坐标。 */
    function movePage(
      pageId: string,
      position: null | { x: number; y: number },
    ): void {
      const page = getPage(pageId)
      if (!page) {
        return
      }

      if (
        position &&
        (!Number.isFinite(position.x) || !Number.isFinite(position.y))
      ) {
        throw new Error('Page position must contain finite coordinates')
      }

      if (position === null) {
        delete page.position
      } else {
        page.position = {
          x: Math.max(0, round(position.x, 2)),
          y: Math.max(0, round(position.y, 2)),
        }
      }
      pushHistory()
    }

    return {
      active: activePage,
      activeId: activePageId,
      activeIndex,
      add: addPage,
      canRemove,
      copy: copyPage,
      get: computed(() => getPage),
      getIndex: computed(() => getPageIndex),
      has: computed(() => {
        return function has(id: string): boolean {
          return getPage(id) !== undefined
        }
      }),
      list,
      move: movePage,
      remove: removePage,
      setActive: setActivePage,
      update: updatePage,
    }
  })()
}
