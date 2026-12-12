import { cloneDeep } from 'es-toolkit'
/**
 * 领域命令：把编辑器 store 各子域的 action 以命令形式暴露为 `域.动作` id
 * （如 `element.add`、`history.commit`、`output.pdf`），供插件与编程调用统一执行。
 */

import type { PreviewOptions } from '../../designer-types'
import type {
  HtmlParseOptions,
  PdfParseOptions,
  RenderExecutionOptions,
} from '../../parser'
import type { PrintRouteOptions, PrintTarget } from '../../runtime/print-target'
import type { EditorContext } from '../context/editor-context'
import type { EditorStore } from '../stores/editor-store'
import type { CommandDefinition } from './types'

import { buildSampleInput } from '../../core/data-source'
import { serializeDocument } from '../../core/document-model'
import { trans } from '../../locales/runtime'
import { createDocumentOutput } from '../../runtime/document-output'
import { PRINT_TARGET_POINT, routePrint } from '../../runtime/print-target'
import { getStageService } from '../services/stage-service'
import { runPaste } from './paste-commands'

/** 构造直接转发 store action 的命令定义：执行时解析 store 并透传实参。 */
function createDomainCommand<Args extends unknown[], Result>(
  id: string,
  title: () => string,
  resolve: (store: EditorStore) => (...args: Args) => Result,
  options: Pick<CommandDefinition, 'danger' | 'icon' | 'label'> = {},
): CommandDefinition {
  return {
    ...options,
    id,
    run: (ctx, ...args) => resolve(ctx.store())(...(args as Args)),
    get title() {
      return title()
    },
  }
}

/**
 * 注册领域命令集：文档、页面、模板、数据源、跟随块 / 循环区块、元素、
 * 元素组、剪贴板、选区与输出（HTML / PDF / 预览 / 打印）等 store 动作的命令封装。
 *
 * @param registerMissingOnly - 为 true 时只注册注册表中尚不存在的命令
 *   （内置命令装配时用于保持扩展已注册定义的优先）。
 * @returns 卸载函数：移除本次注册的命令并恢复安装前的定义。
 */
