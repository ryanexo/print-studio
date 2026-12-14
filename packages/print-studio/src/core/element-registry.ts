import type { PDFDocument, PDFPage } from 'pdf-lib'
/**
 * 元素注册中心 —— 整个组件最核心的扩展点。
 *
 * 一种"元素"（文本、矩形、条码……）由一份 ElementDefinition 完整描述：
 *  - 设计器侧：默认尺寸、工具栏信息、属性面板 Schema
 *  - 解析器侧：toHtml / toPdf 两个序列化钩子
 *
 * 设计器的工具栏、属性面板，以及 HTML / PDF 解析器全部由注册表
 * 驱动：注册新定义即可获得全部能力，删除定义即从整个系统消失。
 */

import type { DataContext, WarningCollector } from './data-context'
import type { Point, Rect } from './geometry'
import type { PageLayout } from './page-layout'
import type { RenderResources } from './render/fonts'
import type { PdfDraw } from './render/pdf-draw'
import type {
  ElementNode,
  InspectorField,
  InspectorSection,
  PageNode,
  PrintDocument,
} from './types'

import { trans } from '../locales/runtime'
import { rectContainsPoint, rotatedAabb } from './geometry'
import { elementFailureWarning } from './render/element-warning'
import { drainRenderSteps } from './render/render-task'
import { renderUnit } from './render/render-unit'

/** HTML 输出上下文：元素定义的 `toHtml` 钩子接收的渲染信息。 */
export interface HtmlElementContext {
  /** 当前文档 */
  document: PrintDocument
  /** 待输出的元素节点 */
  node: ElementNode
  /** 输出过程中的告警回调 */
  onWarning?: (message: string) => void
  /** 元素所在页面 */
  page: PageNode
  /** 归一化后的元素属性 */
  props: Record<string, unknown>
}

/** PDF 输出上下文：元素定义的 `toPdf` 钩子接收的绘制信息。 */
export interface PdfElementContext {
  /** 当前文档 */
  document: PrintDocument
  /** PDF 绘制助手（颜色 / 文本 / 图片等） */
  draw: PdfDraw
  /** 单张图片加载与解码的等待上限（毫秒）。 */
  imageLoadTimeoutMs?: number
  /** 待输出的元素节点 */
  node: ElementNode
  /** 输出告警回调 */
  onWarning?: (message: string) => void
  /** 元素所在页面 */
  page: PageNode
  /** pdf-lib 文档实例。 */
  pdf: PDFDocument
  /** pdf-lib 页面实例，原点位于页面左下角，单位为 pt。 */
  pdfPage: PDFPage
  /** 归一化后的元素属性 */
  props: Record<string, unknown>
  /** 取消渲染的信号 */
  signal?: AbortSignal
}

/** 内容溢出检测上下文：文档展开前判断元素是否产生延续内容。 */
export interface ElementOverflowContext {
  /** 已解析数据绑定后的元素节点 */
  node: ElementNode
  /** 页面布局（可用内容区域） */
  page: PageLayout
  /** 告警收集器 */
  warnings: WarningCollector
}

/** 溢出处理结果：本页输出的节点与延续内容请求。 */
export interface ElementOverflowResult {
  /** 延续内容请求：由指定模板页上的目标元素承接剩余内容 */
  continuation: {
    /** 承接延续内容的模板页元素 id */
    elementId: string
    /** 把承接元素准备为延续内容的函数（如切片后的 rows） */
    prepare: (target: ElementNode) => ElementNode
    /** 提供延续页内容的页面模板 id */
    templateId: string
  }
  /** 本页输出的元素节点（如截断后的表格） */
  node: ElementNode
}

/** 元素最小尺寸计算上下文。 */
export interface ElementMinSizeContext {
  /** 待计算最小尺寸的元素节点。 */
  node: ElementNode
  /** 归一化后的元素属性。 */
  props: Record<string, unknown>
}

