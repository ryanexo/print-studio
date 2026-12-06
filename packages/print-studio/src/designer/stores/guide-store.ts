import { defineStore } from 'pinia'
import { computed, toRefs } from 'vue'

import type { Guide, PageNode } from '../../core/types'
import type { createHistoryStore } from './history-store'
import type { createScopeStore } from './scope-store'
import type { MutationOptions } from './types'

import { createId } from '../../core/document-model'
import { round } from '../../core/units'

/**
 * 参考线领域 store：页面编辑参考线（Guide）的增删改查。
 *
 * 参考线是编辑时的对齐辅助线，不参与打印输出，按页存放于页面的
 * `guides` 数组；坐标经四舍五入到毫米精度。拖拽等中间态传
 * `{ transient: true }`，完成后统一提交历史。
 *
 * 经 `store.guide.*` 命名空间访问：
 *
 * @example
 * ```ts
 * const editor = useEditorStore()
 * editor.guide.add(pageId, 'vertical', 100)
 * editor.guide.clear(pageId)
 * ```
 */
export function createGuideStore(deps: {
  history: Pick<ReturnType<typeof createHistoryStore>, 'commit'>
  scope: Pick<ReturnType<typeof createScopeStore>, 'get' | 'pages'>
}) {
  return defineStore('editor-guide', () => {
    const { pages } = toRefs(deps.scope)
    const pushHistory = deps.history.commit

    function getContainer(containerId: string): PageNode | undefined {
      return deps.scope.get(containerId)
    }

    const hasAny = computed(() =>
      pages.value.some((page) => page.guides.length > 0),
    )

    function getGuidesByPage(pageId: string): Guide[] {
      return getContainer(pageId)?.guides ?? []
    }

    function getGuide(pageId: string, guideId: string): Guide | undefined {
      return getGuidesByPage(pageId).find((guide) => guide.id === guideId)
    }

    function findGuide(id: string): null | { guide: Guide; page: PageNode } {
      for (const page of pages.value) {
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
      const targets =
        pageId === undefined ? pages.value : [getContainer(pageId)]
      for (const page of targets) {
        if (page) {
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
