import { markRaw } from 'vue'

import type { Designer, DesignerOptions } from '../../designer-types'
import type { EditorContext } from '../context/editor-context'
import type { DesignerMountOptions, MountedDesigner } from '../types'

import { mountDesignerHost } from '../mount-designer-host'
import {
  bindDesignerContext,
  onDesignerDispose,
  unbindDesignerContext,
} from './bindings'
import { createDocumentFacade } from './document'
import { createEditingFacade } from './editing'
import { createFacadeAccess } from './entities'
import {
  createElementGroupsFacade,
  createFollowBlocksFacade,
  createRepeatGroupsFacade,
} from './layout'
import { createHtmlPreview, createOutputFacade } from './output'
import { createPagesFacade } from './pages'
import { createStateFacade } from './state'
import { createTemplateLibraryFacade } from './template-library'
import { createTemplatesFacade } from './templates'
import { createViewFacade } from './view'

/**
 * 将编辑器上下文组装为 {@link Designer} 门面：把命令与 store 能力按域
 * （document / page / template / edit / selection / output / state 等）
 * 暴露为集成 API，并通过 `mount()` 挂载可视化界面。
 *
 * @param ctx - 编辑器上下文，门面操作的执行后端。
 * @param options - 门面配置；`defaultElementType` 为集成 API 创建元素时
 * 省略 `type` 的缺省元素类型。
 * @param onDispose - 门面释放后的回调。
 * @returns 设计器门面；释放经 `dispose()`，视图挂载 / 卸载经 `mount()` / `unmount()`。
 *
 * @example
 * ```ts
 * const context = createEditorContext({ storage: false })
 * const studio = createDesignerFacade(context)
 * await studio.mount({ el: container })
 * ```
 */
export function createDesignerFacade(
  ctx: EditorContext,
  options: Pick<DesignerOptions, 'defaultElementType'> = {},
  onDispose?: () => void,
): Designer {
  let disposed = false
  let mountedDesigner: MountedDesigner | undefined
  const access = createFacadeAccess(ctx)
  const stateFacade = createStateFacade(ctx, access)
  const defaultElementType = options.defaultElementType ?? 'text'
  function trackCleanup(cleanup: () => void): () => void {
    return onDesignerDispose(studio, cleanup)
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

  /** 卸载已挂载的设计器视图；未挂载时无操作。 */
  function unmountDesigner(): void {
    const mounted = mountedDesigner
    mountedDesigner = undefined
    mounted?.unmount()
  }

  /** 统一挂载入口：把设计器视图挂载到目标容器并等待就绪。 */
  async function mountDesigner(options: DesignerMountOptions): Promise<void> {
    if (disposed) {
      throw new Error('Designer has been disposed')
    }
    if (mountedDesigner) {
      throw new Error('A view is already mounted for this designer')
    }

    const target = resolveMountTarget(options.el)
    mountedDesigner = mountDesignerHost(studio, target, options, () => {
      mountedDesigner = undefined
    })
    await mountedDesigner.ready
  }

  /** 解析挂载目标：接受元素或 CSS 选择器；目标不存在时抛错。 */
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
    ...createDocumentFacade(access, ctx.elements),
    dispose,
    elementGroup: createElementGroupsFacade(access),
    errors: ctx.errors,
    events: { on: ctx.events.on.bind(ctx.events) },
    followBlock: createFollowBlocksFacade(access),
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
    page: createPagesFacade(access, defaultElementType),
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
      use: ctx.plugins.use.bind(ctx.plugins),
    },
    previewHtml: createHtmlPreview(access, ctx.errors, trackCleanup),
    repeatGroup: createRepeatGroupsFacade(access),
    state: stateFacade.state,
    template: createTemplatesFacade(access, defaultElementType),
    templateLibrary: createTemplateLibraryFacade(access, ctx, trackCleanup),
    toast: (text, kind) => access.store().ui.toast(text, kind),
    unmount: () => unmountDesigner(),
    use: ctx.plugins.use.bind(ctx.plugins),
    ...createViewFacade(access),
    ...createOutputFacade(access),
    ...createEditingFacade(access),
  }
  bindDesignerContext(studio, ctx)
  return markRaw(studio)
}
