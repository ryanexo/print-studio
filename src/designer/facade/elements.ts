import { cloneDeep } from 'es-toolkit'

import type { ElementNode } from '@/core/types'

import type { MutationOptions } from '../stores/types'
import type { EntityReference, FacadeAccess } from './entities'

import { createEntityCollection, entityId, requireResult } from './entities'

export type ElementOptions = Partial<ElementNode>
export type ElementPatch = Partial<Omit<ElementNode, 'id' | 'type'>>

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
      remove: (id) => access.store().element.removeIds([id]),
      update: (id, patch) => access.store().element.update(id, patch),
    },
  )

  function add(options: ElementOptions = {}) {
    return access.run('element.add', () => {
      const store = access.store()
      if (options.id && store.element.get(options.id)) {
        throw new Error(`Element already exists: ${options.id}`)
      }
      const node = store.element.add(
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
        store.element.removeIds(
          store.element.getByPage(pageId).map((node) => node.id),
        )
      })
    },
    duplicate(reference: EntityReference) {
      return access.run('element.duplicate', () => {
        const store = access.store()
        store.element.duplicate([requireMember(reference)])
        return store.selection.ids.map((id) => collection.get(id))
      })
    },
    get: collection.get,
    get list() {
      return collection.list
    },
    move(reference: EntityReference, displayIndex: number) {
      access.run('element.move', () => {
        access
          .store()
          .element.moveByDisplayIndex(
            pageId,
            requireMember(reference),
            displayIndex,
          )
      })
    },
    remove: collection.remove,
    rename(reference: EntityReference, name: string) {
      access.run('element.rename', () => {
        access.store().element.rename(requireMember(reference), name)
      })
    },
    toggleFlag(reference: EntityReference, flag: 'locked' | 'visible') {
      access.run('element.toggleFlag', () => {
        access.store().element.toggleFlag(requireMember(reference), flag)
      })
    },
    update(
      reference: EntityReference,
      patch: ElementPatch,
      options?: MutationOptions,
    ) {
      access.run('element.update', () => {
        access
          .store()
          .element.update(requireMember(reference), cloneDeep(patch), options)
      })
    },
    updateProps(
      reference: EntityReference,
      patch: Record<string, unknown>,
      options?: MutationOptions,
    ) {
      access.run('element.updateProps', () => {
        access
          .store()
          .element.updateProps(
            requireMember(reference),
            cloneDeep(patch),
            options,
          )
      })
    },
  }
}
