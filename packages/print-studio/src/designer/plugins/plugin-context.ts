import type { Component } from 'vue'

import { cloneDeep } from 'es-toolkit'

import type { DesignerEventMap, TypedEventBus } from '../../core/events'
import type { PrintDocument } from '../../core/types'
import type { PreferenceStorage } from '../../designer-types'
import type { PluginLocale } from '../../locales/plugin-locales'
import type { PrintTarget } from '../../runtime/print-target'
import type { CommandDefinition } from '../commands/types'
import type { EditorContext } from '../context/editor-context'
import type { PanelDefinition } from '../stores/panel-store'
import type { TemplateLibraryProvider } from '../template-library/types'
import type { PluginGuideTarget } from '../tutorials/guide-registry'
import type { ExtensionContribution, ExtensionKind } from './extension-points'
import type { PluginCanvas } from './plugin-canvas'
import type { PluginScope } from './plugin-scope'
import type { PluginDisposer, PluginManifest, PluginPermission } from './types'

import { deserializeDocument } from '../../core/document-model'
import { registerPluginLocale } from '../../locales/plugin-locales'
import {
  isPrintTarget,
  PRINT_TARGET_POINT,
  validatePrintTargets,
} from '../../runtime/print-target'
import { downloadBlob } from '../services/file-service'
import { createPluginCanvas } from './plugin-canvas'

/** 插件命令定义：与宿主命令一致，`run` 首参接收 {@link PluginContext}。 */
export type PluginCommand = {
  /** 执行命令的主体函数，首参接收当前插件的受限上下文，其余为调用命令传入的实参。 */
  run(context: PluginContext, ...args: unknown[]): unknown
} & Omit<CommandDefinition, 'run'>

/** 投递到视图槽位的视图：组件及可选 props。 */
export interface PluginView {
  /** 槽位中渲染的 Vue 组件。 */
  component: Component
  /** 传给组件的 props。 */
  props?: Record<string, unknown>
}

/** 工具提示贡献函数：返回字符串覆盖默认提示，返回 `undefined` 让出。 */
export type PluginToolHint = () => string | undefined

/**
 * 业务插件的受权限约束上下文：`setup(ctx)` 的入参，插件经由它访问宿主能力。
 *
 * 各能力按清单 `permissions` 放行，未声明对应权限的访问抛错；所有注册方法
 * 返回 {@link PluginDisposer}，且在插件停用或卸载时自动释放。
 *
 * @example
 * ```ts
 * setup(ctx) {
 *   const off = ctx.events.on('selection:changed', (payload) => {
 *     console.log(payload.primary)
 *   })
 *   ctx.commands.register({ id: 'order:export', title: '导出订单', run: () => {} })
 *   return off
 * }
 * ```
 */