export function installDomainCommands(
  ctx: EditorContext,
  registerMissingOnly = false,
): () => void {
  const pageTitle = () => trans('designer.builtins.pageSettingsTitle')
  const elementTitle = () => trans('designer.builtins.renameTitle')
  const groupTitle = () => trans('designer.builtins.groupTitle')
  const templateTitle = () => trans('designer.pagesPanel.templatesSection')
  const dataTitle = () => trans('designer.types.data')
  const editTitle = () => trans('designer.types.edit')
  const commands: CommandDefinition[] = [
    createDomainCommand(
      'preview.print',
      () => trans('designer.builtins.printTitle'),
      () => (target: Pick<Window, 'focus' | 'print'>) => {
        target.focus()
        target.print()
      },
    ),
    createDomainCommand(
      'document.create',
      () => trans('designer.builtins.newDocumentTitle'),
      (store) => store.document.create,
    ),
    {
      id: 'file.new',
      run: (context: EditorContext) =>
        context.commands.invoke('document.create'),
      get title() {
        return trans('designer.builtins.newDocumentTitle')
      },
    },
    createDomainCommand(
      'document.load',
      editTitle,
      (store) => store.document.load,
    ),
    createDomainCommand(
      'document.loadJson',
      editTitle,
      (store) => store.document.loadJson,
    ),
    createDomainCommand(
      'document.rename',
      editTitle,
      (store) => store.document.rename,
    ),
    createDomainCommand(
      'document.save',
      editTitle,
      (store) => store.document.save,
    ),
    createDomainCommand(
      'history.commit',
      editTitle,
      (store) => store.history.commit,
    ),
    createDomainCommand(
      'output.json',
      editTitle,
      (store) => () => serializeDocument(store.document.getDocument()),
    ),
    createDomainCommand('page.create', pageTitle, (store) => store.page.add),
    createDomainCommand('page.move', pageTitle, (store) => store.page.move),
    createDomainCommand('page.update', pageTitle, (store) => store.page.update),
    createDomainCommand('page.activate', pageTitle, (store) => (id: string) => {
      store.navigation.reset()
      store.template.exitEdit()
      store.page.setActive(id)
    }),
    createDomainCommand('page.copy', pageTitle, (store) => store.page.copy),
    createDomainCommand('page.remove', pageTitle, (store) => store.page.remove),
    createDomainCommand(
      'scope.updatePage',
      pageTitle,
      (store) => store.scope.updatePage,
    ),
    createDomainCommand(
      'continuation.editLayout',
      templateTitle,
      (store) => (id: string) => {
        store.navigation.enterTemplate(id)
      },
    ),
    createDomainCommand(
      'template.create',
      templateTitle,
      (store) => store.template.create,
    ),
    createDomainCommand(
      'template.createFromPage',
      templateTitle,
      (store) => store.template.createFromPage,
    ),
    createDomainCommand(
      'template.import',
      templateTitle,
      (store) => store.template.import,
    ),
    createDomainCommand(
      'template.update',
      templateTitle,
      (store) => store.template.update,
    ),
    createDomainCommand(
      'template.updatePage',
      pageTitle,
      (store) => store.template.updatePage,
    ),
    createDomainCommand(
      'template.rename',
      templateTitle,
      (store) => store.template.rename,
    ),
    createDomainCommand(
      'template.remove',
      () => trans('designer.pagesPanel.removeTemplateTitle'),
      (store) => store.template.remove,
      { danger: true, icon: 'trash' },
    ),
    createDomainCommand(
      'template.enterEdit',
      () => trans('designer.pagesPanel.editTemplateTitle'),
      (store) => (id: string) => {
        store.navigation.enterTemplate(id)
      },
      { icon: 'rename' },
    ),
    createDomainCommand(
      'template.activatePage',
      templateTitle,
      (store) => store.template.activatePage,
    ),
    createDomainCommand(
      'template.exitEdit',
      templateTitle,
      (store) => store.navigation.returnFromTemplate,
    ),
    createDomainCommand(
      'template.detach',
      templateTitle,
      (store) => store.template.detach,
    ),
    createDomainCommand(
      'template.apply',
      templateTitle,
      (store) => store.template.applyToPages,
    ),
    createDomainCommand(
      'template.applyRange',
      () => trans('designer.pagesPanel.applyRangeTitle'),
      (store) => (id: string) => {
        store.ui.openDialog('apply-template', undefined, undefined, undefined, {
          applyTemplateTemplateId: id,
        })
      },
      { icon: 'apply-template' },
    ),
    createDomainCommand(
      'dataSource.upsert',
      dataTitle,
      (store) => store.dataSource.upsert,
    ),
    createDomainCommand(
      'dataSource.remove',
      dataTitle,
      (store) => store.dataSource.remove,
    ),
    createDomainCommand(
      'followBlock.create',
      dataTitle,
      (store) => store.followBlock.create,
    ),
    createDomainCommand(
      'followBlock.update',
      dataTitle,
      (store) => store.followBlock.update,
    ),
    createDomainCommand(
      'followBlock.addMembers',
      dataTitle,
      (store) => store.followBlock.addMembers,
    ),
    createDomainCommand(
      'followBlock.removeMembers',
      dataTitle,
      (store) => store.followBlock.removeMembers,
    ),
    createDomainCommand(
      'followBlock.remove',
      dataTitle,
      (store) => store.followBlock.remove,
    ),
    createDomainCommand(
      'repeatGroup.create',
      dataTitle,
      (store) => store.repeatGroup.create,
    ),
    createDomainCommand(
      'repeatGroup.applyToSelection',
      dataTitle,
      (store) => store.repeatGroup.applyToSelection,
    ),
    createDomainCommand(
      'repeatGroup.update',
      dataTitle,
      (store) => store.repeatGroup.update,
    ),
    createDomainCommand(
      'repeatGroup.remove',
      dataTitle,
      (store) => store.repeatGroup.remove,
    ),
    createDomainCommand('guide.create', pageTitle, (store) => store.guide.add),
    createDomainCommand('guide.move', pageTitle, (store) => store.guide.move),
    createDomainCommand(
      'guide.remove',
      pageTitle,
      (store) => store.guide.remove,
    ),
    createDomainCommand('guide.clear', pageTitle, (store) => store.guide.clear),
    createDomainCommand(
      'selection.setKey',
      editTitle,
      (store) => store.selection.setKeyId,
    ),
    createDomainCommand(
      'selection.selectGuide',
      editTitle,
      (store) => (id: null | string) => {
        if (id === null || store.guide.find(id)) {
          store.selection.selectGuide(id)
        }
      },
    ),
    createDomainCommand(
      'element.add',
      elementTitle,
      (store) => store.element.add,
    ),
    createDomainCommand(
      'element.update',
      elementTitle,
      (store) => store.element.update,
    ),
    createDomainCommand(
      'element.updateProps',
      elementTitle,
      (store) => store.element.updateProps,
    ),
    createDomainCommand(
      'element.setName',
      elementTitle,
      (store) => store.element.rename,
    ),
    createDomainCommand(
      'element.moveByDisplayIndex',
      elementTitle,
      (store) => store.element.moveByDisplayIndex,
    ),
    createDomainCommand(
      'element.moveLayerNodes',
      elementTitle,
      (store) => store.element.moveLayerNodes,
    ),
    createDomainCommand(
      'elementGroup.create',
      groupTitle,
      (store) => store.elementGroup.create,
    ),
    createDomainCommand(
      'elementGroup.ungroup',
      groupTitle,
      (store) => store.elementGroup.ungroup,
    ),
    createDomainCommand(
      'elementGroup.remove',
      groupTitle,
      (store) => store.elementGroup.remove,
      { danger: true },
    ),
    createDomainCommand(
      'elementGroup.rename',
      groupTitle,
      (store) => store.elementGroup.rename,
    ),
    createDomainCommand(
      'elementGroup.toggleCollapsed',
      groupTitle,
      (store) => store.elementGroup.toggleCollapsed,
    ),
    createDomainCommand(
      'elementGroup.toggleFlag',
      groupTitle,
      (store) => store.elementGroup.toggleFlag,
    ),
    createDomainCommand(
      'elementGroup.setColor',
      groupTitle,
      (store) => store.elementGroup.setColor,
    ),
    createDomainCommand(
      'elementGroup.toggleIsolation',
      () => trans('designer.layersPanel.isolateTarget'),
      (store) => store.elementGroup.toggleIsolation,
      {
        icon: 'locate',
        label: (id) =>
          trans(
            typeof id === 'string' &&
              ctx.store().elementGroup.isolated?.id === id
              ? 'designer.canvasStage.exitIsolation'
              : 'designer.layersPanel.isolateTarget',
          ),
      },
    ),
    createDomainCommand(
      'elementGroup.clearIsolation',
      () => trans('designer.canvasStage.exitIsolation'),
      (store) => store.elementGroup.clearIsolation,
    ),
    createDomainCommand(
      'elementGroup.toggleSelectionLock',
      groupTitle,
      (store) => store.elementGroup.toggleSelectionLock,
    ),
    createDomainCommand(
      'elementGroup.dissolve',
      groupTitle,
      (store) => store.elementGroup.dissolve,
    ),
    createDomainCommand(
      'elementGroup.deleteGroup',
      groupTitle,
      (store) => store.elementGroup.deleteGroup,
    ),
    createDomainCommand(
      'elementGroup.duplicate',
      groupTitle,
      (store) => store.elementGroup.duplicate,
    ),
    createDomainCommand(
      'elementGroup.selectMembers',
      groupTitle,
      (store) => store.elementGroup.selectMembers,
    ),
    createDomainCommand(
      'element.removeIds',
      elementTitle,
      (store) => store.element.removeIds,
    ),
    createDomainCommand(
      'element.duplicate',
      elementTitle,
      (store) => store.element.duplicate,
    ),
    createDomainCommand(
      'element.reorder',
      elementTitle,
      (store) => store.element.reorder,
    ),
    createDomainCommand(
      'element.sendTo',
      elementTitle,
      (store) => store.element.sendTo,
    ),
    createDomainCommand(
      'element.align',
      elementTitle,
      (store) => store.element.align,
    ),
    createDomainCommand(
      'element.distribute',
      elementTitle,
      (store) => store.element.distribute,
    ),
    createDomainCommand(
      'element.distributeSpacing',
      elementTitle,
      (store) => store.element.distributeSpacing,
    ),
    createDomainCommand(
      'element.nudge',
      elementTitle,
      (store) => store.element.nudge,
    ),
    createDomainCommand(
      'element.toggleLock',
      elementTitle,
      (store) =>
        (id: string | undefined = store.selection.primary?.id) => {
          if (id) {
            store.element.toggleFlag(id, 'locked')
          }
        },
    ),
    createDomainCommand(
      'element.toggleVisibility',
      elementTitle,
      (store) =>
        (id: string | undefined = store.selection.primary?.id) => {
          if (id) {
            store.element.toggleFlag(id, 'visible')
          }
        },
    ),
    createDomainCommand(
      'edit.copy',
      editTitle,
      (store) => store.clipboard.copy,
    ),
    createDomainCommand('edit.cut', editTitle, (store) => store.clipboard.cut),
    {
      id: 'edit.paste',
      run: runPaste,
      get title() {
        return trans('designer.builtins.pasteTitle')
      },
    },
    createDomainCommand(
      'edit.delete',
      editTitle,
      (store) => store.element.removeSelected,
    ),
    createDomainCommand(
      'edit.duplicate',
      editTitle,
      (store) => () => store.element.duplicate([...store.selection.ids]),
    ),
    createDomainCommand(
      'edit.selectAll',
      editTitle,
      (store) => store.selection.all,
    ),
    createDomainCommand('edit.undo', editTitle, (store) => store.history.undo),
    createDomainCommand('edit.redo', editTitle, (store) => store.history.redo),
    createDomainCommand(
      'selection.setTargets',
      editTitle,
      (store) => store.selection.setTargets,
    ),
    createDomainCommand(
      'selection.set',
      editTitle,
      (store) => store.selection.set,
    ),
    createDomainCommand(
      'selection.clear',
      editTitle,
      (store) => store.selection.clear,
    ),
    createDomainCommand(
      'view.setZoom',
      pageTitle,
      (store) => (value: number) => {
        if (!Number.isFinite(value)) {
          throw new Error('Zoom must be finite')
        }
        const stage = getStageService(store).getStageController()
        if (stage?.zoomTo) {
          stage.zoomTo(value)
        } else {
          store.view.setZoom(value)
        }
      },
    ),
    createDomainCommand(
      'view.setTool',
      pageTitle,
      (store) => store.view.setTool,
    ),
    createDomainCommand(
      'view.updateSettings',
      pageTitle,
      (store) => store.view.updateSettings,
    ),
    {
      group: 'view',
      icon: 'fit',
      id: 'view.zoomFit',
      order: 3,
      run: (context: EditorContext) =>
        getStageService(context.store()).getStageController()?.fitToViewport(),
      shortcut: 'Ctrl+0',
      get title() {
        return trans('designer.builtins.fitToWindowTitle')
      },
    },
    {
      group: 'view',
      icon: 'zoom',
      id: 'view.zoomActual',
      order: 4,
      run: (context: EditorContext) => {
        const store = context.store()
        const stage = getStageService(store).getStageController()
        if (stage) {
          stage.zoomReset()
        } else {
          store.view.setZoom(1)
        }
      },
      shortcut: 'Ctrl+1',
      get title() {
        return trans('designer.builtins.actualSizeTitle')
      },
    },
    {
      group: 'view',
      get help() {
        return trans('designer.builtins.locatePageHelp')
      },
      icon: 'locate',
      id: 'view.centerPages',
      order: 5,
      run: (context: EditorContext, ...args: unknown[]) => {
        const store = context.store()
        const id = args[0] as string | undefined
        const page = id === undefined ? store.scope.active : store.scope.get(id)
        if (page) {
          getStageService(store).getStageController()?.centerPages(page)
        }
      },
      get title() {
        return trans('designer.builtins.locatePageTitle')
      },
    },
    createDomainCommand(
      'export.pause',
      editTitle,
      (store) => store.rendering.pause,
    ),
    createDomainCommand(
      'export.resume',
      editTitle,
      (store) => store.rendering.resume,
    ),
    createDomainCommand(
      'export.cancel',
      editTitle,
      (store) => store.rendering.cancel,
    ),
    createDomainCommand(
      'canvas.setBackground',
      pageTitle,
      (store) => store.view.setCanvasBackground,
    ),
    createDomainCommand(
      'output.html',
      dataTitle,
      (store) =>
        (
          input?: Record<string, unknown>,
          options?: HtmlParseOptions,
          execution?: RenderExecutionOptions,
        ) =>
          store.rendering.html(
            store.document.data,
            input ?? buildSampleInput(store.document.data),
            options,
            execution,
          ),
    ),
    createDomainCommand(
      'output.pdf',
      dataTitle,
      (store) =>
        (
          input?: Record<string, unknown>,
          options?: PdfParseOptions,
          execution?: RenderExecutionOptions,
        ) =>
          store.rendering.pdf(
            store.document.data,
            input ?? buildSampleInput(store.document.data),
            options,
            execution,
          ),
    ),
    createDomainCommand(
      'output.preview',
      dataTitle,
      (store) =>
        async (input?: Record<string, unknown>, options?: PreviewOptions) => {
          if (options?.mode === 'designer') {
            const snapshot = {
              document: store.document.getDocument(),
              input: cloneDeep(input ?? buildSampleInput(store.document.data)),
            }
            const { mountPrintPreview } = await import('../mount-print-preview')
            return mountPrintPreview(ctx, snapshot, options)
          }
          const output = createDocumentOutput(
            store.rendering,
            ctx.output,
            () => {
              ctx.store()
            },
          )

          return output.preview(
            store.document.data,
            input ?? buildSampleInput(store.document.data),
            options,
          )
        },
    ),
    createDomainCommand(
      'output.print',
      dataTitle,
      (store) =>
        (input?: Record<string, unknown>, options?: PrintRouteOptions) => {
          const document = store.document.data
          const data = input ?? buildSampleInput(document)
          const targets = ctx.extensions
            .list<PrintTarget>(PRINT_TARGET_POINT)
            .map((entry) => entry.value)
          const output = createDocumentOutput(
            store.rendering,
            ctx.output,
            () => {
              ctx.store()
            },
          )
          return routePrint(
            targets,
            document,
            data,
            options,
            (browserOptions) => output.print(document, data, browserOptions),
          )
        },
    ),
  ]

  return ctx.commands.registerScoped(
    registerMissingOnly
      ? commands.filter((command) => !ctx.commands.has(command.id))
      : commands,
  )
}
