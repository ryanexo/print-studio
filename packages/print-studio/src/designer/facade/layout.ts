import { cloneDeep } from 'es-toolkit'

import type { ElementGroup, FollowBlock, RepeatGroup } from '../../core/types'
import type { Designer } from '../../designer-types'
import type { EntityReference, FacadeAccess } from './entities'

import { createEntityCollection, entityId, requireResult } from './entities'

/** 组装图层组操作。 */
export function createElementGroupsFacade(
  access: FacadeAccess,
): Designer['elementGroup'] {
  const elementGroups = createEntityCollection<ElementGroup, { name?: string }>(
    access,
    'elementGroup',
    {
      list: () => access.store().elementGroup.list,
      remove: (id) => access.command('elementGroup.remove', id),
      update: (id, patch) =>
        access.command('elementGroup.rename', id, patch.name ?? ''),
    },
  )

  return {
    create(elements, name) {
      const group = access.run('elementGroup.create', () =>
        access.command<ElementGroup | null>(
          'elementGroup.create',
          elements?.map(entityId),
          name,
        ),
      )
      return group ? elementGroups.get(group) : undefined
    },
    get: elementGroups.get,
    getByPage(page: EntityReference) {
      return access
        .store()
        .elementGroup.getByPage(entityId(page))
        .map((item) => requireResult(elementGroups.get(item)))
    },
    getMembers(reference: EntityReference) {
      return cloneDeep(
        access.store().elementGroup.getMembers(entityId(reference)),
      )
    },
    get list() {
      return elementGroups.list
    },
    remove: ((reference: EntityReference, deleteElements = false) =>
      access.command(
        'elementGroup.remove',
        entityId(reference),
        deleteElements,
      )) as never,
    rename(reference: EntityReference, name: string) {
      access.command('elementGroup.rename', entityId(reference), name)
    },
    selectMembers(reference: EntityReference) {
      access.command('elementGroup.selectMembers', entityId(reference))
    },
    toggleCollapsed: (reference) =>
      access.command('elementGroup.toggleCollapsed', entityId(reference)),
    toggleFlag(reference: EntityReference, flag: 'locked' | 'visible') {
      access.command('elementGroup.toggleFlag', entityId(reference), flag)
    },
    ungroup(reference: EntityReference) {
      access.command('elementGroup.ungroup', entityId(reference))
    },
    update: elementGroups.update,
  }
}

/** 组装跟随块操作。 */
export function createFollowBlocksFacade(
  access: FacadeAccess,
): Designer['followBlock'] {
  const followBlocks = createEntityCollection<
    FollowBlock,
    Partial<Pick<FollowBlock, 'gap' | 'name' | 'target'>>
  >(access, 'followBlock', {
    list: () => access.store().followBlock.list,
    remove: (id) => access.command('followBlock.remove', id),
    update: (id, patch) => {
      const block = requireResult(access.store().followBlock.find(id))
      access.command('followBlock.update', id, { ...block, ...patch })
    },
  })

  return {
    addMembers(reference: EntityReference, elementIds: EntityReference[]) {
      return access.run('followBlock.addMembers', () =>
        access.command<boolean>(
          'followBlock.addMembers',
          entityId(reference),
          elementIds.map(entityId),
        ),
      )
    },
    create(
      options: Partial<Pick<FollowBlock, 'gap' | 'id' | 'name'>> &
        Pick<FollowBlock, 'elementIds' | 'pageId' | 'target'>,
    ) {
      return access.run('followBlock.create', () => {
        const block = access.command<FollowBlock | undefined>(
          'followBlock.create',
          options.pageId,
          [...options.elementIds],
          cloneDeep(options.target),
          options.gap,
          options.name,
          options.id,
        )
        return block ? followBlocks.get(block) : undefined
      })
    },
    get: followBlocks.get,
    getByElements(elements: EntityReference[]) {
      return access
        .store()
        .followBlock.getByElements(elements.map(entityId))
        .map((item) => requireResult(followBlocks.get(item)))
    },
    getByPage(page: EntityReference) {
      return access
        .store()
        .followBlock.getByPage(entityId(page))
        .map((item) => requireResult(followBlocks.get(item)))
    },
    get list() {
      return followBlocks.list
    },
    remove: followBlocks.remove,
    removeMembers(elementIds: EntityReference[]) {
      access.run('followBlock.removeMembers', () =>
        access.command('followBlock.removeMembers', elementIds.map(entityId)),
      )
    },
    update: followBlocks.update,
  }
}