export interface PluginContext {
  /** 面向的宿主插件 API 版本。 */
  readonly apiVersion: '1.0'
  /** 画布扩展能力（需 `canvas` 权限，注册与几何修改另需 `document:write`）。 */
  readonly canvas: PluginCanvas
  /** 命令注册与执行（需 `commands` 权限）；执行宿主命令须在清单 `commands` 中声明。 */
  readonly commands: {
    /** 执行命令；命令不存在或执行失败返回 `false`。 */
    execute(id: string, ...args: unknown[]): Promise<boolean>
    /** 读取命令元数据；返回的 `run` 不可调用，执行请用 `execute`。 */
    get(id: string): PluginCommand | undefined
    /** 注册命令；同 id 注册可替换内置命令。 */
    register(definition: PluginCommand): PluginDisposer
    /** 批量注册命令，清理时按注册逆序注销。 */
    registerScoped(definitions: PluginCommand[]): PluginDisposer
  }
  /** 向数据扩展点提供数据。 */
  readonly data: {
    /**
     * 向指定数据扩展点投稿一份数据；所需权限由扩展点定义声明。
     *
     * @param point - 目标数据扩展点 ID。
     * @param id - 投稿在扩展点内的唯一 ID。
     * @param value - 提供的数据；注册时执行深拷贝。
     * @returns 移除投稿的函数。
     */
    provide(point: string, id: string, value: unknown): PluginDisposer
  }
  /** 文档读写：读取需 `document:read`，写入与暂停持久化需 `document:write`。 */
  readonly document: {
    /** 读取当前文档。 */
    getDocument(): PrintDocument
    /** 读取纳入持久化的文档。 */
    getPersistentDocument(): PrintDocument
    /** 加载文档替换当前文档。 */
    load(document: PrintDocument): void
    /** 反序列化并归一化文档，含未注册元素类型时跳过并报告。 */
    normalize(document: PrintDocument): ReturnType<typeof deserializeDocument>
    /** 暂停文档自动保存，返回恢复函数。 */
    suspendPersistence(): PluginDisposer
  }
  /** 异常统一汇入。 */
  readonly errors: Pick<EditorContext['errors'], 'capture'>
  /** 订阅设计器事件（需 `events` 权限）；监听函数收到的参数为深拷贝。 */
  readonly events: {
    /**
     * 订阅设计器事件；处理函数收到深拷贝参数，同步异常与 Promise 拒绝
     * 统一汇入宿主错误收集并附插件 ID。
     *
     * @returns 解绑监听的函数。
     */
    on: TypedEventBus<DesignerEventMap>['on']
  }
  /** 向宿主扩展点投稿；所需权限由扩展点定义声明。 */
  readonly extensions: {
    /**
     * 校验投稿 API 版本与扩展点权限后挂载投稿。
     *
     * @param contribution - 对扩展点的一次投稿。
     * @returns 移除投稿的函数。
     */
    contribute<T>(contribution: ExtensionContribution<T>): PluginDisposer
  }
  /** 设计器事件订阅入口，与 `events` 等价。 */
  readonly hooks: {
    /** 订阅设计器事件，行为与 `events.on` 一致。 */
    on: TypedEventBus<DesignerEventMap>['on']
  }
  /** 注册插件语言包（需 `locales` 权限），资源 id 必须与清单一致。 */
  readonly locales: {
    /**
     * 注册插件语言包；资源 id 与清单 id 不一致时抛错。
     *
     * @param resource - 插件语言包资源。
     * @returns 注销语言包的函数。
     */
    register(resource: PluginLocale): PluginDisposer
  }
  /** 注册菜单命令（需 `commands` 权限）。 */
  readonly menu: {
    /**
     * 将命令注册为菜单项。
     *
     * @param definition - 插件命令定义。
     * @returns 移除菜单项的函数。
     */
    add(definition: PluginCommand): PluginDisposer
  }
  /** 登记卸载清理函数，返回注销函数。 */
  onDispose(dispose: PluginDisposer): PluginDisposer
  /** 下载文件（需 `ui` 权限）。 */
  readonly output: {
    /**
     * 触发浏览器下载指定 Blob。
     *
     * @param filename - 保存的文件名。
     * @param blob - 文件内容。
     */
    download(filename: string, blob: Blob): void
  }
  /** 覆盖已有命令（需 `commands` 权限）。 */
  readonly overrides: {
    /**
     * 以同 id 整条替换既有命令（可覆盖内置命令）。
     *
     * @param definition - 插件命令定义。
     * @returns 移除覆盖、恢复原命令的函数。
     */
    command(definition: PluginCommand): PluginDisposer
  }
  /** 注册面板（需 `panels` 权限）。 */
  readonly panels: {
    /**
     * 注册面板定义。
     *
     * @param definition - 面板定义。
     * @returns 移除面板的函数。
     */
    register(definition: PanelDefinition): PluginDisposer
  }
  /** 当前插件清单 id。 */
  readonly pluginId: string
  /** 注册偏好存储（需 `preferences` 权限）。 */
  readonly preferences: {
    /**
     * 注册偏好存储并立即恢复视图、面板与界面偏好。
     *
     * @param storage - 偏好存储实现。
     * @returns 注销偏好存储的函数。
     */
    register(storage: PreferenceStorage): PluginDisposer
  }
  /** 外部渲染执行状态与调度（需 `rendering` 权限）；`active` 表示当前是否处于渲染执行中。 */
  readonly rendering: {
    /** 当前是否处于渲染执行中。 */
    readonly active: boolean
  } & Pick<ReturnType<EditorContext['store']>['rendering'], 'runExternal'>
  /** 插件作用域中止信号：插件停用或卸载时中止，异步任务应监听。 */
  readonly signal: AbortSignal
  /** 向槽位投递视图。 */
  readonly slots: {
    /**
     * 向指定槽位扩展点投递视图；所需权限由扩展点定义声明。
     *
     * @param point - 目标槽位扩展点 ID。
     * @param id - 投稿在扩展点内的唯一 ID。
     * @param view - 投递的视图组件及 props。
     * @returns 移除视图的函数。
     */
    add(point: string, id: string, view: PluginView): PluginDisposer
  }
  /** 注册页签（需 `panels` 权限）。 */
  readonly tabs: {
    /**
     * 注册页签定义。
     *
     * @param definition - 页签定义。
     * @returns 移除页签的函数。
     */
    register(definition: PanelDefinition): PluginDisposer
  }
  /** 注册模板库来源（需 `templates` 权限）；同 id 后注册者覆盖前者。 */
  readonly templateLibrary: {
    /**
     * 注册模板库来源。
     *
     * @param provider - 模板库来源。
     * @returns 注销来源的函数。
     */
    register(provider: TemplateLibraryProvider): PluginDisposer
  }
  /** 注册工具按钮命令（需 `commands` 权限）。 */
  readonly tools: {
    /**
     * 将命令注册为工具栏工具按钮。
     *
     * @param definition - 插件命令定义，`tool` 字段声明按钮的工具项。
     * @returns 移除工具按钮的函数。
     */
    register(definition: PluginCommand): PluginDisposer
  }
  /** 提示与导出对话框访问（需 `ui` 权限）；`exportDialog` 表示导出对话框是否打开。 */
  readonly ui: {
    /** 导出对话框是否处于打开状态。 */
    readonly exportDialog: boolean
  } & Pick<
    ReturnType<EditorContext['store']>['ui'],
    'completeExportDialog' | 'finishExportDialog' | 'openExportDialog' | 'toast'
  >
}

