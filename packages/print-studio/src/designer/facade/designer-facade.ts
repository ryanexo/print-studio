import { cloneDeep } from 'es-toolkit'
import { markRaw } from 'vue'

import type { FollowBlock, PageTemplate, RepeatGroup } from '@/core/types'
import type { Designer, DesignerOptions } from '@/designer-types'

import { trans } from '@/locales/runtime'

import type { EditorContext } from '../context/editor-context'
import type { DesignerMountOptions, MountedDesigner } from '../types'
import type { EntityReference } from './entities'

import {
  bindDesignerContext,
  getDesignerContext,
  unbindDesignerContext,
} from './bindings'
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
import { createStateFacade } from './state'

export function createDesignerFacade(
  ctx: EditorContext,
  options: Pick<DesignerOptions, 'defaultElementType'> = {},
  onDispose?: () => void,
): Designer {
  let disposed = false
  let mountedDesigner: MountedDesigner | undefined
  let mountPending = false
  let mountCancelled = false
  let removeMountLoading: (() => void) | undefined
  const access = createFacadeAccess(ctx)
  const stateFacade = createStateFacade(ctx, access)
  const defaultElementType = options.defaultElementType ?? 'text'
  const page = createPagesFacade(access, defaultElementType)
  const templates = createEntityCollection<
    PageTemplate,
    Parameters<ReturnType<EditorContext['store']>['template']['update']>[1]
  >(access, 'template', {
    list: () => access.store().template.list,
    remove: (id) => access.command('template.remove', id),
    update: (id, patch) => access.command('template.update', id, patch),
  })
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
    remove: (id) => access.command('followBlock.remove', id),
    update: (id, patch) => {
      const block = requireResult(access.store().followBlock.find(id))
      access.command('followBlock.update', id, { ...block, ...patch })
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
          access.command('template.updatePage', id, cloneDeep(patch)),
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
    if (disposed) {
      return
    }
    disposed = true
    unmountDesigner()
    stateFacade.dispose()
    access.dispose()
    unbindDesignerContext(studio)
    onDispose?.()
  }

  function unmountDesigner(target = mountedDesigner): void {
    if (!target && mountPending) {
      // 视图尚未创建（挂载实现仍在异步加载），记录取消意图，由挂载流程消费
      mountCancelled = true
      removeMountLoading?.()
      return
    }

    target?.unmount()

    if (mountedDesigner === target) {
      mountedDesigner = undefined
    }
  }

  /** 统一挂载入口：视图运行时延迟加载，纯输出用法不进入设计器加载图 */
  async function mountDesigner(options: DesignerMountOptions): Promise<void> {
    if (disposed) {
      throw new Error('Designer has been disposed')
    }

    if (mountPending || getDesignerContext(studio).root) {
      throw new Error('A view is already mounted for this designer')
    }

    const target = resolveMountTarget(options.el)
    mountPending = true

    let viewStarted = false
    let removeLoading: (() => void) | undefined
    try {
      if (options.startup?.showLoading !== false) {
        const status = target.ownerDocument.createElement('div')
        status.setAttribute('role', 'status')
        status.className = 'print-studio-mount-loading'
        status.textContent = trans('app.startup.modules')
        target.append(status)
        removeLoading = () => status.remove()
        removeMountLoading = removeLoading
      }
      options.startup?.onStageChange?.('modules')

      const { attachDesigner } = await import('../mount-print-designer')

      if (disposed || mountCancelled) {
        throw new DOMException('Designer unmounted before ready', 'AbortError')
      }

      removeLoading?.()
      const mounted = attachDesigner(target, { ...options, studio })
      viewStarted = true
      mountedDesigner = mounted
      await mounted.ready
      mountPending = false
    } catch (error) {
      mountPending = false
      mountCancelled = false
      unmountDesigner()
      if (
        !viewStarted &&
        !(error instanceof DOMException && error.name === 'AbortError')
      ) {
        await ctx.errors.capture(error, { source: 'designer.mount' })
        options.onError?.(error)
      }
      throw error
    } finally {
      removeLoading?.()
      if (removeMountLoading === removeLoading) {
        removeMountLoading = undefined
      }
    }
  }

  function resolveMountTarget(el: HTMLElement | string): HTMLElement {
    if (typeof document === 'undefined') {
      throw new Error('A designer requires an HTML container in a browser')
    }

    const target =
      typeof el === 'string' ? document.querySelector<HTMLElement>(el) : el

    if (!(target instanceof HTMLElement)) {
      throw new Error(`Designer mount target not found: ${el}`)
    }

    return target
  }

  const studio: Designer = {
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
          access.command(
            'dataSource.remove',
            typeof reference === 'string' ? reference : reference.key,
          ),
        ),
      upsert: (
        ...args: Parameters<
          ReturnType<EditorContext['store']>['dataSource']['upsert']
        >
      ) =>
        access.run('dataSource.upsert', () =>
          access.command('dataSource.upsert', ...cloneDeep(args)),
        ),
    },
    dispose,
    document: {
      create: () => access.command('document.create'),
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
          access.command('document.load', ...args),
        ),
      loadJson: (json: string) =>
        access.run('document.loadJson', () =>
          access.command('document.loadJson', json),
        ),
      rename: (name: string) =>
        access.run('document.rename', () =>
          access.command('document.rename', name),
        ),
      save: () =>
        access.command<
          ReturnType<ReturnType<EditorContext['store']>['document']['save']>
        >('document.save'),
    },
    errors: ctx.errors,
    events: { on: ctx.events.on.bind(ctx.events) },
    followBlock: {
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
      commit: () => access.command('history.commit'),
      redo: () => access.command('edit.redo'),
      undo: () => access.command('edit.undo'),
    },
    mount: (options) => mountDesigner(options),
    page,
    plugins: {
      disable: ctx.plugins.disable.bind(ctx.plugins),
      dispose: ctx.plugins.dispose.bind(ctx.plugins),
      enable: ctx.plugins.enable.bind(ctx.plugins),
      has: ctx.plugins.has.bind(ctx.plugins),
      install: ctx.plugins.install.bind(ctx.plugins),
      list: ctx.plugins.list.bind(ctx.plugins),
      load: ctx.plugins.load.bind(ctx.plugins),
      status: ctx.plugins.status.bind(ctx.plugins),
      uninstall: ctx.plugins.uninstall.bind(ctx.plugins),
    },
    repeatGroup: {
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
    },
    state: stateFacade.state,
    template: {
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
            getTemplate(
              access.command<PageTemplate>('template.create', options),
            ),
          ),
        )
      },
      detach(reference: EntityReference) {
        access.run('template.detach', () =>
          access.command('template.detach', entityId(reference)),
        )
      },
      get: getTemplate,
      import(source: PageTemplate) {
        return access.run('template.import', () =>
          requireResult(
            getTemplate(
              access.command<PageTemplate>('template.import', source),
            ),
          ),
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
    unmount: () => unmountDesigner(),
    use: ctx.plugins.use.bind(ctx.plugins),
    ...createOutputFacade(access),
    ...createEditingFacade(access),
  }
  bindDesignerContext(studio, ctx)
  return markRaw(studio)
}
