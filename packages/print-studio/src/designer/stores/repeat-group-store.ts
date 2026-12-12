import { defineStore } from 'pinia'
import { computed, toRefs } from 'vue'

import type { ElementNode, RepeatGroup } from '../../core/types'
import type { createDocumentStore } from './document-store'
import type { createElementStore } from './element-store'
import type { createHistoryStore } from './history-store'
import type { createPageStore } from './page-store'
import type { createSelectionStore } from './selection-store'
import type { createUiStore } from './ui-store'

import { createId } from '../../core/document-model'
import { pruneFollowBlocks } from '../../core/follow-block'
import {
  hasPartialElementGroupOverlap,
  hasSameGroupMembers,
  layerGroupKey,
} from '../../core/layer-groups'
import { trans } from '../../locales/runtime'

/**
 * 循环区块（RepeatGroup）领域 store：同一页面上一组元素绑定数组后重复排布。
 *
 * 职责与语义：
 * - 创建（`create`）：成员与同页已有组成员重叠时会提示并拒绝，传入
 *   `applyToSelection` 则合并重叠组后应用；成员与跟随块互斥；
 * - 更新（`update`）与删除（`remove`，传 `deleteElements: true` 时连同
 *   成员元素一起删除）；
 * - 查询：`find` 按 id、`findByElement` 返回包含该元素的区块、
 *   `getByPage` / `getByElements` / `getApplyTarget` 返回集合，
 *   `selected` 返回与当前选区完全一致的区块，`activePageGroups` 为活动页区块；
 * - 查询单项缺失返回 `undefined`，集合缺失返回空数组。
 *
 * 经 `store.repeatGroup.*` 命名空间访问：
 *
 * @example
 * ```ts
 * const editor = useEditorStore()
 * const group = editor.repeatGroup.create(pageId, elementIds, {
 *   collection: 'items',
 *   direction: 'vertical',
 * })
 * editor.repeatGroup.update(group.id, { gapY: 4 })
 * ```
 */
export function createRepeatGroupStore(deps: {
  document: Pick<ReturnType<typeof createDocumentStore>, 'data'>
  element: Pick<
    ReturnType<typeof createElementStore>,
    'getByPage' | 'removeIds'
  >
  history: Pick<ReturnType<typeof createHistoryStore>, 'commit'>
  page: Pick<ReturnType<typeof createPageStore>, 'activeId' | 'get'>
  selection: Pick<ReturnType<typeof createSelectionStore>, 'ids' | 'setTargets'>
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

    function getApplyTarget(pageId: string, elementIds: string[]) {
      const pageIds = new Set(
        deps.element.getByPage(pageId).map((node) => node.id),
      )
      const targetIds = new Set(elementIds.filter((id) => pageIds.has(id)))
      const groups = getByElements([...targetIds]).filter(
        (group) => group.pageId === pageId,
      )
      for (const group of groups) {
        for (const id of group.elementIds) {
          if (pageIds.has(id)) {
            targetIds.add(id)
          }
        }
      }
      return { elementIds: [...targetIds], groups }
    }

    function saveNewGroup(
      pageId: string,
      elementIds: string[],
      options: Partial<Omit<RepeatGroup, 'elementIds' | 'pageId'>>,
      replaceExisting: boolean,
    ): null | RepeatGroup {
      if (options.id && getGroupById(options.id)) {
        throw new Error('Repeat group already exists: ' + options.id)
      }
      if (!deps.page.get(pageId) || elementIds.length === 0) {
        return null
      }
      const target = getApplyTarget(pageId, elementIds)
      if (elementIds.some((id) => !target.elementIds.includes(id))) {
        return null
      }
      const existing = target.groups
      if (!replaceExisting && existing.length > 0) {
        toast(
          trans('designer.repeatGroupStore.membersAlreadyGroupedMessage', {
            groupNames: [...new Set(existing.map((item) => item.name))].join(
              '、',
            ),
          }),
        )
        return null
      }
      const targetIds = replaceExisting
        ? target.elementIds
        : [...new Set(elementIds)]
      if (
        document.value.followBlocks?.some((block) =>
          block.elementIds.some((id) => targetIds.includes(id)),
        )
      ) {
        toast(trans('core.followBlock.memberConflict'))
        return null
      }
      if (hasPartialElementGroupOverlap(document.value, pageId, targetIds)) {
        toast(trans('core.elementGroup.partialOverlap'))
        return null
      }
      const group: RepeatGroup = {
        collection: '',
        columns: 2,
        direction: 'vertical',
        gapX: 2,
        gapY: 2,
        id: createId('group'),
        name: trans('designer.repeatGroupStore.numberedGroupName', {
          groupNumber: list.value.length + 1,
        }),
        ...options,
        elementIds: targetIds,
        pageId,
      }
      document.value.repeatGroups = list.value.filter(
        (item) => !existing.includes(item),
      )
      document.value.repeatGroups.push(group)
      pruneFollowBlocks(document.value)
      deps.selection.setTargets([layerGroupKey('repeatGroup', group.id)])
      pushHistory()
      return group
    }

    const createRepeatGroup = action(
      (
        pageId: string,
        elementIds: string[],
        options: Partial<Omit<RepeatGroup, 'elementIds' | 'pageId'>> = {},
      ): null | RepeatGroup => {
        return saveNewGroup(pageId, elementIds, options, false)
      },
      'create',
    )

    const applyToSelection = action(
      (
        pageId: string,
        elementIds: string[],
        options: Partial<Omit<RepeatGroup, 'elementIds' | 'pageId'>> = {},
      ): null | RepeatGroup => {
        return saveNewGroup(pageId, elementIds, options, true)
      },
      'applyToSelection',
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
        if (
          patch.elementIds &&
          !hasSameGroupMembers(group.elementIds, patch.elementIds) &&
          hasPartialElementGroupOverlap(
            document.value,
            group.pageId,
            patch.elementIds,
          )
        ) {
          toast(trans('core.elementGroup.partialOverlap'))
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
      applyToSelection,
      create: createRepeatGroup,
      find: computed(() => getGroupById),
      findByElement: computed(() => findGroupByElementId),
      getApplyTarget: computed(() => getApplyTarget),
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
