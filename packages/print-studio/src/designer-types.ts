import type { ErrorRuntime } from './components/error-fallback/core'
import type {
  HiprintConversionOptions,
  HiprintConversionResult,
} from './converters/hiprint'
import type {
  AlignMode,
  AlignOptions,
  DistributeSpacingOptions,
  SpacingDirection,
} from './core/align'
import type { DocumentNormalizationResult } from './core/document-model'
import type {
  DesignerEventMap,
  DesignerToastKind,
  TypedEventBus,
} from './core/events'
import type { Rect } from './core/geometry'
import type { RenderProgress } from './core/render/render-task'
import type { RuntimeConfigOptions } from './core/runtime-config'
import type {
  DataSource,
  ElementGroup,
  ElementNode,
  FollowBlock,
  Guide,
  PageNode,
  PageTemplate,
  PrintDocument,
  RepeatGroup,
} from './core/types'
import type { CanvasBackgroundId } from './designer/config/canvas-background'
import type {
  DesignerPluginFactory,
  LazyPlugin,
  PluginInput,
  PluginPolicy,
  PluginStatus,
} from './designer/plugins/types'
import type { PageLayoutMode, ThemeMode } from './designer/stores/types'
import type { RemoteTemplateProviderOptions } from './designer/template-library/remote-provider'
import type {
  TemplateLibraryCatalog,
  TemplateLibraryEntry,
  TemplateLibraryProvider,
} from './designer/template-library/types'
import type { DesignerMountOptions } from './designer/types'
import type {
  HtmlParseOptions,
  PdfParseOptions,
  RenderExecutionOptions,
} from './parser'
import type { RenderExecution } from './parser/render-runtime'
import type {
  BrowserOutputOptions,
  PreviewHandle,
} from './runtime/browser-output'
import type {
  DefaultPrintOptions,
  PrintTargetId,
  PrintTargetOptions,
  PrintTargetResult,
} from './runtime/print-target'
import type { RegistryOptions } from './runtime/registries'

export type {
  CanvasBackgroundId,
  DesignerMountOptions,
  PageLayoutMode,
  ThemeMode,
}

/** 设计器模式预览的选项：预览视图中附带可交互的设计器界面。 */
export interface DesignerPreviewOptions extends BrowserOutputOptions {
  /** 设计器模式预览弹窗及视图行为配置。 */
  designer?: {
    /** 本次预览的弹窗尺寸、关闭行为与拖动设置。 */
    dialog?: PreviewDialogOptions
    /** 预览视图是否直接展示注入的打印数据；缺省为 `false`。 */
    showPrintData?: boolean
    /** 预览视图的主题外观；缺省沿用当前编辑器主题。 */
    themeMode?: ThemeMode
  }
  /** 预览模式固定为 `'designer'`，以带设计器的交互视图打开预览。 */
  mode: 'designer'
}

/** 打印预览弹窗的尺寸与交互选项。 */
export interface PreviewDialogOptions {
  /** 是否允许按 Esc 关闭，默认允许。 */
  closeOnEscKeydown?: boolean
  /** 是否允许点击遮罩关闭，默认不允许。 */
  closeOnOverlayClick?: boolean
  /** 是否允许拖动弹窗，默认允许。 */
  draggable?: boolean
  /** 弹窗高度，默认 '92%'。 */
  height?: number | string
  /** 弹窗宽度，默认 '94%'。 */
  width?: number | string
}

/**
 * 打印预览的选项。
 *
 * - 未指定 `mode` 或为 `'iframe'` 时，在 iframe 中渲染纯打印输出。
 * - `mode: 'designer'` 时渲染附带设计器界面的预览，可继续编辑。
 */
export type PreviewOptions =
  | ({
      /** 仅在 `mode: 'designer'` 时可用，`'iframe'` 模式下不可传入。 */
      designer?: never
      /** 预览模式：`'iframe'`（缺省）以纯打印视图渲染。 */
      mode?: 'iframe'
    } & BrowserOutputOptions)
  | DesignerPreviewOptions

/**
 * 粘贴元素的落点策略。
 *
 * - `'cursor'`：粘贴到当前鼠标光标位置。
 * - `'in-place'`：粘贴到复制时元素的原始位置。
 * - `'same-page-position'`：粘贴到源元素在其所在页面中的相同坐标。
 * - `'viewport'`：粘贴到当前视口中心（缺省值）。
 */