/** 内容自适应尺寸上下文：声明 `measureSize` 的元素在属性变化后按内容修正节点尺寸。 */
export interface ElementMeasureContext {
  /** 测量模式：`'design'` 保留用户尺寸，`'preview'` 测量示例数据，`'render'` 使用解析后的实际内容尺寸。 */
  mode?: 'design' | 'preview' | 'render'
  /** 待测量的元素节点。 */
  node: ElementNode
  /** 归一化后的元素属性。 */
  props: Record<string, unknown>
}

/** 打印跨页上下文：文档展开时对声明 `paginate` 的元素按可用页高切块。 */
export interface ElementPaginateContext {
  /** 为 `true` 时，每个分页片段都受设计高度限制，例如复用附页承接布局。 */
  constrainToDesignHeight?: boolean
  /** 按切块序号获取对应延续页的页面布局；省略时所有切块沿用 `page`。 */
  getPage?: (chunkIndex: number) => PageLayout
  /** 待分页的元素节点。 */
  node: ElementNode
  /** 当前所在页面的布局信息（含尺寸与可用内容区）。 */
  page: PageLayout
  /** 归一化后的元素属性。 */
  props: Record<string, unknown>
  /** 分页过程中的告警收集器。 */
  warnings: WarningCollector
}

/** 分页切块：`paginate` 返回的单块内容，展开时逐块生成延续页。 */
export interface ElementPaginateChunk {
  /** 该块高度（mm），展开时写回节点 height */
  height: number
  /** 该块的属性片段（如切片后的 rows），展开时写回节点 props */
  props: Record<string, unknown>
  /** 该块在延续页上的起始 y（mm）；缺省沿用元素原 y */
  y?: number
}

/**
 * 分页能力的返回值。
 *
 * - 块列表：按块切片继续输出。
 * - `null`：不分页。
 * - `undefined`：未声明分页能力。
 * - {@link SKIP_ELEMENT}：跳过该元素。
 */
export type ElementPaginateResult =
  ElementPaginateChunk[] | null | typeof SKIP_ELEMENT | undefined

/** 分页能力失败时的通用降级标记：跳过该元素，其余元素继续输出。 */
export const SKIP_ELEMENT = Symbol('skip-element')

/**
 * 点驱动图形能力（线 / 钢笔路径……）：声明后元素的几何真身是 node.points
 * （页面坐标顶点序列），x/y/width/height 派生为点集包围盒，rotation 恒为 0。
 * 设计器据此切换交互形态：创建工具走「起点 → 终点」、选择框显示顶点手柄、
 * 命中测试按图形本体而非包围盒。
 */
export interface PointBasedCapability {
  /** 由起点 / 终点生成初始点集（页面坐标 mm）；start === end 表示单击创建 */
  createPoints: (start: Point, end: Point) => Point[]
  /**
   * 图形本体的命中测试（页面坐标 mm）：框选 / 点击选区判断使用。
   * 缺省退化为点是否落在节点包围盒内。
   */
  hitTest?: (ctx: {
    node: ElementNode
    point: Point
    points: Point[]
  }) => boolean
}

/** 画布内联编辑能力：双击元素时在画布上直接编辑文本。 */
export interface InlineEditCapability {
  /** 该节点是否允许进入内联编辑；缺省允许 */
  enabled?: (node: ElementNode) => boolean
  /** 读取待编辑文本 */
  read: (node: ElementNode) => string
  /** 编辑框样式，按 pxPerMm（每毫米 CSS 像素数）换算尺寸 */
  style?: (node: ElementNode, pxPerMm: number) => Record<string, string>
  /** 是否使用变量文本编辑器（支持插入变量与格式化） */
  variableText?: boolean
  /** 把编辑后的文本写回元素，返回元素补丁 */
  write: (node: ElementNode, value: string) => Partial<ElementNode>
}

/** 文件拖放能力：把外部文件拖入画布时创建该类型元素。 */
export interface FileDropCapability {
  /** 是否接受拖入的文件 */
  accepts: (file: File) => boolean
  /** 由拖入文件生成元素补丁 */
  create: (context: {
    file: File
    imageLoadTimeoutMs?: number
    page: PageNode
    point: Point
  }) => Partial<ElementNode> | Promise<Partial<ElementNode>>
}

