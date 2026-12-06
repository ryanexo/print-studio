import { cloneDeep } from 'es-toolkit'

import type { PageTemplate } from '../../core/types'
import type { Designer } from '../../designer-types'
import type { EditorContext } from '../context/editor-context'
import type { EntityReference, FacadeAccess } from './entities'

import { createElementsFacade } from './elements'
import { createEntityCollection, entityId, requireResult } from './entities'

/** 组装页面模板和模板页句柄。 */
export function createTemplatesFacade(
  access: FacadeAccess,
  defaultElementType: string,
): Designer['template'] {
  const templates = createEntityCollection<
    PageTemplate,
    Parameters<ReturnType<EditorContext['store']>['template']['update']>[1]
  >(access, 'template', {
    list: () => access.store().template.list,
    remove: (id) => access.command('template.remove', id),
    update: (id, patch) => access.command('template.update', id, patch),
  })
  /** 取模板页句柄；`side` 指定主页或偶数页，模板缺失或未启用双面时返回 `undefined`。 */
  function templatePage(
    reference: EntityReference,
    side: 'even' | 'odd' = 'odd',
  ) {
    const template = access.store().template.get(entityId(reference))
    const container = side === 'even' ? template?.evenPage : template?.page
    if (!container) {
      return undefined
    }
    const id = container.id
    return {
      get data() {
        const current = access.store().template.getByPage(id)
        const currentPage =
          current?.page.id === id ? current.page : current?.evenPage
        return currentPage ? cloneDeep(currentPage) : undefined
      },
      elements: createElementsFacade(access, id, defaultElementType),
      id,
      update(
        patch: Parameters<
          ReturnType<EditorContext['store']>['template']['updatePage']
        >[1],
      ) {
        access.run('template.updatePage', () =>
          access.command('template.updatePage', id, cloneDeep(patch)),
        )
      },
    }
  }

  /** 取模板句柄：实体句柄附带主页（`page`）与偶数页（`evenPage`）访问。 */
  function getTemplate(reference: EntityReference) {
    const handle = templates.get(reference)
    if (!handle) {
      return undefined
    }
    return {
      get data() {
        return handle.data
      },
      get evenPage() {
        return templatePage(handle, 'even')
      },
      id: handle.id,
      get page() {
        return requireResult(templatePage(handle))
      },
      remove: handle.remove,
      update: handle.update,
    }
  }

  return {
    apply(reference: EntityReference, pages: EntityReference[]) {
      access.run('template.apply', () =>
        access.command(
          'template.apply',
          pages.map(entityId),
          entityId(reference),
        ),
      )
    },
    create(
      options?: Parameters<
        ReturnType<EditorContext['store']>['template']['create']
      >[0],
    ) {
      return access.run('template.create', () =>
        requireResult(
          getTemplate(access.command<PageTemplate>('template.create', options)),
        ),
      )
    },
    createFromPage(reference) {
      const template = access.command<null | PageTemplate>(
        'template.createFromPage',
        reference === undefined ? undefined : entityId(reference),
      )
      return template ? getTemplate(template) : undefined
    },
    detach(reference: EntityReference) {
      access.run('template.detach', () =>
        access.command('template.detach', entityId(reference)),
      )
    },
    get editing() {
      const id = access.store().template.editingId
      return id ? getTemplate(id) : undefined
    },
    get editingPage() {
      const { editingPage, editingTemplate } = access.store().template
      if (!editingPage || !editingTemplate) {
        return undefined
      }
      return templatePage(
        editingTemplate,
        editingPage.id === editingTemplate.page.id ? 'odd' : 'even',
      )
    },
    effectiveBackground(reference) {
      const store = access.store()
      const page = store.page.get(entityId(reference))
      return page ? store.template.effectiveBackground(page) : undefined
    },
    enterEdit(reference: EntityReference) {
      access.command('template.enterEdit', entityId(reference))
    },
    exitEdit() {
      if (access.store().template.editingId) {
        access.command('template.exitEdit')
      }
    },
    get: getTemplate,
    import(source: PageTemplate) {
      return access.run('template.import', () =>
        requireResult(
          getTemplate(access.command<PageTemplate>('template.import', source)),
        ),
      )
    },
    get list() {
      return access
        .store()
        .template.list.map((template) => requireResult(getTemplate(template)))
    },
    remove: templates.remove,
    resolveFor(reference: EntityReference, pageNumber?: number) {
      const page = access.store().page.get(entityId(reference))
      return page
        ? cloneDeep(access.store().template.resolveFor(page, pageNumber))
        : undefined
    },
    setEditingPage: (reference) =>
      access.command('template.activatePage', entityId(reference)),
    update: templates.update,
    usageCount: (reference) =>
      access.store().template.usageCount(entityId(reference)),
  }
}