export type PastePosition =
  'cursor' | 'in-place' | 'same-page-position' | 'viewport'

/** 文档持久化存储契约：由宿主提供序列化 JSON 文档的读写能力。 */
export interface DocumentStorage {
  /** 读取已持久化的文档 JSON 字符串；无数据时返回 `null`。 */
  get(): null | string
  /** 写入文档 JSON 字符串。 */
  set(document: string): void
}

/** 界面偏好（主题、视图设置等）的持久化存储契约。 */
export interface PreferenceStorage {
  /** 按键读取偏好值；无数据时返回 `null`。 */
  get(key: string): null | string
  /** 按键写入偏好值。 */
  set(key: string, value: string): void
}

/** 设计器的默认界面偏好；存储中的有效偏好优先。 */
export interface DesignerPreferences {
  /** 主题外观；缺省为 `'dark'`。 */
  themeMode?: ThemeMode
}

/**
 * 创建设计器的配置项。
 *
 * @example
 * ```ts
 * import { createDesigner } from '@printstack/print-studio'
 *
 * const designer = createDesigner({
 *   initialDocument: myDocument,
 *   onSave: async (doc) => saveToBackend(doc),
 * })
 * ```
 */
export interface DesignerOptions extends RegistryOptions, RuntimeConfigOptions {
  /** 自定义 BEM 与 TDesign 组件类名前缀；缺省为 `ps`。 */
  classPrefix?: string
  /** `document.create()` 新建文档时使用的文档工厂；缺省时使用内置空白文档。 */
  createDocument?: () => PrintDocument
  /** 集成 API 创建元素时省略 `type` 的缺省元素类型；缺省为 `'text'`。 */
  defaultElementType?: string
  /** 未读取到有效界面偏好时使用的默认值。 */
  defaultPreferences?: DesignerPreferences
  /** 宿主提供的错误运行时；缺省时使用内置的全局错误出口。 */
  errors?: ErrorRuntime
  /** 启动时加载的文档；优先于持久化存储中的文档。 */
  initialDocument?: PrintDocument
  /** `document.save()` 时调用的持久化回调。 */
  onSave?: (document: PrintDocument) => Promise<void>
  /** 是否将主题等界面偏好持久化；缺省为 `false`。 */
  persistPreferences?: boolean
  /** 宿主授予业务插件的最大权限。 */
  pluginPolicy?: PluginPolicy
  /** 界面偏好的存储实现；缺省使用本地存储。 */
  preferenceStorage?: PreferenceStorage
  /**
   * 文档自动保存的存储实现。
   *
   * - 缺省使用内置本地存储。
   * - 传 `false` 关闭文档自动保存。
   */
  storage?: DocumentStorage | false
  /** `initialDocument` 含未注册元素类型时抛出领域异常；缺省跳过这些类型并告警。 */
  strictInitialDocument?: boolean
}

/** 实体引用：直接使用 ID，或传带 `id` 字段的对象（如实体句柄）。 */
export type EntityReference =
  | {
      /** 实体的唯一标识。 */
      readonly id: string
    }
  | string

/** 创建元素的选项：缺省字段由元素定义的默认值补全。 */
export type ElementOptions = Partial<ElementNode>

/** 元素更新补丁；`id` 与 `type` 不可修改。 */
export type ElementPatch = Partial<Omit<ElementNode, 'id' | 'type'>>

/** 修改操作的通用选项。 */
export interface MutationOptions {
  /** 以临时模式修改：先不提交历史，由调用方在操作完成后调用 `history.commit()` 统一提交，适用于拖拽、连续输入等高频修改。 */
  transient?: boolean
}
/** 页面更新补丁：仅限背景、尺寸、页边距、名称与关联模板。 */
export type PagePatch = Partial<
  Pick<
    PageNode,
    'background' | 'height' | 'margins' | 'name' | 'templateId' | 'width'
  >
