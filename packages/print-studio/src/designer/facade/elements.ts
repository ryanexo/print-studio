import { cloneDeep } from 'es-toolkit'

import type { ElementNode } from '../../core/types'
import type {
  ElementOptions,
  ElementPatch,
  MutationOptions,
} from '../../designer-types'
import type { EntityReference, FacadeAccess } from './entities'

import { createEntityCollection, entityId, requireResult } from './entities'

export type { ElementOptions, ElementPatch } from '../../designer-types'

/**
 * 创建指定页面的元素集合门面：在页面范围内创建、查询与编辑元素，
 * 对应 `Designer` 中页面句柄的 `elements` 域。
 *
 * @param access - 门面访问层。
 * @param pageId - 元素所属页面 ID。
 * @param defaultElementType - `add()` 省略 `type` 时使用的缺省元素类型。
 */
export function createElementsFacade(
  access: FacadeAccess,
  pageId: string,
  defaultElementType: string,
) {
  function requireMember(reference: EntityReference): string {
    const id = entityId(reference)
    if (
      !access
        .store()
        .element.getByPage(pageId)
        .some((node) => node.id === id)
    ) {
      throw new Error(`Element not found on page ${pageId}: ${id}`)
    }
    return id
  }

  const collection = createEntityCollection<ElementNode, ElementPatch>(
    access,
    'element',
    {
      list: () => access.store().element.getByPage(pageId),
      remove: (id) => access.command('element.removeIds', [id]),
      update: (id, patch) => access.command('element.update', id, patch),
    },
  )

  function add(options: ElementOptions = {}) {
    return access.run('element.add', () => {
      const store = access.store()
      if (options.id && store.element.get(options.id)) {
        throw new Error(`Element already exists: ${options.id}`)
      }
      const node = access.command<ElementNode | null>(
        'element.add',
        options.type ?? defaultElementType,
        cloneDeep(options),
        pageId,
      )
      if (!node) {
        throw new Error(`Page not found: ${pageId}`)
      }
      return requireResult(collection.get(node))
    })
  }

  return {
    add,
    clear() {
      access.run('element.clear', () => {
        const store = access.store()
        access.command(
          'element.removeIds',
          store.element.getByPage(pageId).map((node) => node.id),
        )
      })
    },
    duplicate(reference: EntityReference) {
      return access.run('element.duplicate', () => {
        const store = access.store()
        access.command('element.duplicate', [requireMember(reference)])
        return store.selection.ids.map((id) => collection.get(id))
      })
    },
    get: collection.get,
    get list() {
      return collection.list
    },
    move(reference: EntityReference, displayIndex: number) {
      access.run('element.move', () => {
        access.command(
          'element.moveByDisplayIndex',
          pageId,
          requireMember(reference),
          displayIndex,
        )
      })
    },
    remove: collection.remove,
    rename(reference: EntityReference, name: string) {
      access.run('element.rename', () => {
        access.command('element.setName', requireMember(reference), name)
      })
    },
    toggleFlag(reference: EntityReference, flag: 'locked' | 'visible') {
      access.run('element.toggleFlag', () => {
        access.command(
          flag === 'locked' ? 'element.toggleLock' : 'element.toggleVisibility',
          requireMember(reference),
        )
      })
    },
    update(
      reference: EntityReference,
      patch: ElementPatch,
      options?: MutationOptions,
    ) {
      access.run('element.update', () => {
        access.command(
          'element.update',
          requireMember(reference),
          cloneDeep(patch),
          options,
        )
      })
    },
    updateProps(
      reference: EntityReference,
      patch: Record<string, unknown>,
      options?: MutationOptions,
    ) {
      access.run('element.updateProps', () => {
        access.command(
          'element.updateProps',
          requireMember(reference),
          cloneDeep(patch),
          options,
        )
      })
    },
  }
}