/** 宿主内置扩展点 ID：命令、菜单、覆盖、面板、页签与工具按钮。 */
export const HOST_POINTS = {
  /** 命令按钮扩展点。 */
  command: 'designer.commands',
  /** 菜单项扩展点。 */
  menu: 'designer.menu',
  /** 命令覆盖扩展点。 */
  override: 'designer.commands.override',
  /** 面板扩展点。 */
  panel: 'designer.panels',
  /** 页签扩展点。 */
  tab: 'designer.tabs',
  /** 工具按钮扩展点。 */
  tool: 'designer.tools',
} as const

/** 向宿主登记插件可投稿的内置扩展点（命令、面板、工具提示、教程目标、外壳槽位）。 */
export function installHostExtensionPoints(host: EditorContext): void {
  const commandValidator = (value: unknown): value is PluginCommand => {
    return (
      typeof value === 'object' &&
      value !== null &&
      'id' in value &&
      typeof value.id === 'string' &&
      !!value.id &&
      'title' in value &&
      typeof value.title === 'string' &&
      'run' in value &&
      typeof value.run === 'function'
    )
  }
  for (const [name, id] of Object.entries(HOST_POINTS)) {
    if (name === 'panel' || name === 'tab') {
      host.extensions.define<PanelDefinition>({
        apiVersion: '1.0',
        id,
        kind: 'tab',
        mount: (value) => host.store().panel.register(value),
        permission: 'panels',
        validate: (value): value is PanelDefinition => {
          return (
            typeof value === 'object' &&
            value !== null &&
            'id' in value &&
            typeof value.id === 'string' &&
            'component' in value &&
            !!value.component &&
            'title' in value &&
            typeof value.title === 'function'
          )
        },
      })
    } else {
      host.extensions.define<PluginCommand>({
        apiVersion: '1.0',
        id,
        kind: commandKind(name),
        mount: (value, owner) =>
          host.commands.registerScoped([
            {
              ...value,
              run: (_host, ...args) => {
                owner.signal.throwIfAborted()
                return value.run(owner.context, ...cloneDeep(args))
              },
              get title() {
                return value.title
              },
            },
          ]),
        permission: 'commands',
        validate: commandValidator,
      })
    }
  }
  host.extensions.define<PrintTarget>({
    apiVersion: '1.0',
    id: PRINT_TARGET_POINT,
    kind: 'data',
    mount(target) {
      validatePrintTargets([
        ...host.extensions
          .list<PrintTarget>(PRINT_TARGET_POINT)
          .map((entry) => entry.value),
        target,
      ])
      return () => {}
    },
    permission: 'printing',
    validate: isPrintTarget,
  })
  host.extensions.define<PluginToolHint>({
    apiVersion: '1.0',
    id: 'designer.tool.hint',
    kind: 'override',
    permission: 'panels',
    validate: (value): value is PluginToolHint => typeof value === 'function',
  })
  host.extensions.define<PluginGuideTarget>({
    apiVersion: '1.0',
    id: 'designer.guide.target',
    kind: 'hook',
    mount: (value) => {
      const ensureMounted = value.ensureMounted
      const ensureVisible = value.ensureVisible
      const getElement = value.getElement
      const waitForElement = value.waitForElement
      return host.guides.register({
        ...value,
        ensureMounted: ensureMounted
          ? ({ params, root, signal }) =>
              ensureMounted({ params, root, signal })
          : undefined,
        ensureVisible: ensureVisible
          ? ({ params, root, signal }) =>
              ensureVisible({ params, root, signal })
          : undefined,
        getElement: getElement
          ? ({ params, root, signal }) =>
              getElement({ params, root, signal }) ?? null
          : undefined,
        waitForElement: waitForElement
          ? ({ params, root, signal }) =>
              waitForElement({ params, root, signal })
          : undefined,
      })
    },
    permission: 'panels',
    validate: (value): value is PluginGuideTarget => {
      return (
        typeof value === 'object' &&
        value !== null &&
        'id' in value &&
        typeof value.id === 'string' &&
        !!value.id &&
        (('getElement' in value && typeof value.getElement === 'function') ||
          ('selector' in value && typeof value.selector === 'string'))
      )
    },
  })
  for (const id of ['designer.shell.before', 'designer.shell.after']) {
    host.extensions.define<PluginView>({
      apiVersion: '1.0',
      id,
      kind: 'slot',
      permission: 'panels',
      validate: (value): value is PluginView => {
        return (
          typeof value === 'object' &&
          value !== null &&
          'component' in value &&
          !!value.component
        )
      },
    })
  }
}