/** 组装循环区块操作。 */
export function createRepeatGroupsFacade(
  access: FacadeAccess,
): Designer['repeatGroup'] {
  const repeatGroups = createEntityCollection<
    RepeatGroup,
    Partial<Omit<RepeatGroup, 'id' | 'pageId'>>
  >(access, 'repeatGroup', {
    list: () => access.store().repeatGroup.list,
    remove: (id) => access.command('repeatGroup.remove', id),
    update: (id, patch) => {
      if (patch.elementIds) {
        const group = requireResult(access.store().repeatGroup.find(id))
        validateRepeatMembers(group.pageId, patch.elementIds, id)
      }
      access.command('repeatGroup.update', id, patch)
    },
  })

  /** 校验循环区块成员：元素须位于同一文档页面、互不重复且未被其他循环区块占用。 */
  function validateRepeatMembers(
    pageId: string,
    elementIds: string[],
    groupId?: string,
  ) {
    const store = access.store()
    const page = store.page.get(pageId)
    if (
      !page ||
      elementIds.length === 0 ||
      new Set(elementIds).size !== elementIds.length
    ) {
      throw new Error(
        'Repeat group requires distinct elements on a document page',
      )
    }
    for (const id of elementIds) {
      if (!page.elements.some((node) => node.id === id)) {
        throw new Error(`Element not found on page ${pageId}: ${id}`)
      }
      const existing = store.repeatGroup.findByElement(id)
      if (existing && existing.id !== groupId) {
        throw new Error(`Element already belongs to repeat group: ${id}`)
      }
    }
  }
  return {
    applyToSelection(
      options: Partial<Omit<RepeatGroup, 'elementIds' | 'pageId'>> &
        Pick<RepeatGroup, 'elementIds' | 'pageId'>,
    ) {
      return access.run('repeatGroup.applyToSelection', () => {
        const { elementIds, pageId, ...patch } = options
        const group = access.command<null | RepeatGroup>(
          'repeatGroup.applyToSelection',
          pageId,
          [...elementIds],
          cloneDeep(patch),
        )
        return group ? repeatGroups.get(group) : undefined
      })
    },
    create(
      options: Partial<Omit<RepeatGroup, 'elementIds' | 'pageId'>> &
        Pick<RepeatGroup, 'elementIds' | 'pageId'>,
    ) {
      return access.run('repeatGroup.create', () => {
        const { elementIds, pageId, ...patch } = options
        validateRepeatMembers(pageId, elementIds)
        const group = access.command<null | RepeatGroup>(
          'repeatGroup.create',
          pageId,
          [...elementIds],
          cloneDeep(patch),
        )
        return group ? repeatGroups.get(group) : undefined
      })
    },
    get: repeatGroups.get,
    getByPage(page: EntityReference) {
      return access
        .store()
        .repeatGroup.getByPage(entityId(page))
        .map((item) => requireResult(repeatGroups.get(item)))
    },
    getMembers(reference: EntityReference) {
      return cloneDeep(
        access.store().repeatGroup.getMembers(entityId(reference)),
      )
    },
    get list() {
      return repeatGroups.list
    },
    remove(reference: EntityReference, deleteElements = false) {
      access.run('repeatGroup.remove', () =>
        access.command(
          'repeatGroup.remove',
          entityId(reference),
          deleteElements,
        ),
      )
    },
    update: repeatGroups.update,
  }
}