/**
 * 元素定义：描述一种打印元素的属性结构、设计器交互能力与 HTML / PDF 输出能力。
 *
 * 通过 {@link defineElement} 声明并注册到 {@link ElementRegistry} 后，
 * 工具栏、属性面板、画布渲染及解析器将统一接管该类型元素。
 */
export interface ElementDefinition {
  /** 固定宽高比（宽 / 高）；声明后调整尺寸按该比例约束。 */
  aspectRatio?: number
  /** 当前实例是否启用分页；用于流式布局识别，缺省随 `paginate` 能力启用。 */
  canPaginate?: (node: ElementNode) => boolean
  /** 是否允许用户主动重置自动尺寸。 */
  canResetAutoSize?: (node: ElementNode) => boolean
  /** 创建实例时的类型专属默认属性。 */
  createProps: () => Record<string, unknown>
  /** 拖拽或点击创建时的默认尺寸（mm）。 */
  defaultSize: {
    /** 默认高度（mm）。 */
    height: number
    /** 默认宽度（mm）。 */
    width: number
  }
  /**
   * 已绑定元素可由预览分页接管内容测量。只有元素不会生成溢出续排时才可返回 true；
   * 循环、跟随和续排页中的元素仍使用正常测量。
   */
  deferPreviewMeasure?: (node: ElementNode) => boolean
  /** 文件拖放创建能力，见 {@link FileDropCapability}。 */
  fileDrop?: FileDropCapability
  /** 页面毫米坐标中的排版包围盒；未声明或返回 `undefined` 时使用旋转后的节点矩形。 */
  getLayoutBounds?: (node: ElementNode) => Rect | undefined
  /**
   * 元素的固有最小尺寸（mm）：画布缩放手柄与多选整体缩放的下限。
   * 未提供时使用全局默认最小值。
   */
  getMinSize?: (ctx: ElementMinSizeContext) => { height: number; width: number }
  /** 声明渲染所需资源（字体、图片等），输出前统一收集。 */
  getResources?: (ctx: ElementMeasureContext) => RenderResources
  /** 图标名称，对应设计器内置图标表。 */
  icon: string
  /** 画布双击内联编辑能力（文本类元素）。 */
  inlineEditable?: InlineEditCapability
  /** 属性面板与元素设置弹窗的字段分区 Schema。 */
  inspectorSections: InspectorSection[]
  /** 元素显示名称（用于工具栏、图层面板与属性面板）。 */
  label: string
  /**
   * 内容自适应尺寸：创建元素、属性更新与文档展开（绑定求值后）按返回值修正节点宽高。
   * 返回空对象表示保持当前尺寸。
   */
  measureSize?: (
    ctx: ElementMeasureContext,
  ) => Partial<Pick<ElementNode, 'height' | 'width'>>
  /** 属性归一化钩子：反序列化与创建实例时幂等调用，补全默认值并校验配置。 */
  normalizeProps?: (props: Record<string, unknown>) => Record<string, unknown>
  /** 工具栏排序权重，数值越小越靠前。 */
  order: number
  /**
   * 内容溢出延续处理：判断当前页剩余空间不足时，将超出内容转交至页面模板中的承接元素。
   * 返回 `null` 表示未溢出或按常规分页处理。
   */
  overflow?: (ctx: ElementOverflowContext) => ElementOverflowResult | null
  /** 声明元素托管的页面模板扩展资源，供复制、删除与属性面板同步生命周期。 */
  pageExtensions?: {
    /** 复制或迁移元素时，将内部引用重绑定到新的页面模板与目标元素 ID。 */
    rebind: (
      node: ElementNode,
      purpose: string,
      templateId: string,
      elementId: string,
    ) => void
    /** 文档变更或加载后校准托管模板与元素间的一致性。 */
    reconcile?: (document: PrintDocument, node: ElementNode) => void
    /** 返回当前元素引用的全部页面模板扩展资源列表。 */
    references: (
      node: ElementNode,
    ) => { elementId: string; purpose: string; templateId: string }[]
    /** 由源元素派生或同步承接目标元素的展示状态。 */
    resolveTarget?: (
      source: ElementNode,
      target: ElementNode,
      purpose: string,
    ) => ElementNode
    /** 返回在模板编辑模式下展示给承接目标元素的专属属性面板字段。 */
    targetInspectorFields?: (purpose: string) => InspectorField[]
  }
  /**
   * 打印跨页能力：文档展开阶段按可用页高把元素切成多块，块 0 留在原页，
   * 其余块生成延续页，跨页公共内容由页面模板提供。返回 `null` 表示不分页。
   */
  paginate?: (ctx: ElementPaginateContext) => ElementPaginateChunk[] | null
  /** 为浏览器预览提供可让步的分页步骤；未声明时沿用同步分页。 */
  paginatePreview?: (
    ctx: ElementPaginateContext,
  ) => Generator<void, ElementPaginateChunk[] | null>
  /** 点驱动能力（见 {@link PointBasedCapability}）；未声明时元素为定界框几何。 */
  pointBased?: PointBasedCapability
  /** 设计时静态预览中跳过文档变量解析的 `props` 键名列表。 */
  previewExpressionKeys?: readonly string[]
  /** 分页失败后尝试一次专属恢复；未声明或恢复失败时跳过该元素。 */
  recoverPagination?: (
    ctx: ElementPaginateContext,
    error: unknown,
  ) => ElementPaginateChunk[] | null
  /**
   * 元素专属结构化绑定：求值绑定并返回最终 `props`；`skipKeys` 交给通用
   * 表达式解析跳过，避免对已生成的数据重复求值。
   */
  resolveBindings?: (ctx: {
    context: DataContext
    node: ElementNode
    warnings: WarningCollector
  }) => { props: Record<string, unknown>; skipKeys?: ReadonlySet<string> }
  /** 独立画布预览属性；声明后跳过数据绑定和表达式求值。 */
  resolvePreviewProps?: (ctx: ElementMinSizeContext) => Record<string, unknown>
  /** 元素设置弹窗配置。 */
  settingsDialog?: {
    /** 自定义「基础」设置页的 Tab 标题。 */
    basicTab?: string
    /** 声明后使用单级卡片导航，顺序由元素定义提供。 */
    groups?: readonly { icon: string; id: string; label: string }[]
    /** 弹窗布局模式：`'workspace'` 以宽幅工作区形态打开。 */
    layout: 'workspace'
    /** 工作区的专属预览；复用输出布局，可附带结构视图信息。 */
    preview?: (ctx: HtmlElementContext, mode: 'sample' | 'wireframe') => string
    /** 恢复默认设置时生成的补丁，不替换节点或文档。 */
    reset?: (
      node: ElementNode,
      defaults: Record<string, unknown>,
    ) => Partial<ElementNode>
    /** 按需调整工作区字段；不影响属性侧栏和批量设置。 */
    sections?: (sections: InspectorSection[]) => InspectorSection[]
  }
  /** 主工具快捷键（无修饰键的单键标识）。 */
  shortcut?: string
  /** 未旋转的元素在单选底边自由缩放时，提供阈值内的吸附目标高度（mm）。 */
  snapResizeHeight?: (ctx: {
    height: number
    node: ElementNode
    page: PageNode
    threshold: number
    width: number
  }) => number | undefined
  /**
   * 输出该元素的 HTML 片段（元素内部内容，不含定位外壳）。
   */
  toHtml: (ctx: HtmlElementContext) => string
  /** 为 `false` 时只注册元素，不在工具栏生成画布创建工具。 */
  toolEnabled?: boolean
  /** 工具提示栏针对该元素的操作提示文案。 */
  toolHints?: {
    /** 选中该元素创建工具时的操作提示。 */
    create?: string
    /** 在画布上选中该元素编辑时的操作提示。 */
    edit?: string
  }
  /** 工具选项栏快捷字段，按 `key` 顺序复用 `inspectorSections` 中的字段。 */
  toolOptions?: readonly string[]
  /** 按未旋转坐标绘制元素到 PDF 页面；解析器统一应用旋转变换。 */
  toPdf: (ctx: PdfElementContext) => Promise<void> | void
  /** 覆盖属性面板「变换」区块的字段；缺省使用通用变换字段。 */
  transformFields?: InspectorField[]
  /** 全局唯一元素类型标识。 */
  type: string
  /** 选择框复用未旋转的排版边界；边界须随节点矩形在各局部轴上同步缩放。 */
  useLayoutBoundsForSelection?: boolean
}