>
/** 创建页面的选项。 */
export type PageOptions = {
  /** 自定义新页面的唯一标识；省略时自动生成。 */
  id?: string
} & PagePatch
/** 模板页更新补丁：模板页归属固定，不可修改 `templateId`。 */
export type TemplatePagePatch = Omit<PagePatch, 'templateId'>
/** 页面模板更新补丁：仅限背景、基准模板、奇偶页、名称与双面设置。 */
export type TemplatePatch = Partial<
  Pick<
    PageTemplate,
    | 'background'
    | 'baseTemplateId'
    | 'evenPages'
    | 'facingPages'
    | 'name'
    | 'oddPages'
  >
>
/** 循环区块更新补丁；`id` 与 `pageId` 不可修改。 */
export type RepeatGroupPatch = Partial<Omit<RepeatGroup, 'id' | 'pageId'>>
/** 跟随块更新补丁：仅限间距、名称与目标循环区块。 */
export type FollowBlockPatch = Partial<
  Pick<FollowBlock, 'gap' | 'name' | 'target'>
>

/** 图层组更新补丁。 */
export type ElementGroupPatch = Partial<Pick<ElementGroup, 'name'>>

/** 只读已排版 HTML 预览的门面选项。 */
export interface PreviewHtmlOptions {
  container: HTMLElement
  dialog?: PreviewDialogOptions
  load: (signal: AbortSignal) => Promise<string>
  name: string
  onClose?: () => void
  onError?: (error: unknown, phase: 'mount' | 'preview') => void
  /** 中止预览加载并卸载窗口。 */
  signal?: AbortSignal
  themeMode?: ThemeMode
}

/** 设计器画布视图设置。 */
export interface DesignerViewSettings {
  clickToCreate: boolean
  gridSize: number
  guidesLocked: boolean
  pageLayoutMode: PageLayoutMode
  previewWithData: boolean
  showGrid: boolean
  showGuides: boolean
  showMargins: boolean
  showRulers: boolean
  snapToElements: boolean
  snapToGrid: boolean
  snapToGuides: boolean
  snapToMargins: boolean
}

/**
 * 单个实体的操作句柄，实时反映实体当前状态。
 *
 * @example
 * ```ts
 * const page = designer.page.create({ name: '第 2 页' })
 * page.update({ width: 210, height: 297 })
 * ```
 */
export interface EntityHandle<Model, Patch> {
  /** 实体当前数据的只读视图；实体已删除时为 `undefined`。 */
  readonly data: Model | undefined
  /** 实体 ID。 */
  readonly id: string
  /** 删除该实体。 */
  remove(): void
  /** 以补丁更新该实体。 */
  update(patch: Patch): void
}

/**
 * 同类实体的集合门面，按引用读写文档中的实体。
 *
 * @example
 * ```ts
 * for (const page of designer.page.list) {
 *   console.log(page.data?.name)
 * }
 * ```
 */
export interface EntityCollection<Model, Patch> {
  /** 按 ID 或句柄引用定位实体；不存在时返回 `undefined`。 */
  get(reference: EntityReference): EntityHandle<Model, Patch> | undefined
  /** 全部实体的句柄列表。 */
  readonly list: EntityHandle<Model, Patch>[]
  /** 按 ID 或句柄引用删除实体。 */
  remove(reference: EntityReference): void
  /** 按 ID 或句柄引用以补丁更新实体。 */
  update(reference: EntityReference, patch: Patch): void
}

/**
 * 页面元素的集合门面：在指定页面上创建、查询和编辑元素。
 *
 * @example
 * ```ts
 * const text = designer.page.active.elements.add({
 *   type: 'text',
 *   x: 10,
 *   y: 10,
 *   props: { content: 'Hello' },
 * })
 * ```
 */
export interface ElementsFacade extends EntityCollection<
  ElementNode,
  ElementPatch
