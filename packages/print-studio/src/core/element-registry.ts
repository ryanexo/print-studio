import type { jsPDF } from 'jspdf'
/**
 * 元素注册中心 —— 整个组件最核心的扩展点。
 *
 * 一种"元素"（文本、矩形、条码……）由一份 ElementDefinition 完整描述：
 *  - 设计器侧：默认尺寸、工具栏信息、属性面板 Schema、画布预览组件
 *  - 解析器侧：toHtml / toPdf 两个序列化钩子
 *
 * 设计器的工具栏、画布渲染、属性面板，以及 HTML / PDF 解析器全部由注册表
 * 驱动：注册新定义即可获得全部能力，删除定义即从整个系统消失，没有任何
 * 硬编码的 if-else 分支。
 */

import { trans } from '@/locales/runtime'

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

import { rectContainsPoint, rotatedAabb } from './geometry'
import { elementFailureWarning } from './render/element-warning'
import { renderUnit } from './render/render-unit'

export interface HtmlElementContext {
  document: PrintDocument
  node: ElementNode
  onWarning?: (message: string) => void
  page: PageNode
  props: Record<string, unknown>
}

export interface PdfElementContext {
  document: PrintDocument
  /** PDF 绘制助手（颜色 / 文本 / 图片等） */
  draw: PdfDraw
  /** 单张图片加载与解码的等待上限（毫秒）。 */
  imageLoadTimeoutMs?: number
  node: ElementNode
  onWarning?: (message: string) => void
  page: PageNode
  /** jsPDF 实例，单位 mm，坐标原点为页面左上角；仅处理无旋转状态 */
  pdf: jsPDF
  props: Record<string, unknown>
  signal?: AbortSignal
}

export interface ElementOverflowContext {
  node: ElementNode
  page: PageLayout
  warnings: WarningCollector
}

export interface ElementOverflowResult {
  continuation: {
    elementId: string
    prepare: (target: ElementNode) => ElementNode
    templateId: string
  }
  node: ElementNode
}

export interface ElementMinSizeContext {
  node: ElementNode
  props: Record<string, unknown>
}

/** 内容自适应尺寸上下文：声明 measureSize 的元素在属性变化后按内容修正节点尺寸 */
export interface ElementMeasureContext {
  /** 设计态保留用户尺寸；预览态测量示例数据；输出态使用解析后的实际内容尺寸。 */
  mode?: 'design' | 'preview' | 'render'
  node: ElementNode
  props: Record<string, unknown>
}

/** 打印跨页上下文：文档展开时对声明 paginate 的元素按可用页高切块 */
export interface ElementPaginateContext {
  getPage?: (chunkIndex: number) => PageLayout
  node: ElementNode
  page: PageLayout
  props: Record<string, unknown>
  warnings: WarningCollector
}

export interface ElementPaginateChunk {
  /** 该块高度（mm），展开时写回节点 height */
  height: number
  /** 该块的属性片段（如切片后的 rows），展开时写回节点 props */
  props: Record<string, unknown>
  y?: number
}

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

export interface InlineEditCapability {
  enabled?: (node: ElementNode) => boolean
  read: (node: ElementNode) => string
  style?: (node: ElementNode, pxPerMm: number) => Record<string, string>
  variableText?: boolean
  write: (node: ElementNode, value: string) => Partial<ElementNode>
}

export interface FileDropCapability {
  accepts: (file: File) => boolean
  create: (context: {
    file: File
    imageLoadTimeoutMs?: number
    page: PageNode
    point: Point
  }) => Partial<ElementNode> | Promise<Partial<ElementNode>>
}