function commandKind(name: string): ExtensionKind {
  if (name === 'menu') {
    return 'menu'
  }
  return name === 'override' ? 'override' : 'button'
}

/**
 * 为插件创建受权限约束的上下文：各能力按清单 `permissions` 校验放行，
 * 注册产出统一纳入插件作用域，插件停用或卸载时自动释放。
 *
 * @param host - 编辑器宿主上下文。
 * @param manifest - 插件清单。
 * @param scope - 插件作用域。
 * @returns 冻结的插件上下文。
 */
export function createPluginContext(
  host: EditorContext,
  manifest: PluginManifest,
  scope: PluginScope,
): PluginContext {
  const permissions = new Set(manifest.permissions ?? [])
  const assert = (permission?: PluginPermission): void => {
    scope.assertActive()
    if (permission && !permissions.has(permission)) {
      throw new Error(
        `Plugin ${manifest.id} is not allowed to access ${permission}`,
      )
    }
  }
  const contribute = <T>(
    contribution: ExtensionContribution<T>,
  ): PluginDisposer => {
    const point = host.extensions.describe(contribution.point)
    assert(point.permission)
    return scope.track(
      host.extensions.contribute(
        { context, pluginId: manifest.id, signal: scope.controller.signal },
        contribution,
      ),
    )
  }
  const registerCommand = (
    point: string,
    definition: PluginCommand,
  ): PluginDisposer => {
    assert('commands')
    const run = definition.run
    const command: PluginCommand = {
      ...definition,
      run: (_context, ...args) => {
        scope.assertActive()
        return run(context, ...cloneDeep(args))
      },
      get title() {
        return definition.title
      },
    }
    return contribute({
      apiVersion: '1.0',
      id: `${point}:${definition.id}`,
      point,
      value: command,
    })
  }
  const on = ((
    event: '*' | keyof DesignerEventMap,
    handler: (...args: never[]) => void,
  ) => {
    assert('events')
    const safeHandler = (...args: unknown[]) => {
      try {
        const result: unknown = Reflect.apply(
          handler,
          undefined,
          cloneDeep(args),
        )
        if (result && typeof result === 'object' && 'then' in result) {
          void Promise.resolve(result).catch((error: unknown) => {
            void host.errors.capture(error, {
              metadata: { pluginId: manifest.id },
              source: 'plugin.event',
            })
          })
        }
      } catch (error) {
        void host.errors.capture(error, {
          metadata: { pluginId: manifest.id },
          source: 'plugin.event',
        })
      }
    }
    return scope.track(host.events.on(event as never, safeHandler))
  }) as TypedEventBus<DesignerEventMap>['on']
  const registerPanel = (definition: PanelDefinition): PluginDisposer => {
    return contribute({
      apiVersion: '1.0',
      id: definition.id,
      point: HOST_POINTS.panel,
      value: definition,
    })
  }
  const context: PluginContext = {
    apiVersion: '1.0',
    canvas: createPluginCanvas(host, scope, assert),
    commands: {
      execute: async (id, ...args) => {
        assert('commands')
        const ownCommand = Object.values(HOST_POINTS).some((point) => {
          return host.extensions.list(point).some((entry) => {
            return (
              entry.pluginId === manifest.id &&
              typeof entry.value === 'object' &&
              entry.value !== null &&
              'id' in entry.value &&
              entry.value.id === id
            )
          })
        })
        if (!ownCommand && !manifest.commands?.includes(id)) {
          throw new Error(
            `Plugin ${manifest.id} cannot execute host command ${id}`,
          )
        }
        return host.commands.execute(id, ...cloneDeep(args))
      },
      get(id) {
        assert('commands')
        const original = host.commands.get(id)
        if (!original) {
          return undefined
        }
        return {
          ...original,
          run: () => {
            throw new Error(
              'Command metadata cannot execute host behavior; use commands.execute',
            )
          },
          get title() {
            return original.title
          },
        }
      },
      register: (definition) =>
        registerCommand(HOST_POINTS.command, definition),
      registerScoped(definitions) {
        const releases = definitions.map((definition) =>
          registerCommand(HOST_POINTS.command, definition),
        )
        return () => {
          for (const release of releases.reverse()) {
            release()
          }
        }
      },
    },
    data: {
      provide: (point, id, value) =>
        contribute({ apiVersion: '1.0', id, point, value: cloneDeep(value) }),
    },
    document: {
      getDocument() {
        assert('document:read')
        return host.store().document.getDocument()
      },
      getPersistentDocument() {
        assert('document:read')
        return host.store().document.getPersistentDocument()
      },
      load(document) {
        assert('document:write')
        host.store().document.load(cloneDeep(document))
      },
      normalize(document) {
        assert('document:read')
        return deserializeDocument(cloneDeep(document), host.elements)
      },
      suspendPersistence() {
        assert('document:write')
        return scope.track(host.store().document.suspendPersistence())
      },
    },
    errors: {
      capture: (...args) => {
        scope.assertActive()
        return host.errors.capture(...args)
      },
    },
    events: { on },
    extensions: { contribute },
    hooks: { on },
    locales: {
      register(resource) {
        assert('locales')
        if (resource.id !== manifest.id) {
          throw new Error('Plugin locale ID must match the plugin manifest')
        }
        return scope.track(registerPluginLocale(resource))
      },
    },
    menu: {
      add: (definition) => registerCommand(HOST_POINTS.menu, definition),
    },
    onDispose: (dispose) => scope.track(dispose),
    output: {
      download(filename, blob) {
        assert('ui')
        downloadBlob(filename, blob)
      },
    },
    overrides: {
      command: (definition) =>
        registerCommand(HOST_POINTS.override, definition),
    },
    panels: { register: registerPanel },
    pluginId: manifest.id,
    preferences: {
      register(storage) {
        assert('preferences')
        const release = scope.track(host.preferences.register(storage))
        host.store().view.restorePreferences()
        host.store().panel.restorePreferences()
        host.store().ui.restorePreferences()
        return release
      },
    },
    rendering: {
      get active() {
        assert('rendering')
        return host.store().rendering.active
      },
      runExternal: (...args) => {
        assert('rendering')
        return host.store().rendering.runExternal(...args)
      },
    },
    signal: scope.controller.signal,
    slots: {
      add: (point, id, value) =>
        contribute({ apiVersion: '1.0', id, point, value }),
    },
    tabs: {
      register: (definition) =>
        contribute({
          apiVersion: '1.0',
          id: definition.id,
          point: HOST_POINTS.tab,
          value: definition,
        }),
    },
    templateLibrary: {
      register(provider) {
        assert('templates')
        return scope.track(host.templateLibrary.register(provider))
      },
    },
    tools: {
      register: (definition) => registerCommand(HOST_POINTS.tool, definition),
    },
    ui: {
      completeExportDialog: () => {
        assert('ui')
        host.store().ui.completeExportDialog()
      },
      get exportDialog() {
        assert('ui')
        return !!host.store().ui.exportDialog
      },
      finishExportDialog: () => {
        if (scope.controller.signal.aborted) {
          return
        }
        assert('ui')
        host.store().ui.finishExportDialog()
      },
      openExportDialog: (...args) => {
        assert('ui')
        host.store().ui.openExportDialog(...args)
      },
      toast: (...args) => {
        assert('ui')
        host.store().ui.toast(...args)
      },
    },
  }
  for (const value of Object.values(context)) {
    if (
      typeof value === 'object' &&
      value !== null &&
      value !== context.signal
    ) {
      Object.freeze(value)
    }
  }
  return Object.freeze(context)
}