> {
  /** 在页面上创建元素；缺省属性由元素定义补全，返回新元素句柄。 */
  add(options?: ElementOptions): EntityHandle<ElementNode, ElementPatch>
  /** 删除页面上全部元素。 */
  clear(): void
  /** 创建元素副本，返回新副本的句柄列表。 */
  duplicate(
    reference: EntityReference,
  ): (EntityHandle<ElementNode, ElementPatch> | undefined)[]
  /** 将元素移动到图层的指定显示序号位置。 */
  move(reference: EntityReference, displayIndex: number): void
  /** 修改元素名称。 */
  rename(reference: EntityReference, name: string): void
  /** 切换元素的锁定或可见状态。 */
  toggleFlag(reference: EntityReference, flag: 'locked' | 'visible'): void
  /** 以补丁更新元素几何与内容；`transient` 语义见 {@link MutationOptions}。 */
  update(
    reference: EntityReference,
    patch: ElementPatch,
    options?: MutationOptions,
  ): void
  /** 合并更新元素 `props` 属性；`transient` 语义见 {@link MutationOptions}。 */
  updateProps(
    reference: EntityReference,
    patch: Record<string, unknown>,
    options?: MutationOptions,
  ): void
}

/** 页面句柄：可继续访问页面内的元素集合。 */
export interface PageHandle extends EntityHandle<PageNode, PagePatch> {
  /** 页面内元素的集合门面。 */
  readonly elements: ElementsFacade
}

/** 模板页句柄：模板内部的页面，归属与几何跟随模板。 */
export interface TemplatePageHandle {
  /** 模板页当前数据的只读视图。 */
  readonly data: PageNode | undefined
  /** 模板页内元素的集合门面。 */
  readonly elements: ElementsFacade
  /** 模板页 ID。 */
  readonly id: string
  /** 以补丁更新模板页。 */
  update(patch: TemplatePagePatch): void
}

/** 页面模板句柄：可编辑模板自身与内部页面。 */
export interface TemplateHandle extends EntityHandle<
  PageTemplate,
  TemplatePatch
> {
  /** 偶数页模板页；未启用双面模板时为 `undefined`。 */
  readonly evenPage: TemplatePageHandle | undefined
  /** 主页（奇数页）模板页。 */
  readonly page: TemplatePageHandle
}

/** HTML 导出结果。 */
export interface HtmlResult {
  /** 本次渲染的执行信息（耗时、资源等）。 */
  execution: RenderExecution
  /** 生成的 HTML 文本。 */
  html: string
  /** 渲染过程中的告警，如缺失字体或数据绑定失败。 */
  warnings: string[]
}

/** PDF 导出结果。 */
export interface PdfResult {
  /** 生成的 PDF 二进制内容。 */
  blob: Blob
  /** 本次渲染的执行信息。 */
  execution: RenderExecution
  /** 渲染过程中的告警。 */
  warnings: string[]
}

/**
 * 设计器核心状态的只读快照，用于与外部系统同步状态。
 */
export interface DesignerSnapshot {
  /** 当前活动页面 ID。 */
  readonly activePageId: string | undefined
  /** 是否可以重做。 */
  readonly canRedo: boolean
  /** 是否可以撤销。 */
  readonly canUndo: boolean
  /** 文档是否存在未保存的修改。 */
  readonly dirty: boolean
  /** 当前选中元素 ID 列表。 */
  readonly selectionIds: readonly string[]
  /** 当前直接选中的元素和组键。 */
  readonly selectionTargetIds: readonly string[]
}

/**
 * 设计器集成门面：以编程方式访问文档、元素、历史、导出与插件能力。
 *
 * 通过 {@link createDesigner} 创建；可视化界面经 `mount()` 挂载。
 *
 * @example
 * ```ts
 * const designer = createDesigner()
 * await designer.mount({ container })
 * designer.page.active.elements.add({ type: 'text', props: { content: 'Hello' } })
 * const { html } = await designer.toHTML()
 * ```
 */