export interface ElementDefinition {
  aspectRatio?: number
  /** 当前实例是否启用分页；用于流式布局识别，缺省随 paginate 能力启用。 */
  canPaginate?: (node: ElementNode) => boolean
  /** 是否允许用户主动重置自动尺寸。 */
  canResetAutoSize?: (node: ElementNode) => boolean
  /** 创建实例时的类型专属属性 */
  createProps: () => Record<string, unknown>
  /** 拖拽创建时的默认尺寸（mm） */
  defaultSize: { height: number; width: number }
  fileDrop?: FileDropCapability
  /** 页面毫米坐标中的排版 AABB；未声明或返回 undefined 时使用旋转后的节点矩形。 */
  getLayoutBounds?: (node: ElementNode) => Rect | undefined
  /**
   * 元素的固有最小尺寸（mm）：画布缩放手柄 / 多选整体缩放的下限，
   * 例如表格不能缩小到行内容高度以下。未提供时使用全局默认最小值。
   */
  getMinSize?: (ctx: ElementMinSizeContext) => { height: number; width: number }
  getResources?: (ctx: ElementMeasureContext) => RenderResources
  /** 图标名称，见 designer/components/ui/icons.ts */
  icon: string
  /** 双击是否进入画布内联编辑（文本类元素） */
  inlineEditable?: InlineEditCapability
  /** 属性面板 Schema */
  inspectorSections: InspectorSection[]
  /** 显示名称（工具栏 / 图层面板 / 属性面板） */
  label: string
  /**
   * 内容自适应尺寸：声明后创建元素、属性更新与文档展开（绑定求值后）
   * 按返回值修正节点宽高（如表格 auto 高度模式跟随行数 / 字号变化）。
   * 返回空对象表示保持不变。
   */
  measureSize?: (
    ctx: ElementMeasureContext,
  ) => Partial<Pick<ElementNode, 'height' | 'width'>>
  /**
   * 属性归一化：反序列化与创建实例时调用（幂等）。
   * 元素自行补全默认值并校验配置。
   */
  normalizeProps?: (props: Record<string, unknown>) => Record<string, unknown>
  /** 工具栏排序，越小越靠前 */
  order: number
  overflow?: (ctx: ElementOverflowContext) => ElementOverflowResult | null
  /** 声明元素持有的页面扩展资源，供复制及生命周期管理复用。 */
  pageExtensions?: {
    rebind: (
      node: ElementNode,
      purpose: string,
      templateId: string,
      elementId: string,
    ) => void
    reconcile?: (document: PrintDocument, node: ElementNode) => void
    references: (
      node: ElementNode,
    ) => { elementId: string; purpose: string; templateId: string }[]
    resolveTarget?: (
      source: ElementNode,
      target: ElementNode,
      purpose: string,
    ) => ElementNode
    targetInspectorFields?: (purpose: string) => InspectorField[]
  }
  /**
   * 打印跨页能力：文档展开阶段按可用页高把元素切成多块，块 0 留在原页，
   * 其余块生成延续页，跨页公共内容由页面模板提供。返回 null 表示不分页。
   */
  paginate?: (ctx: ElementPaginateContext) => ElementPaginateChunk[] | null
  /** 点驱动能力（见 PointBasedCapability）：未声明时元素为定界框几何 */
  pointBased?: PointBasedCapability
  /** 画布内的设计时预览组件 */
  previewComponent?: unknown
  previewExpressionKeys?: readonly string[]
  /** 分页失败后尝试一次专属恢复；未声明或恢复失败时跳过元素。 */
  recoverPagination?: (
    ctx: ElementPaginateContext,
    error: unknown,
  ) => ElementPaginateChunk[] | null
  resolveBindings?: (ctx: {
    context: DataContext
    node: ElementNode
    warnings: WarningCollector
  }) => { props: Record<string, unknown>; skipKeys?: ReadonlySet<string> }
  /** 独立画布预览属性；声明后跳过数据绑定和表达式求值。 */
  resolvePreviewProps?: (ctx: ElementMinSizeContext) => Record<string, unknown>
  settingsDialog?: { basicTab?: string; layout: 'workspace' }
  /** 主工具快捷键（无修饰键） */
  shortcut?: string
  /** 未旋转的元素在单选底边自由缩放时，提供阈值内的目标高度（mm）。 */
  snapResizeHeight?: (ctx: {
    height: number
    node: ElementNode
    page: PageNode
    threshold: number
    width: number
  }) => number | undefined
  /**
   * 输出该元素的 HTML 片段（元素内部内容，不含定位外壳）。
   * 必须是合法的 XHTML 片段（标签闭合、属性引号），因为 PDF 解析器
   * 会通过 foreignObject 把这段 HTML 光栅化以支持旋转元素。
   */
  toHtml: (ctx: HtmlElementContext) => string
  /** 为 false 时只注册元素，不生成画布创建工具。 */
  toolEnabled?: boolean
  /** 与该元素对应的创建工具及选中状态的提示。 */
  toolHints?: { create?: string; edit?: string }
  /** 工具选项栏快捷字段，按 key 顺序复用 inspectorSections 中的字段。 */
  toolOptions?: readonly string[]
  /** 在 jsPDF 上绘制该元素（仅在无旋转时调用，旋转由解析器统一光栅化处理） */
  toPdf: (ctx: PdfElementContext) => Promise<void> | void
  transformFields?: InspectorField[]
  /** 全局唯一类型标识 */
  type: string
  /** 选择框复用未旋转的排版边界；边界须随节点矩形在各局部轴上同步缩放。 */
  useLayoutBoundsForSelection?: boolean
  worker?: {
    canExpand: (node: ElementNode) => boolean
    html: boolean
  }
}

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