/**
 * 浅克隆元素定义并合并覆盖项：保留源定义的属性描述符（getter 等访问器
 * 语义不变），仅覆盖项中给定的属性被替换；返回的定义与源定义互不影响。
 */
export function cloneElementDefinition(
  definition: ElementDefinition,
  overrides: Partial<ElementDefinition> = {},
): ElementDefinition {
  const descriptors = {
    ...Object.getOwnPropertyDescriptors(definition),
    ...Object.getOwnPropertyDescriptors(overrides),
  }
  for (const descriptor of Object.values(descriptors)) {
    descriptor.configurable = true
    if ('value' in descriptor) {
      descriptor.writable = true
    }
  }
  return Object.defineProperties({} as ElementDefinition, descriptors)
}

/** 注册表内部维护的元素注册链表节点。 */
interface ElementRegistration {
  /** 当前生效的元素定义。 */
  definition: ElementDefinition
  /** 被当前注册覆盖的前一个定义节点。 */
  previous?: ElementRegistration
}

/**
 * 元素定义注册表：按类型注册、查找和替换 {@link ElementDefinition}。
 *
 * 变更（注册、注销、覆盖与工具启停）通过 subscribe() 通知；
 * 同类型重复注册默认抛错，作用域内覆盖使用 registerScoped()。
 */
