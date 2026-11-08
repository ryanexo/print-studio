import { defineStore } from 'pinia'
import { computed, toRefs } from 'vue'

import type { ElementNode, RepeatGroup } from '@/core/types'

import { createId } from '@/core/document-model'
import { pruneFollowBlocks } from '@/core/follow-block'
import { trans } from '@/locales/runtime'

import type { createDocumentStore } from './document-store'
import type { createElementStore } from './element-store'
import type { createHistoryStore } from './history-store'
import type { createPageStore } from './page-store'
import type { createSelectionStore } from './selection-store'
import type { createUiStore } from './ui-store'

export function createRepeatGroupStore(deps: {
  document: Pick<ReturnType<typeof createDocumentStore>, 'data'>
  element: Pick<
    ReturnType<typeof createElementStore>,
    'getByPage' | 'removeIds'
  >
  history: Pick<ReturnType<typeof createHistoryStore>, 'commit'>
  page: Pick<ReturnType<typeof createPageStore>, 'activeId' | 'get'>
  selection: Pick<ReturnType<typeof createSelectionStore>, 'ids' | 'set'>
  ui: Pick<ReturnType<typeof createUiStore>, 'toast'>
}) {
  return defineStore('editor-repeatGroup', ({ action }) => {
    const { data: document } = toRefs(deps.document)
    const { ids: selectionIds } = toRefs(deps.selection)
    const { activeId: activePageId } = toRefs(deps.page)
    const toast = deps.ui.toast
    const pushHistory = deps.history.commit
    const removeIds = deps.element.removeIds

    const list = computed(() => document.value.repeatGroups ?? [])
    const groupByElementId = computed(() => {
      const groups = new Map<string, RepeatGroup>()
      for (const group of list.value) {
        for (const id of group.elementIds) {
          if (!groups.has(id)) {
            groups.set(id, group)
          }
        }
      }
      return groups
    })

    function getGroupById(id: string): RepeatGroup | undefined {
      return list.value.find((group) => group.id === id)
    }

    function findGroupByElementId(elementId: string): RepeatGroup | undefined {
      return groupByElementId.value.get(elementId)
    }

    function getByPage(pageId: string): RepeatGroup[] {
      return list.value.filter((group) => group.pageId === pageId)
    }

    function getByElements(elementIds: string[]): RepeatGroup[] {
      const groups = new Set<RepeatGroup>()
      for (const id of elementIds) {
        const group = findGroupByElementId(id)
        if (group) {
          groups.add(group)
        }
      }
      return [...groups]
    }

    function getMembers(id: string): ElementNode[] {
      const group = getGroupById(id)
      if (!group) {
        return []
      }
      const ids = new Set(group.elementIds)
      return deps.element
        .getByPage(group.pageId)
        .filter((node) => ids.has(node.id))
    }

    const selectionGroup = computed<null | RepeatGroup>(() => {
      if (selectionIds.value.length === 0) {
        return null
      }
      const groups = list.value
      return (
        groups.find(
          (group) =>
            group.elementIds.length === selectionIds.value.length &&
            group.elementIds.every((id) => selectionIds.value.includes(id)),
        ) ?? null
      )
    })

    const activePageGroups = computed<RepeatGroup[]>(() => {
      return getByPage(activePageId.value)
    })

    const createRepeatGroup = action(
      (
        pageId: string,
        elementIds: string[],
        options: Partial<Omit<RepeatGroup, 'elementIds' | 'pageId'>> = {},
      ): null | RepeatGroup => {
        if (options.id && getGroupById(options.id)) {
          throw new Error(`Repeat group already exists: ${options.id}`)
        }
        const page = deps.page.get(pageId)
        if (!page || elementIds.length === 0) {
          return null
        }
        if (
          document.value.followBlocks?.some((block) =>
            block.elementIds.some((id) => elementIds.includes(id)),
          )
        ) {
          toast(trans('core.followBlock.memberConflict'))
          return null
        }
        if (!document.value.repeatGroups) {
          document.value.repeatGroups = []
        }
        const existing = getByElements(elementIds)
        if (existing.length > 0) {
          toast(
            trans('designer.repeatGroupStore.membersAlreadyGroupedMessage', {
              groupNames: [...new Set(existing.map((item) => item.name))].join(
                '、',
              ),
            }),
          )
          return null
        }
        const group: RepeatGroup = {
          collection: '',
          columns: 2,
          direction: 'vertical',
          elementIds: [...elementIds],
          gapX: 2,
          gapY: 2,
          id: createId('group'),
          name: trans('designer.repeatGroupStore.numberedGroupName', {
            groupNumber: document.value.repeatGroups.length + 1,
          }),
          pageId,
          ...options,
        }
        document.value.repeatGroups.push(group)
        pruneFollowBlocks(document.value)
        deps.selection.set(elementIds)
        pushHistory()
        return group
      },
      'create',
    )

    const updateRepeatGroup = action(
      (
        id: string,
        patch: Partial<Omit<RepeatGroup, 'id' | 'pageId'>>,
      ): void => {
        const group = getGroupById(id)
        if (!group) {
          return
        }
        if (
          patch.elementIds?.some((id) =>
            document.value.followBlocks?.some((block) =>
              block.elementIds.includes(id),
            ),
          )
        ) {
          toast(trans('core.followBlock.memberConflict'))
          return
        }
        Object.assign(group, patch)
        pruneFollowBlocks(document.value)
        pushHistory()
      },
      'update',
    )

    const removeRepeatGroup = action(
      (id: string, deleteElements = false): void => {
        const group = getGroupById(id)
        if (!group) {
          return
        }
        document.value.repeatGroups = (
          document.value.repeatGroups ?? []
        ).filter((item) => item.id !== id)
        pruneFollowBlocks(document.value)
        if (deleteElements) {
          removeIds(group.elementIds)
          return
        }
        pushHistory()
      },
      'remove',
    )
    return {
      activePageGroups,
      create: createRepeatGroup,
      find: computed(() => getGroupById),
      findByElement: computed(() => findGroupByElementId),
      getByElements: computed(() => getByElements),
      getByPage: computed(() => getByPage),
      getMembers: computed(() => getMembers),
      list,
      remove: removeRepeatGroup,
      selected: selectionGroup,
      update: updateRepeatGroup,
    }
  })()
}
