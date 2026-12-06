import { cloneDeep } from 'es-toolkit'

import type { PageNode } from '../../core/types'
import type { PageOptions, PagePatch } from '../../designer-types'
import type { EntityReference, FacadeAccess } from './entities'

import { PAGE_PRESETS } from '../../core/types'
import { createElementsFacade } from './elements'
import { createEntityCollection, entityId, requireResult } from './entities'

export type { PageOptions, PagePatch } from '../../designer-types'

/**
 * 创建页面集合门面：对应 `Designer` 的 `page` 域，句柄附带页面内的
 * `elements` 元素集合门面；`active` 指向当前活动页面。
 *
 * @param access - 门面访问层。
 * @param defaultElementType - 页面元素门面创建元素时的缺省元素类型。
 */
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
    move(reference: EntityReference, position: null | PageNode['position']) {
      access.command('page.move', entityId(reference), position)
    },
    get presets() {
      access.store()
      return PAGE_PRESETS.map((preset) => {
        return {
          height: preset.height,
          label: preset.label,
          width: preset.width,
        }
      })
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