export interface Designer {
  /** 数据源集合：声明模板级数据结构，`key` 对应打印输入的顶层键。 */
  readonly dataSource: {
    /** 按 ID 或 `key` 定位数据源；不存在时返回 `undefined`。 */
    get(reference: string | { key: string }): DataSource | undefined
    /** 根据当前文档的数据源生成可渲染的示例输入。 */
    getSampleInput(): Record<string, unknown>
    /** 根据示例值推断数据源根类型与字段结构。 */
    infer(value: unknown): Pick<DataSource, 'schema' | 'type'>
    /** 全部数据源列表。 */
    readonly list: DataSource[]
    /** 按 ID 或 `key` 删除数据源。 */
    remove(reference: string | { key: string }): void
    /** 新增或按 `key` 覆盖数据源；`originalKey` 用于改键时清理旧键的绑定。 */
    upsert(source: DataSource, originalKey?: string): void
  }
  /** 销毁设计器：释放视图、插件与监听等全部资源。 */
  dispose(): void
  /** 文档域：加载、保存与查询当前文档。 */
  readonly document: {
    /** 转换 hiprint 模板，返回转换告警及本实例跳过的元素类型。 */
    convertHiprint(
      raw: unknown,
      options?: HiprintConversionOptions,
    ): DocumentNormalizationResult & HiprintConversionResult
    /** 新建文档替换当前文档。 */
    create(): void
    /** 当前文档快照，不包含尚未确认的预览修改。 */
    readonly data: PrintDocument
    /** 文档是否存在未保存的修改。 */
    readonly dirty: boolean
    /** 读取当前持久化语义下的文档快照。 */
    getPersistent(): PrintDocument
    /** 加载文档对象替换当前文档。 */
    load(document: PrintDocument): void
    /** 解析 JSON 字符串并加载替换当前文档。 */
    loadJson(json: string): void
    /** 解析并规范化外部文档，不替换当前文档。 */
    normalize(raw: unknown): DocumentNormalizationResult
    /** 修改文档名称。 */
    rename(name: string): void
    /** 保存文档：调用 `onSave` 回调并清除脏标记。 */
    save(): Promise<void>
    /** 暂停自动持久化，返回恢复持久化的函数。 */
    suspendPersistence(): () => void
  }
  /** 编辑域：对当前选区执行复制、粘贴、对齐、分布等编辑命令。 */
  readonly edit: {
    /** 将选中元素按指定边缘或中心对齐；单选相对页面，多选相对选区。 */
    align(mode: AlignMode, options?: AlignOptions): void
    /** 复制选中元素到剪贴板。 */
    copy(): void
    /** 剪切选中元素到剪贴板。 */
    cut(): void
    /** 删除选中元素。 */
    delete(): void
    /** 在选区内按指定方式分布元素。 */
    distribute(mode: AlignMode, options?: AlignOptions): void
    /** 按水平或垂直方向均匀分布元素间距。 */
    distributeSpacing(
      direction: SpacingDirection,
      options?: DistributeSpacingOptions,
    ): void
    /** 在原位创建选中元素的副本。 */
    duplicate(): void
    /** 按位移量（mm）微调选中元素位置。 */
    nudge(dx: number, dy: number): void
    /** 粘贴剪贴板内容；落点策略见 {@link PastePosition}，缺省 `'viewport'`。 */
    paste(position?: PastePosition): void
    /** 按偏移量调整选中元素的叠放次序。 */
    reorder(offset: number): void
    /** 将选中元素移到图层最前或最后。 */
    sendTo(edge: 'back' | 'front'): void
  }
  /** 图层组域：管理元素分组及其成员。 */
  readonly elementGroup: EntityCollection<ElementGroup, ElementGroupPatch> & {
    create(
      elements?: EntityReference[],
      name?: string,
    ): EntityHandle<ElementGroup, ElementGroupPatch> | undefined
    getByPage(
      page: EntityReference,
    ): EntityHandle<ElementGroup, ElementGroupPatch>[]
    getMembers(reference: EntityReference): ElementNode[]
    remove(reference: EntityReference, deleteElements?: boolean): void
    rename(reference: EntityReference, name: string): void
    selectMembers(reference: EntityReference): void
    toggleCollapsed(reference: EntityReference): void
    toggleFlag(reference: EntityReference, flag: 'locked' | 'visible'): void
    ungroup(reference: EntityReference): void
  }
  /** 错误运行时：宿主可捕获、上报集成过程中产生的错误。 */
  readonly errors: ErrorRuntime
  /** 事件订阅入口；返回的解绑函数需在宿主侧自行清理。 */
  readonly events: Pick<TypedEventBus<DesignerEventMap>, 'on'>
  /** 导出域：将当前文档导出为不同格式。 */
  readonly export: {
    /** 导出 HTML；`toHTML` 的别名。 */
    html(input?: Record<string, unknown>): Promise<HtmlResult>
    /** 导出文档 JSON 字符串。 */
    json(): string
    /** 导出 PDF；`toPDF` 的别名。 */
    pdf(input?: Record<string, unknown>): Promise<PdfResult>
  }
  /** 跟随块集合：绑定到循环区块、随其展开排布的元素组。 */
  readonly followBlock: EntityCollection<FollowBlock, FollowBlockPatch> & {
    addMembers(
      reference: EntityReference,
      elementIds: EntityReference[],
    ): boolean
    /** 创建跟随块；需指定成员元素、所属页面与目标循环区块。 */
    create(
      options: Partial<Pick<FollowBlock, 'gap' | 'id' | 'name'>> &
        Pick<FollowBlock, 'elementIds' | 'pageId' | 'target'>,
    ): EntityHandle<FollowBlock, FollowBlockPatch> | undefined
    getByElements(
      elements: EntityReference[],
    ): EntityHandle<FollowBlock, FollowBlockPatch>[]
    getByPage(
      page: EntityReference,
    ): EntityHandle<FollowBlock, FollowBlockPatch>[]
    removeMembers(elementIds: EntityReference[]): void
  }
  /** 参考线域：编辑页面或页面模板中的辅助线。 */
  readonly guide: {
    add(
      page: EntityReference,
      orientation: Guide['orientation'],
      position: number,
      options?: MutationOptions,
    ): Guide | undefined
    /** 未指定页面时清除当前编辑范围的参考线。 */
    clear(page?: EntityReference): void
    get(page: EntityReference, guide: EntityReference): Guide | undefined
    list(page: EntityReference): Guide[]
    move(
      page: EntityReference,
      guide: EntityReference,
      position: number,
      options?: MutationOptions,
    ): void
    remove(
      page: EntityReference,
      guide: EntityReference,
      options?: MutationOptions,
    ): void
  }
  /** 历史域：撤销、重做与临时修改的统一提交。 */
  readonly history: {
    /** 是否可以重做。 */
    readonly canRedo: boolean
    /** 是否可以撤销。 */
    readonly canUndo: boolean
    /** 将 `transient` 临时修改统一提交为一条历史记录。 */
    commit(): void
    /** 重做。 */
    redo(): void
    /** 撤销。 */
    undo(): void
  }
  /** 把可视化设计器挂载到容器；resolve 即界面与插件就绪。一个工作区同时只挂载一个设计器。 */
  mount(options: DesignerMountOptions): Promise<void>
  /** 页面域：创建、删除与切换页面，访问页面元素。 */
  readonly page: {
    /** 当前活动页面的句柄。 */
    readonly active: PageHandle
    /** 创建页面并设为活动页。 */
    create(options?: PageOptions): PageHandle
    /** 复制页面，返回新页面句柄；原页面不存在时返回 `undefined`。 */
    duplicate(reference: EntityReference): PageHandle | undefined
    /** 按 ID 或句柄引用定位页面；不存在时返回 `undefined`。 */
    get(reference: EntityReference): PageHandle | undefined
    /** 全部页面句柄列表，按文档顺序排列。 */
    readonly list: PageHandle[]
    /** 设置画板在画布全局空间的位置；传 null 恢复自动布局。 */
    move(
      reference: EntityReference,
      position: null | { x: number; y: number },
    ): void
    /** 读取当前语言下的内置纸张预设。 */
    readonly presets: { height: number; label: string; width: number }[]
    /** 按 ID 或句柄引用删除页面。 */
    remove(reference: EntityReference): void
    /** 将指定页面设为活动页。 */
    setActive(reference: EntityReference): void
    /** 按 ID 或句柄引用以补丁更新页面。 */
    update(reference: EntityReference, patch: PagePatch): void
  }
  /** 插件管理：安装、启停、卸载业务插件。 */
  readonly plugins: {
    /** 停用、卸载或重新启用已安装的插件。 */
    disable(id: string): boolean
    dispose(id: string): boolean
    enable(id: string): Promise<void> | void
    /** 查询并列举已安装的插件。 */
    has(id: string): boolean
    /** 登记带清单的业务插件，不立即启用。 */
    install(plugin: LazyPlugin | PluginInput): string
    list(): string[]
    /** 加载并启用懒加载插件。 */
    load(plugin: LazyPlugin): Promise<void>
    status(id: string): 'missing' | PluginStatus
    /** 卸载插件，等价于 dispose。 */
    uninstall(id: string): boolean
    /** 安装并启用业务插件。 */
    use: Designer['use']
  }
  /** 打开打印预览：注入打印数据，返回可关闭的预览句柄。 */
  preview(
    input?: Record<string, unknown>,
    options?: PreviewOptions,
  ): Promise<PreviewHandle>
  /** 挂载已排版 HTML 的只读预览，返回卸载函数。 */
  previewHtml(options: PreviewHtmlOptions): () => void
  /** 调用指定的打印目标并返回其结果。 */
  print<T extends PrintTargetId>(
    input: Record<string, unknown> | undefined,
    options: NoInfer<PrintTargetOptions<T>> & { target: T },
  ): Promise<PrintTargetResult<T>>
  /** 调用实例默认打印目标；无默认目标时调起浏览器打印并返回告警。 */
  print(
    input?: Record<string, unknown>,
    options?: DefaultPrintOptions,
  ): Promise<unknown>
  /** 当前渲染任务状态与控制。 */
  readonly rendering: {
    readonly active: boolean
    cancel(): void
    readonly pausable: boolean
    pause(): void
    readonly paused: boolean
    readonly progress: RenderProgress
    resume(): void
  }
  /** 循环区块集合：绑定数组数据并在页面内重复排布的元素组。 */
  readonly repeatGroup: EntityCollection<RepeatGroup, RepeatGroupPatch> & {
    applyToSelection(
      options: Partial<Omit<RepeatGroup, 'elementIds' | 'pageId'>> &
        Pick<RepeatGroup, 'elementIds' | 'pageId'>,
    ): EntityHandle<RepeatGroup, RepeatGroupPatch> | undefined
    /** 创建循环区块；需指定成员元素与所属页面。 */
    create(
      options: Partial<Omit<RepeatGroup, 'elementIds' | 'pageId'>> &
        Pick<RepeatGroup, 'elementIds' | 'pageId'>,
    ): EntityHandle<RepeatGroup, RepeatGroupPatch> | undefined
    getByPage(
      page: EntityReference,
    ): EntityHandle<RepeatGroup, RepeatGroupPatch>[]
    getMembers(reference: EntityReference): ElementNode[]
    /** 删除循环区块；`deleteElements` 决定是否同时删除成员元素。 */
    remove(reference: EntityReference, deleteElements?: boolean): void
  }
  /** 选区域：查询与设置当前选中元素。 */
  readonly selection: {
    /** 全选当前页面元素。 */
    all(): void
    /** 当前选区包围盒。 */
    readonly bounds: null | Rect
    /** 清空选区。 */
    clear(): void
    /** 当前选中元素 ID 列表。 */
    readonly ids: string[]
    /** 当前对齐关键对象 ID。 */
    readonly keyId: null | string
    /** 当前选中元素的快照副本。 */
    readonly nodes: ElementNode[]
    /** 当前选区主元素。 */
    readonly primary: ElementNode | null
    /** 当前选中的参考线 ID。 */
    readonly selectedGuideId: null | string
    /** 选择或清除参考线。 */
    selectGuide(reference?: EntityReference): void
    /** 按 ID 或句柄引用设置选区。 */
    set(references: EntityReference[]): void
    /** 设置或清除对齐关键对象。 */
    setKey(reference?: EntityReference): void
    /** 按对象键选中当前容器内的元素或组。 */
    setTargets(ids: string[]): void
    /** 直接选中的对象键；组使用 `elementGroup:<id>`、`followBlock:<id>` 或 `repeatGroup:<id>`。 */
    readonly targetIds: string[]
  }
  /** 状态域：以快照 + 订阅方式与外部状态系统同步。 */
  readonly state: {
    /** 读取当前状态快照。 */
    getSnapshot(): DesignerSnapshot
    /** 订阅状态变化；返回取消订阅函数。 */
    subscribe(listener: () => void): () => void
  }
  /** 模板域：维护页面模板并将其应用到普通页面。 */
  readonly template: {
    /** 将模板内容应用到指定页面。 */
    apply(reference: EntityReference, pages: EntityReference[]): void
    /** 创建空模板。 */
    create(options?: Partial<Pick<PageTemplate, 'id' | 'name'>>): TemplateHandle
    /** 将指定普通页面（缺省为活动页）复制为页面模板。 */
    createFromPage(page?: EntityReference): TemplateHandle | undefined
    /** 解除页面与模板的关联。 */
    detach(reference: EntityReference): void
    /** 当前编辑中的模板。 */
    readonly editing: TemplateHandle | undefined
    /** 模板编辑范围中当前活动的模板页。 */
    readonly editingPage: TemplatePageHandle | undefined
    /** 获取普通页面的生效背景。 */
    effectiveBackground(page: EntityReference): string | undefined
    /** 进入指定模板的编辑范围。 */
    enterEdit(reference: EntityReference): void
    /** 退出模板编辑范围。 */
    exitEdit(): void
    /** 按 ID 或句柄引用定位模板；不存在时返回 `undefined`。 */
    get(reference: EntityReference): TemplateHandle | undefined
    /** 导入外部模板对象。 */
    import(source: PageTemplate): TemplateHandle
    /** 全部模板句柄列表。 */
    readonly list: TemplateHandle[]
    /** 按 ID 或句柄引用删除模板。 */
    remove(reference: EntityReference): void
    /** 解析页面当前实际生效的模板。 */
    resolveFor(
      page: EntityReference,
      pageNumber?: number,
    ): PageTemplate | undefined
    /** 切换模板编辑范围内的活动页。 */
    setEditingPage(page: EntityReference): void
    /** 按 ID 或句柄引用以补丁更新模板。 */
    update(reference: EntityReference, patch: TemplatePatch): void
    /** 统计直接使用该模板的普通页面数。 */
    usageCount(template: EntityReference): number
  }
  /** 模板库域：访问和管理外部模板来源。 */
  readonly templateLibrary: {
    apply(entry: TemplateLibraryEntry): Promise<void>
    collect(): Promise<TemplateLibraryCatalog>
    create(providerId: string, document?: PrintDocument): Promise<void>
    get(providerId: string): TemplateLibraryProvider | undefined
    list(): TemplateLibraryProvider[]
    load(entry: TemplateLibraryEntry): Promise<PrintDocument>
    load(providerId: string, entryId: string): Promise<PrintDocument>
    register(provider: TemplateLibraryProvider): () => void
    registerRemote(options: RemoteTemplateProviderOptions): () => void
    remove(entry: TemplateLibraryEntry): Promise<void>
    update(entry: TemplateLibraryEntry, document?: PrintDocument): Promise<void>
  }
  /**
   * 在已挂载的设计器视图中显示一条自动消失的提示。
   *
   * @param text - 提示文本。
   * @param kind - 提示类型，默认为 `info`。
   * @example
   * ```ts
   * studio.toast('模板已保存', 'success')
   * ```
   */
  toast(text: string, kind?: DesignerToastKind): void
  /** 将当前文档渲染为 HTML；`input` 为注入的打印数据。 */
  toHTML(
    input?: Record<string, unknown>,
    options?: HtmlParseOptions,
    execution?: RenderExecutionOptions,
  ): Promise<HtmlResult>
  /** 将当前文档渲染为 PDF；`input` 为注入的打印数据。 */
  toPDF(
    input?: Record<string, unknown>,
    options?: PdfParseOptions,
    execution?: RenderExecutionOptions,
  ): Promise<PdfResult>
  /** 移除已挂载的设计器视图，工作区与文档保留；可重复调用。 */
  unmount(): void
  /** 安装业务插件。 */
  readonly use: {
    (plugin: PluginInput): Promise<void> | void
    <Options>(
      factory: DesignerPluginFactory<Options>,
      options?: Options,
    ): Promise<void> | void
  }
  /** 画布视图状态与控制。 */
  readonly view: {
    readonly activeTool: string
    readonly canvasBackground: string
    readonly canvasBackgroundPreset: CanvasBackgroundId
    centerPages(page?: EntityReference): void
    fit(): void
    setCanvasBackground(preset: CanvasBackgroundId, customColor?: string): void
    readonly settings: DesignerViewSettings
    setTool(tool: string): void
    setZoom(value: number): void
    updateSettings(patch: Partial<DesignerViewSettings>): void
    readonly zoom: number
    zoomActual(): void
  }
}
