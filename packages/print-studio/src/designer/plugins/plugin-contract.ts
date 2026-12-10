import type { ErrorRuntime } from '../../components/error-fallback/core'
import type { DocumentNormalizationResult } from '../../core/document-model'
import type { ElementDefinition } from '../../core/element-registry'
import type {
  DesignerEventMap,
  DesignerToastKind,
  TypedEventBus,
} from '../../core/events'
import type { ElementNode, PageNode, PrintDocument } from '../../core/types'
import type { PreferenceStorage } from '../../designer-types'
import type { PluginLocale } from '../../locales/plugin-locales'
import type { CommandDefinition } from '../commands/command-definition'
import type { CanvasElementEdit } from '../interactions/canvas-element-edit'
import type { TemplateLibraryProvider } from '../template-library/types'
import type { ExtensionContribution } from './extension-contract'
import type { PluginDisposer } from './types'

/** 权限受控的画布能力，不接受组件或 VNode。 */
export interface PluginCanvas {
  activate(pageId: string): void
  readonly activeTool: string
  add(type: string, patch: Partial<ElementNode>, pageId: string): void
  beginEdit(id: string): CanvasElementEdit | undefined
  getToolProps(type: string): Record<string, unknown>
  readonly pages: PageNode[]
  readonly panning: boolean
  readonly previewing: boolean
  readonly pxPerMm: number
  registerElement(
    definition: ElementDefinition,
    options?: { replace?: boolean },
  ): PluginDisposer
  registerElementTool(type: string): PluginDisposer
  readonly selection: ElementNode[]
  setTool(id: string): void
  surface(pageId: string, root?: HTMLElement): HTMLElement | undefined
}

/** 插件命令定义：与宿主命令一致，`run` 首参接收 {@link PluginContext}。 */
export type PluginCommand = CommandDefinition<PluginContext>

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
    normalize(document: PrintDocument): DocumentNormalizationResult
    /** 暂停文档自动保存，返回恢复函数。 */
    suspendPersistence(): PluginDisposer
  }
  /** 异常统一汇入。 */
  readonly errors: Pick<ErrorRuntime, 'capture'>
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
    /** 执行一个可取消的外部渲染任务。 */
    runExternal<Result>(
      task: (signal: AbortSignal) => Promise<Result>,
    ): Promise<Result>
  }
  /** 插件作用域中止信号：插件停用或卸载时中止，异步任务应监听。 */
  readonly signal: AbortSignal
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
    /** 标记导出对话框已完成。 */
    completeExportDialog(): void
    /** 导出对话框是否处于打开状态。 */
    readonly exportDialog: boolean
    /** 关闭导出对话框。 */
    finishExportDialog(): void
    /** 打开指定格式的导出对话框。 */
    openExportDialog(format: 'html' | 'pdf'): void
    /** 展示通知。 */
    toast(text: string, kind?: DesignerToastKind): void
  }
}
