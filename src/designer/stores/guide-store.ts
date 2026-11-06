import { defineStore } from 'pinia'
import { computed, toRefs } from 'vue'

import type { Guide, PageNode } from '@/core/types'

import {
  createId,
  findElementContainer, iterateElementContainers 
} from '@/core/document-model'
import { round } from '@/core/units'

import type { createDocumentStore } from './document-store'
import type { createHistoryStore } from './history-store'
import type { createPageStore } from './page-store'
import type { MutationOptions } from './types'

export function createGuideStore(deps: {
  document: Pick<ReturnType<typeof createDocumentStore>, 'data'>
  history: Pick<ReturnType<typeof createHistoryStore>, 'commit'>
  page: Pick<ReturnType<typeof createPageStore>, 'get'>
}) {
  return defineStore('editor-guide', () => {
    const { data: document } = toRefs(deps.document)
    const pushHistory = deps.history.commit

    /** 容器统一解析：文档页面优先，其次页面模板容器（模板编辑态参考线全能力） */
    function getContainer(containerId: string): PageNode | undefined {
      return findElementContainer(document.value, containerId)
    }

    const hasAny = computed(() =>
      document.value.pages.some((page) => page.guides.length > 0),
    )

    function getGuidesByPage(pageId: string): Guide[] {
      return getContainer(pageId)?.guides ?? []
    }

    function getGuide(pageId: string, guideId: string): Guide | undefined {
      return getGuidesByPage(pageId).find((guide) => guide.id === guideId)
    }

    function findGuide(id: string): null | { guide: Guide; page: PageNode } {
      for (const page of iterateElementContainers(document.value)) {
        const guide = getGuide(page.id, id)
        if (guide) {
          return { guide, page }
        }
      }
      return null
    }

    function addGuide(
      pageId: string,
      orientation: Guide['orientation'],
      position: number,
      options: MutationOptions = {},
    ): Guide | null {
      const page = getContainer(pageId)
      if (!page) {
        return null
      }
      const guide: Guide = {
        id: createId('guide'),
        orientation,
        position: round(position),
      }
      page.guides.push(guide)
      if (!options.transient) {
        pushHistory()
      }
      return guide
    }

    function moveGuide(
      pageId: string,
      guideId: string,
      position: number,
      options: MutationOptions = {},
    ): void {
      const guide = getGuide(pageId, guideId)
      if (guide) {
        guide.position = round(position)
        if (!options.transient) {
          pushHistory()
        }
      }
    }

    function removeGuide(
      pageId: string,
      guideId: string,
      options: MutationOptions = {},
    ): void {
      const page = getContainer(pageId)
      if (page) {
        page.guides = page.guides.filter((item) => item.id !== guideId)
        if (!options.transient) {
          pushHistory()
        }
      }
    }

    function clearGuides(pageId?: string): void {
      for (const page of document.value.pages) {
        if (!pageId || page.id === pageId) {
          page.guides = []
        }
      }
      pushHistory()
    }
    return {
      add: addGuide,
      clear: clearGuides,
      find: computed(() => findGuide),
      get: computed(() => getGuide),
      getByPage: computed(() => getGuidesByPage),
      hasAny,
      move: moveGuide,
      remove: removeGuide,
    }
  })()
}