interface ElementRegistration {
  definition: ElementDefinition
  previous?: ElementRegistration
}

export class ElementRegistry {
  private listeners = new Set<() => void>()
  private previews = new WeakMap<ElementRegistration, ElementDefinition>()
  private registrations = new Map<string, ElementRegistration>()
  private toolEnablers = new Map<string, number>()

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

  get(type: string): ElementDefinition | undefined {
    const registration = this.registrations.get(type)
    if (!registration) {
      return undefined
    }
    return this.previews.get(registration) ?? registration.definition
  }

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
        return this.previews.get(registration) ?? registration.definition
      })
      .sort((a, b) => {
        if (a.order !== b.order) {
          return a.order - b.order
        }
        return a.type.localeCompare(b.type)
      })
  }

  listCreatable(): ElementDefinition[] {
    return this.list().filter((definition) => this.isCreatable(definition))
  }

  register(definition: ElementDefinition): void {
    this.addRegistration(definition, false)
  }

  /** 预览只附着于当前定义，不改变元素注册本身的生命周期。 */
  registerPreview(type: string, component: unknown): () => void {
    const registration = this.registrations.get(type)
    if (!registration || this.get(type)?.previewComponent !== undefined) {
      return () => {}
    }

    const definition = cloneElementDefinition(registration.definition, {
      previewComponent: component,
    })
    this.previews.set(registration, definition)
    this.notify()

    return () => {
      if (this.previews.get(registration) !== definition) {
        return
      }
      this.previews.delete(registration)
      if (this.registrations.get(type) === registration) {
        this.notify()
      }
    }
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

export function paginateElement(
  registry: ElementRegistry,
  context: ElementPaginateContext,
): ElementPaginateResult {
  if (!context.node.visible) {
    return null
  }
  const definition = registry.get(context.node.type)
  if (definition?.canPaginate?.(context.node) === false) {
    return null
  }
  const report = (error: unknown): void => {
    context.warnings.add(elementFailureWarning(context.node, error))
  }
  return renderUnit<ElementPaginateResult>(
    () => definition?.paginate?.(context),
    report,
    (error) => {
      if (!definition?.recoverPagination) {
        return SKIP_ELEMENT
      }
      return renderUnit<ElementPaginateResult>(
        () => definition.recoverPagination?.(context, error),
        report,
        () => SKIP_ELEMENT,
      )
    },
  )
}
