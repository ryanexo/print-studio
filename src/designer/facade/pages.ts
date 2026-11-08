import { cloneDeep } from 'es-toolkit'

import type { PageNode } from '@/core/types'

import type { EntityReference, FacadeAccess } from './entities'

import { createElementsFacade } from './elements'
import { createEntityCollection, entityId, requireResult } from './entities'

export type PagePatch = Partial<
  Pick<
    PageNode,
    'background' | 'height' | 'margins' | 'name' | 'templateId' | 'width'
  >
>
export type PageOptions = PagePatch & { id?: string }

export function createPagesFacade(
  access: FacadeAccess,
  defaultElementType: string,
) {
  const collection = createEntityCollection<PageNode, PagePatch>(
    access,
    'page',
    {
      list: () => access.store().page.list,
      remove: (id) => access.store().page.remove(id),
      update: (id, patch) => access.store().page.update(id, patch),
    },
  )

  function get(reference: EntityReference) {
    const handle = collection.get(reference)
    if (!handle) {
      return undefined
    }
    return {
      get data() {
        return handle.data
      },
      elements: createElementsFacade(access, handle.id, defaultElementType),
      id: handle.id,
      remove: handle.remove,
      update: handle.update,
    }
  }

  return {
    get active() {
      return get(access.store().page.activeId)
    },
    create(options: PageOptions = {}) {
      return access.run('page.create', () => {
        const page = access
          .store()
          .page.add(
            options.width ?? 210,
            options.height ?? 297,
            options.name,
            cloneDeep(options),
          )
        return requireResult(get(page))
      })
    },
    duplicate(reference: EntityReference) {
      return access.run('page.duplicate', () => {
        if (!get(reference)) {
          return undefined
        }
        access.store().page.copy(entityId(reference))
        return get(access.store().page.activeId)
      })
    },
    get,
    get list() {
      return access.store().page.list.map((page) => requireResult(get(page)))
    },
    remove: collection.remove,
    setActive(reference: EntityReference) {
      access.run('page.setActive', () => {
        if (get(reference)) {
          access.store().template.exitEdit()
          access.store().page.setActive(entityId(reference))
        }
      })
    },
    update: collection.update,
  }
}