export class ElementRegistry {
  private listeners = new Set<() => void>()
  private registrations = new Map<string, ElementRegistration>()
  private toolEnablers = new Map<string, number>()

  /**
   * 临时启用 `toolEnabled: false` 元素的创建工具（引用计数）。
   * 返回释放函数，全部释放后工具恢复关闭；类型未注册时返回空函数。
   */
  enableTool(type: string): () => void {
    if (!this.get(type)) {
      return () => {}
    }

    const count = this.toolEnablers.get(type) ?? 0
    this.toolEnablers.set(type, count + 1)
    if (count === 0 && this.get(type)?.toolEnabled === false) {
      this.notify()
    }

    let released = false
    return () => {
      if (released) {
        return
      }
      released = true
      const currentCount = this.toolEnablers.get(type) ?? 0
      if (currentCount > 1) {
        this.toolEnablers.set(type, currentCount - 1)
        return
      }
      this.toolEnablers.delete(type)
      if (this.get(type)?.toolEnabled === false) {
        this.notify()
      }
    }
  }

  /** 按类型获取元素定义；未注册返回 `undefined`。 */
  get(type: string): ElementDefinition | undefined {
    return this.registrations.get(type)?.definition
  }

  /** 获取当前可创建的定义：定义存在且创建工具已启用，否则返回 `undefined`。 */
  getCreatable(type: string): ElementDefinition | undefined {
    const definition = this.get(type)
    if (definition && this.isCreatable(definition)) {
      return definition
    }
    return undefined
  }

  /** 稳定排序的全部定义（按 order，再按 type） */
  list(): ElementDefinition[] {
    return [...this.registrations.values()]
      .map((registration) => {
        return registration.definition
      })
      .sort((a, b) => {
        if (a.order !== b.order) {
          return a.order - b.order
        }
        return a.type.localeCompare(b.type)
      })
  }

  /** 当前可创建的定义列表，排序规则同 {@link ElementRegistry.list}。 */
  listCreatable(): ElementDefinition[] {
    return this.list().filter((definition) => this.isCreatable(definition))
  }

  /** 注册元素定义；同类型已注册时抛出重复类型错误。 */
  register(definition: ElementDefinition): void {
    this.addRegistration(definition, false)
  }

  /** 覆盖与恢复各通知一次；提前清理被覆盖的定义时不影响当前定义。 */
  registerScoped(definition: ElementDefinition, replace = false): () => void {
    const { type } = definition
    const registration = this.addRegistration(definition, replace)
    return () => {
      let current = this.registrations.get(type)
      if (current === registration) {
        if (registration.previous) {
          this.registrations.set(type, registration.previous)
        } else {
          this.registrations.delete(type)
        }
        this.notify()
        return
      }

      while (current?.previous && current.previous !== registration) {
        current = current.previous
      }
      if (current?.previous === registration) {
        current.previous = registration.previous
      }
    }
  }

