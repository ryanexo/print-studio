import { cloneDeep } from 'es-toolkit'

import type { PageNode } from '@/core/types'
import type { PageOptions, PagePatch } from '@/designer-types'

import type { EntityReference, FacadeAccess } from './entities'

import { createElementsFacade } from './elements'
import { createEntityCollection, entityId, requireResult } from './entities'

export type { PageOptions, PagePatch } from '@/designer-types'

export function createPagesFacade(
  access: FacadeAccess,
  defaultElementType: string,
) {
  const collection = createEntityCollection<PageNode, PagePatch>(
    access,
    'page',
    {
      list: () => access.store().page.list,
      remove: (id) => access.command('page.remove', id),
      update: (id, patch) => access.command('page.update', id, patch),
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

  function create(options: PageOptions = {}) {
    return access.run('page.create', () => {
      const page = access.command<PageNode>(
        'page.create',
        options.width ?? 210,
        options.height ?? 297,
        options.name,
        cloneDeep(options),
      )
      return requireResult(get(page))
    })
  }

  return {
    get active() {
      return requireResult(get(access.store().page.active))
    },
    create,
    duplicate(reference: EntityReference) {
      return access.run('page.duplicate', () => {
        if (!get(reference)) {
          return undefined
        }
        access.command('page.copy', entityId(reference))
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
          access.command('page.activate', entityId(reference))
        }
      })
    },
    update: collection.update,
  }
}
