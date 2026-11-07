import { cloneDeep } from 'es-toolkit'
import {
  getCurrentScope,
  hasInjectionContext,
  inject,
  onScopeDispose,
} from 'vue'

import type { FollowBlock, PageTemplate, RepeatGroup } from '@/core/types'

import {
  createBlankTemplate,
  createPage,
  DOCUMENT_VERSION,
} from '@/core/document-model'
import { trans } from '@/locales/runtime'

import type { EditorContext } from '../context/editor-context'
import type { DesignerPlugin } from '../plugins/types'
import type { EntityReference } from './entities'

import {
  createEditorContext,
  EditorContextKey,
} from '../context/editor-context'
import { createEditingFacade } from './editing'
import { createElementsFacade } from './elements'
import {
  createEntityCollection,
  createFacadeAccess,
  entityId,
  requireResult,
} from './entities'
import { createOutputFacade } from './output'
import { createPagesFacade } from './pages'

export type UsePrintStudioOptions = NonNullable<
  Parameters<typeof createEditorContext>[0]
> & {
  context?: EditorContext
  defaultElementType?: string
  plugins?: DesignerPlugin[]
}

export function usePrintStudio(options: UsePrintStudioOptions = {}) {
  const inherited = hasInjectionContext()
    ? inject(EditorContextKey, null)
    : null
  const ownsContext = !options.context && !inherited
  const ctx =
    options.context ??
    inherited ??
    createEditorContext({
      createDocument: () => {
        return {
          name: trans('core.documentModel.defaultDocumentName'),
          pages: [createPage()],
          templates: [createBlankTemplate()],
          version: DOCUMENT_VERSION,
        }
      },
      ...options,
    })
  const access = createFacadeAccess(ctx)
  const defaultElementType = options.defaultElementType ?? 'text'
  const page = createPagesFacade(access, defaultElementType)
  const templates = createEntityCollection<
    PageTemplate,
    Parameters<ReturnType<EditorContext['store']>['template']['update']>[1]
  >(access, 'template', {
    list: () => access.store().template.list,
    remove: (id) => access.store().template.remove(id),
    update: (id, patch) => access.store().template.update(id, patch),
  })
  const repeatGroups = createEntityCollection<
    RepeatGroup,
    Partial<Omit<RepeatGroup, 'id' | 'pageId'>>
  >(access, 'repeatGroup', {
    list: () => access.store().repeatGroup.list,
    remove: (id) => access.store().repeatGroup.remove(id),
    update: (id, patch) => {
      if (patch.elementIds) {
        const group = requireResult(access.store().repeatGroup.find(id))
        validateRepeatMembers(group.pageId, patch.elementIds, id)
      }
      access.store().repeatGroup.update(id, patch)
    },
  })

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
  const followBlocks = createEntityCollection<
    FollowBlock,
    Partial<Pick<FollowBlock, 'gap' | 'name' | 'target'>>
  >(access, 'followBlock', {
    list: () => access.store().followBlock.list,
    remove: (id) => access.store().followBlock.remove(id),
    update: (id, patch) => {
      const block = requireResult(access.store().followBlock.find(id))
      access.store().followBlock.update(id, { ...block, ...patch })
    },
  })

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
          access.store().template.updatePage(id, cloneDeep(patch)),
        )
      },
    }
  }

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

  function dispose() {
    access.dispose()
    if (ownsContext) {
      ctx.dispose?.()
    }
  }

  try {
    for (const plugin of options.plugins ?? []) {
      ctx.plugins.use(plugin)
    }
  } catch (error) {
    dispose()
    throw error
  }
  if (getCurrentScope()) {
    onScopeDispose(dispose)
  }

  return {
    context: ctx,
    dataSource: {
      get: (reference: string | { key: string }) =>
        cloneDeep(
          access
            .store()
            .dataSource.get(
              typeof reference === 'string' ? reference : reference.key,
            ),
        ),
      get list() {
        return cloneDeep(access.store().dataSource.list)
      },
      remove: (reference: string | { key: string }) =>
        access.run('dataSource.remove', () =>
          access
            .store()
            .dataSource.remove(
              typeof reference === 'string' ? reference : reference.key,
            ),
        ),
      upsert: (
        ...args: Parameters<
          ReturnType<EditorContext['store']>['dataSource']['upsert']
        >
      ) =>
        access.run('dataSource.upsert', () =>
          access.store().dataSource.upsert(...cloneDeep(args)),
        ),
    },
    dispose,
    document: {
      create: () =>
        access.run('document.create', () => access.store().document.create()),
      get data() {
        return access.store().document.getDocument()
      },
      get dirty() {
        return access.store().document.dirty
      },
      load: (
        ...args: Parameters<
          ReturnType<EditorContext['store']>['document']['load']
        >
      ) =>
        access.run('document.load', () =>
          access.store().document.load(...args),
        ),
      loadJson: (json: string) =>
        access.run('document.loadJson', () =>
          access.store().document.loadJson(json),
        ),
      rename: (name: string) =>
        access.run('document.rename', () =>
          access.store().document.rename(name),
        ),
      save: () =>
        access.run('document.save', () => access.store().document.save()),
    },
    errors: ctx.errors,
    events: ctx.events,
    execute: (id: string, ...args: unknown[]) =>
      access.run('command', () => ctx.commands.execute(id, ...args)),
    followBlock: {
      create(
        options: Partial<Pick<FollowBlock, 'gap' | 'id' | 'name'>> &
          Pick<FollowBlock, 'elementIds' | 'pageId' | 'target'>,
      ) {
        return access.run('followBlock.create', () => {
          const block = access
            .store()
            .followBlock.create(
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
      get list() {
        return followBlocks.list
      },
      remove: followBlocks.remove,
      update: followBlocks.update,
    },
    history: {
      get canRedo() {
        return access.store().history.canRedo
      },
      get canUndo() {
        return access.store().history.canUndo
      },
      commit: () =>
        access.run('history.commit', () => access.store().history.commit()),
      redo: () =>
        access.run('history.redo', () => access.store().history.redo()),
      undo: () =>
        access.run('history.undo', () => access.store().history.undo()),
    },
    page,
    repeatGroup: {
      create(
        options: Partial<Omit<RepeatGroup, 'elementIds' | 'pageId'>> &
          Pick<RepeatGroup, 'elementIds' | 'pageId'>,
      ) {
        return access.run('repeatGroup.create', () => {
          const { elementIds, pageId, ...patch } = options
          validateRepeatMembers(pageId, elementIds)
          const group = access
            .store()
            .repeatGroup.create(pageId, [...elementIds], cloneDeep(patch))
          return group ? repeatGroups.get(group) : undefined
        })
      },
      get: repeatGroups.get,
      get list() {
        return repeatGroups.list
      },
      remove(reference: EntityReference, deleteElements = false) {
        access.run('repeatGroup.remove', () =>
          access
            .store()
            .repeatGroup.remove(entityId(reference), deleteElements),
        )
      },
      update: repeatGroups.update,
    },
    template: {
      apply(reference: EntityReference, pages: EntityReference[]) {
        access.run('template.apply', () =>
          access
            .store()
            .template.applyToPages(pages.map(entityId), entityId(reference)),
        )
      },
      create(
        options?: Parameters<
          ReturnType<EditorContext['store']>['template']['create']
        >[0],
      ) {
        return access.run('template.create', () =>
          requireResult(getTemplate(access.store().template.create(options))),
        )
      },
      detach(reference: EntityReference) {
        access.run('template.detach', () =>
          access.store().template.detach(entityId(reference)),
        )
      },
      get: getTemplate,
      import(source: PageTemplate) {
        return access.run('template.import', () =>
          requireResult(getTemplate(access.store().template.import(source))),
        )
      },
      get list() {
        return access
          .store()
          .template.list.map((template) => requireResult(getTemplate(template)))
      },
      remove: templates.remove,
      update: templates.update,
    },
    ...createOutputFacade(access, ctx),
    ...createEditingFacade(access),
  }
}

export type DesignStudio = ReturnType<typeof usePrintStudio>