  /** 订阅注册表变更（注册、注销、覆盖与工具启停）；返回解绑函数。 */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /** 生成工具栏用的元素工具项 */
  toolItems(): {
    icon: string
    label: string
    shortcut?: string
    type: string
  }[] {
    return this.listCreatable().map((def) => {
      return {
        icon: def.icon,
        get label() {
          return def.label
        },
        shortcut: def.shortcut,
        type: def.type,
      }
    })
  }

  /** 注销元素定义；返回是否存在该类型并被删除。 */
  unregister(type: string): boolean {
    const removed = this.registrations.delete(type)
    if (removed) {
      this.notify()
    }
    return removed
  }

  private addRegistration(
    definition: ElementDefinition,
    replace: boolean,
  ): ElementRegistration {
    const previous = this.registrations.get(definition.type)
    if (previous && !replace) {
      throw new Error(
        trans('core.elementRegistry.duplicateElementType', {
          elementType: definition.type,
        }),
      )
    }
    const registration = { definition, previous }
    this.registrations.set(definition.type, registration)
    this.notify()
    return registration
  }

  private isCreatable(definition: ElementDefinition): boolean {
    return (
      definition.toolEnabled !== false || this.toolEnablers.has(definition.type)
    )
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener()
    }
  }
}

/** 全局元素注册表单例 */
export const elementRegistry = new ElementRegistry()

/** 定义元素的便捷函数，仅为类型推断服务 */
export function defineElement(
  definition: ElementDefinition,
): ElementDefinition {
  return definition
}

/** 解析上下文绑定的元素注册表；未绑定时回退全局单例 */
export function resolveElementRegistry(context?: {
  elements?: ElementRegistry
}): ElementRegistry {
  return context?.elements ?? elementRegistry
}

/**
 * 元素本体的命中测试（页面坐标 mm）：点驱动元素用其 pointBased.hitTest，
 * 其余元素退化为旋转后包围盒包含。
 */
export function hitTestNode(
  node: ElementNode,
  point: Point,
  elements: ElementRegistry = elementRegistry,
): boolean {
  const capability = elements.get(node.type)?.pointBased
  if (capability?.hitTest && Array.isArray(node.points)) {
    return capability.hitTest({ node, point, points: node.points })
  }
  return rectContainsPoint(
    rotatedAabb(
      { height: node.height, width: node.width, x: node.x, y: node.y },
      node.rotation,
    ),
    point,
  )
}

/**
 * 执行元素分页能力：元素不可见或 `canPaginate` 返回 false 时返回 null。
 * 能力执行异常时先尝试 `recoverPagination`，仍失败则记录告警并返回 SKIP_ELEMENT。
 */
export function paginateElement(
  registry: ElementRegistry,
  context: ElementPaginateContext,
): ElementPaginateResult {
  return drainRenderSteps(paginateElementSteps(registry, context, false))
}

/** 同一分页入口可在预览中让步，并与完整输出共享错误隔离和恢复。 */
export function* paginateElementSteps(
  registry: ElementRegistry,
  context: ElementPaginateContext,
  incremental: boolean,
): Generator<void, ElementPaginateResult> {
  const definition = registry.get(context.node.type)
  if (!context.node.visible || !definition?.paginate) {
    return null
  }
  const report = (error: unknown): void => {
    context.warnings.add(elementFailureWarning(context.node, error))
  }
  try {
    if (definition.canPaginate?.(context.node) === false) {
      return null
    }
    if (incremental && definition.paginatePreview) {
      return yield* definition.paginatePreview(context)
    }
    return definition.paginate(context)
  } catch (error) {
    report(error)
    if (!definition.recoverPagination) {
      return SKIP_ELEMENT
    }
    return renderUnit<ElementPaginateResult>(
      () => definition.recoverPagination?.(context, error),
      report,
      () => SKIP_ELEMENT,
    )
  }
}
