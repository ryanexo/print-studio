/**
 * 文档模型的操作函数：创建、查找、克隆、序列化校验。
 * 保持纯函数，便于在任何环境（不依赖 Vue）中使用。
 */

import { v7 as uuidv7 } from 'uuid'

import type { ElementRegistry } from './element-registry'
import type { PageLayout } from './page-layout'
import type {
  DataSource,
  ElementNode,
  FollowBlock,
  Guide,
  PageNode,
  PageTemplate,
  PrintDocument,
  RepeatGroup,
} from './types'

import { trans } from '../locales/runtime'
import { normalizeDataSources } from './data-source'
import { deserializeElementGroups, pruneElementGroups } from './element-group'
import { normalizeElementProps } from './element-props'
import { elementRegistry } from './element-registry'
import { constrainElementSize } from './element-transform'
import { describeError, DesignerException } from './errors'
import { pruneFollowBlocks } from './follow-block'
import { pointsNodePatch } from './geometry'
import { deserializeGroupPresentation } from './layer-groups'
import {
  prunePageExtensions,
  reconcilePageExtensions,
  validateTemplateDependencies,
} from './page-extensions'
import {
  getPageContentRect,
  resolvePageLayout,
  resolvePageMargins,
} from './page-layout'
import { INITIAL_PARSER_VERSION, resolveParserVersion } from './parser-version'
import { round } from './units'

/** 当前文档模型版本号。 */
export const DOCUMENT_VERSION = '1.0'

/** 生成带前缀的 UUIDv7 唯一标识。 */
export function createId(prefix = 'id'): string {
  return `${prefix}-${uuidv7()}`
}

/**
 * 创建页面节点：缺省 A4 纵向（210×297mm）、白色背景，页边距经归一化校验。
 *
 * @param name 页面名称；缺省使用国际化默认名
 * @param overrides 覆盖页面字段的补丁
 */
export function createPage(
  width = 210,
  height = 297,
  name?: string,
  overrides: Partial<
    Pick<PageNode, 'background' | 'height' | 'margins' | 'name' | 'width'>
  > = {},
): PageNode {
  const page: PageNode = {
    background: '#ffffff',
    elements: [],
    guides: [],
    height,
    id: createId('page'),
    name: name ?? trans('core.documentModel.defaultPageName'),
    width,
    ...overrides,
  }
  getPageContentRect(page)
  if (page.margins !== undefined) {
    page.margins = resolvePageMargins(page.margins)
  }
  return page
}

/** 内置空白模板 id：页面 templateId 缺省即应用它 */
export const BLANK_TEMPLATE_ID = 'template-blank'
/** 显式不应用模板的页面 templateId 标记值。 */
export const NO_TEMPLATE_ID = 'template-none'

/** 内置空白模板：不可删除，初始无内容，可被编辑 */
export function createBlankTemplate(): PageTemplate {
  const template: PageTemplate = {
    builtin: true,
    id: BLANK_TEMPLATE_ID,
    name: trans('core.documentModel.blankTemplateName'),
    page: createPage(210, 297),
  }
  // 约定：模板容器 page.id === 模板 id（容器查找 / 画布编辑模式共用同一标识）
  template.page.id = template.id
  template.page.name = template.name
  return template
}

/**
 * 解析模板继承：沿 `baseTemplateId` 向上收集基准模板（检测继承环与内部资源
 * 模板，违反时抛 DesignerException），返回合并后的模板视图。
 * 背景取继承链上首个声明的背景；元素按「基准在前、自身在后」合并，使基准
 * 内容渲染在下方；奇偶页停用的祖先在该页码上不参与合并。原模板不被修改。
 */
export function resolveTemplateInheritance(
  doc: PrintDocument,
  template: PageTemplate,
  pageNumber = 0,
  visited = new Set<string>(),
): PageTemplate {
  const chain: PageTemplate[] = []
  let ancestor: PageTemplate | undefined = template
  while (ancestor) {
    if (visited.has(ancestor.id)) {
      throw new DesignerException(
        trans('designer.templateStore.circularInheritance'),
      )
    }
    visited.add(ancestor.id)
    chain.push(ancestor)
    const baseTemplateId: string | undefined = ancestor.baseTemplateId
    ancestor = doc.templates?.find((item) => item.id === baseTemplateId)
    if (ancestor?.owner) {
      throw new DesignerException(
        trans('core.pageExtensions.internalTemplate'),
        { code: 'template.internal-resource' },
      )
    }
  }
  const page = getTemplatePage(template, pageNumber)
  const disabledIndex = chain.findIndex(
    (item, index) => index > 0 && !isTemplateEnabled(item, pageNumber),
  )
  const enabledChain = disabledIndex < 0 ? chain : chain.slice(0, disabledIndex)
  if (enabledChain.length === 1) {
    return { ...template, page }
  }
  return {
    ...template,
    background: enabledChain.find((item) => item.background !== undefined)
      ?.background,
    page: {
      ...page,
      elements: enabledChain
        .reverse()
        .flatMap((item) => getTemplatePage(item, pageNumber).elements),
    },
  }
}

/** 模板在该页码上是否启用：页码 ≤ 0 恒启用，其余按奇偶由 oddPages / evenPages 决定。 */
function isTemplateEnabled(
  template: PageTemplate,
  pageNumber: number,
): boolean {
  return (
    pageNumber <= 0 ||
    (pageNumber % 2 === 0 ? template.evenPages : template.oddPages) !== false
  )
}

/** 获取模板在指定页码启用的基准模板（已解析其自身继承）；未设置或被停用时返回 undefined。 */
export function resolveTemplateBase(
  doc: PrintDocument,
  template: PageTemplate,
  pageNumber = 0,
): PageTemplate | undefined {
  const base = doc.templates?.find(
    (item) => item.id === template.baseTemplateId,
  )
  if (!base || !isTemplateEnabled(base, pageNumber)) {
    return undefined
  }
  return resolveTemplateInheritance(doc, base, pageNumber)
}

/** 读取已解析继承与奇偶页变体的模板背景。 */
export function resolveTemplateBackground(template: PageTemplate): string {
  return template.background ?? template.page.background
}

/** 模板的全部模板页：启用双面布局时返回 [偶数页, 主页]，否则仅返回主页。 */
export function getTemplatePages(template: PageTemplate): PageNode[] {
  if (template.facingPages && template.evenPage) {
    return [template.evenPage, template.page]
  }
  return [template.page]
}

/** 取模板在指定页码（1 起算）使用的模板页：偶数页且启用双面布局时返回偶数页（边距缺省继承主页），否则返回主页。 */
export function getTemplatePage(
  template: PageTemplate,
  pageNumber: number,
): PageNode {
  if (
    pageNumber > 0 &&
    pageNumber % 2 === 0 &&
    template.facingPages &&
    template.evenPage
  ) {
    return inheritPageMargins(template.evenPage, template.page)
  }
  return template.page
}

/** 页面未声明边距时沿用参考布局的边距（用于偶数页继承主页边距）。 */
function inheritPageMargins(page: PageNode, reference: PageLayout): PageNode {
  if (page.margins !== undefined || reference.margins === undefined) {
    return page
  }

  const layout = resolvePageLayout({ ...page, margins: reference.margins })

  return { ...page, ...layout }
}

/** 新建页面模板（容器画布尺寸取参考尺寸，缺省 A4 纵向） */
export function createTemplate(
  name?: string,
  reference?: PageLayout,
): PageTemplate {
  const template: PageTemplate = {
    id: createId('template'),
    name: name ?? trans('core.documentModel.defaultTemplateName'),
    page: createPage(reference?.width ?? 210, reference?.height ?? 297, name, {
      margins: reference?.margins,
    }),
  }
  template.page.id = template.id
  template.page.name = template.name
  return template
}

/**
 * 按元素定义创建元素节点：应用默认尺寸与属性、归一化 props、初始化点驱动
 * 点集并按内容修正尺寸，overrides 覆盖任意字段；类型未注册时抛出错误。
 */
export function createElement(
  type: string,
  overrides: Partial<ElementNode> = {},
  elements: ElementRegistry = elementRegistry,
): ElementNode {
  const definition = elements.get(type)
  if (!definition) {
    throw new Error(
      trans('core.documentModel.unregisteredElementType', {
        elementType: type,
      }),
    )
  }
  const node: ElementNode = {
    height: definition.defaultSize.height,
    id: createId('el'),
    locked: false,
    name: definition.label,
    opacity: 1,
    props: definition.createProps(),
    rotation: 0,
    type,
    visible: true,
    width: definition.defaultSize.width,
    x: 0,
    y: 0,
    ...overrides,
  }
  // 点驱动元素通过注册的创建能力初始化点集
  normalizeNodePoints(node, definition)
  // 属性归一化：补默认值并校验配置（幂等）
  node.props = normalizeElementProps(definition, node.props)
  // 内容自适应尺寸（如表格 auto 高度模式）：创建即按内容修正
  applyMeasureSize(node, definition)
  const size =
    overrides.height !== undefined && overrides.width === undefined
      ? { height: node.height }
      : { width: node.width }
  Object.assign(node, constrainElementSize(node, size, elements))
  return node
}

/** 声明 measureSize 的元素按内容修正节点尺寸；未声明或返回空时保持不变 */
export function applyMeasureSize(
  node: ElementNode,
  definition = elementRegistry.get(node.type),
): void {
  const size = definition?.measureSize?.({
    mode: 'design',
    node,
    props: node.props,
  })
  if (!size) {
    return
  }
  if (typeof size.height === 'number') {
    node.height = size.height
  }
  if (typeof size.width === 'number') {
    node.width = size.width
  }
}

/** 点驱动节点缺 points 时创建默认点集并同步包围盒。 */
export function normalizeNodePoints(
  node: ElementNode,
  definition = elementRegistry.get(node.type),
): ElementNode {
  if (definition?.pointBased && !Array.isArray(node.points)) {
    const start = { x: node.x, y: node.y + node.height / 2 }
    const end = { x: node.x + node.width, y: start.y }
    const points = definition.pointBased.createPoints(start, end)
    Object.assign(node, pointsNodePatch(node, points))
  }
  return node
}

/** 克隆元素节点：props 深拷贝，点驱动元素深拷贝点集；id 等其余字段原样保留，由调用方按需改写。 */
export function cloneElement(node: ElementNode): ElementNode {
  return {
    ...node,
    props: JSON.parse(JSON.stringify(node.props)),
    // 点集必须深拷贝，否则副本与原件共享顶点引用，拖动一端会连带改另一份
    ...(node.points
      ? {
          points: node.points.map((point) => {
            return { x: point.x, y: point.y }
          }),
        }
      : {}),
  }
}

/** 按 id 在全部元素容器（页面与页面模板容器）中查找元素，返回元素、所在容器与索引；未找到返回 null。 */
export function findElement(
  doc: PrintDocument,
  id: string,
): null | { index: number; node: ElementNode; page: PageNode } {
  for (const page of iterateElementContainers(doc)) {
    const index = page.elements.findIndex((item) => item.id === id)
    if (index >= 0) {
      return { index, node: page.elements[index], page }
    }
  }
  return null
}

/** 元素容器集合：文档页面 + 页面模板容器（模板元素与页面元素共用同一套编辑能力） */
export function iterateElementContainers(doc: PrintDocument): PageNode[] {
  const containers = [...doc.pages]
  for (const template of doc.templates ?? []) {
    containers.push(template.page)
    if (template.evenPage) {
      containers.push(template.evenPage)
    }
  }
  return containers
}

/** 按 id 查找元素容器：先文档页面，再页面模板容器 */
export function findElementContainer(
  doc: PrintDocument,
  containerId: string,
): PageNode | undefined {
  return iterateElementContainers(doc).find((page) => page.id === containerId)
}

/**
 * 解析指定页实际应用的页面模板，包含继承、页码范围及奇偶页变体。
 * 未指定引用时使用内置空白模板；没有适用模板时返回 `undefined`。
 *
 * @example
 * ```ts
 * const template = resolveDocumentTemplate(document, page, 1)
 * const elements = template?.page.elements
 * ```
 */
export function resolveDocumentTemplate(
  doc: PrintDocument,
  page: Partial<Pick<PageNode, 'id'>> & Pick<PageNode, 'templateId'>,
  pageNumber = doc.pages.findIndex((item) => item.id === page.id) + 1,
): PageTemplate | undefined {
  const id = page.templateId ?? BLANK_TEMPLATE_ID
  const template = doc.templates?.find((item) => item.id === id)
  if (
    id === NO_TEMPLATE_ID ||
    !template ||
    template.owner !== undefined ||
    !isTemplateEnabled(template, pageNumber)
  ) {
    return undefined
  }
  return resolveTemplateInheritance(doc, template, pageNumber)
}

/** 解析页面布局：应用页面模板（含继承与奇偶页变体）后计算页面几何（尺寸与边距）。 */
export function resolveDocumentPageLayout(
  doc: PrintDocument,
  page: PageLayout & Partial<Pick<PageNode, 'id' | 'templateId'>>,
  pageNumber?: number,
): PageLayout {
  const template = resolveDocumentTemplate(doc, page, pageNumber)
  return resolvePageLayout(template?.page ?? page)
}

/**
 * 物化页面模板：把每页引用的模板内容（元素 / 背景）合并进页面本身。
 * 输出剥离 templateId 与 templates 字段（渲染就绪文档），因此对同一文档
 * 重复调用是幂等的——展开与解析管线即使先后各调一次也不会叠加。
 * 模板元素深拷贝并重新编号，渲染在页面元素下方（索引在前即叠放更底层）；
 * 无可合并内容时原样返回页面引用。
 */
export function resolvePageTemplates(
  doc: PrintDocument,
  resolveElement: (node: ElementNode) => ElementNode = (node) => node,
  onWarning: (message: string) => void = console.warn,
): PrintDocument {
  if (!doc.templates?.length) {
    return doc
  }
  const pages = doc.pages.map((page, index) => {
    let template: PageTemplate | undefined
    try {
      template = resolveDocumentTemplate(doc, page, index + 1)
      if (template) {
        validateTemplateDependencies(template)
      }
    } catch (error) {
      onWarning(describeError(error))
      return { ...page, templateId: NO_TEMPLATE_ID }
    }
    if (!template) {
      return page
    }

    const background = resolveTemplateBackground(template)
    const mergeable =
      page.background !== background ||
      template.page.elements.length > 0 ||
      template.page.margins !== undefined ||
      page.margins !== undefined ||
      page.width !== template.page.width ||
      page.height !== template.page.height
    if (!mergeable) {
      return page
    }
    const templateElements = template.page.elements.map((node) => {
      const clone = cloneElement(node)
      clone.id = createId('el')
      return resolveElement(clone)
    })
    return {
      ...resolvePageLayout(template.page),
      background,
      elements: [...templateElements, ...page.elements],
      guides: page.guides,
      id: page.id,
      name: page.name,
    }
  })
  return { ...doc, pages, templates: undefined }
}

/** 创建不含数据源与元素的空白文档，保留一页空白页面和内置空白模板。 */
export function createBlankDocument(): PrintDocument {
  return {
    dataSources: [],
    name: trans('core.documentModel.defaultDocumentName'),
    pages: [createPage(210, 297, trans('core.documentModel.initialPageName'))],
    parserVersion: INITIAL_PARSER_VERSION,
    repeatGroups: [],
    templates: [createBlankTemplate()],
    version: DOCUMENT_VERSION,
  }
}

/** 创建带内置示例数据源的空白文档。 */
export function createSeedDocument(): PrintDocument {
  return { ...createBlankDocument(), dataSources: createSeedDataSources() }
}

/** 种子文档的示例数据源：结构与需求示例 input 对应（input.data / input.customer / input.items） */
function createSeedDataSources(): DataSource[] {
  return [
    {
      description: trans('core.documentModel.orderSourceDescription'),
      key: 'data',
      label: trans('core.documentModel.sampleOrderInfoName'),
      sampleData: {
        amount: 1280.5,
        date: '2026-11-03',
        description: trans('core.documentModel.sampleOrderDescription'),
        orderNo: 'SO202611030001',
      },
      schema: [
        {
          label: trans('core.documentModel.orderNumberField'),
          name: 'orderNo',
          type: 'string',
        },
        {
          label: trans('core.documentModel.orderDescriptionField'),
          name: 'description',
          type: 'string',
        },
        {
          label: trans('core.documentModel.orderAmountField'),
          name: 'amount',
          type: 'number',
        },
        {
          label: trans('core.documentModel.orderDateField'),
          name: 'date',
          type: 'date',
        },
      ],
      type: 'object',
    },
    {
      description: trans('core.documentModel.customerSourceDescription'),
      key: 'customer',
      label: trans('core.documentModel.customerSourceName'),
      sampleData: {
        name: trans('core.documentModel.sampleCustomerName'),
        phone: '13800000000',
      },
      schema: [
        {
          label: trans('core.documentModel.customerNameField'),
          name: 'name',
          type: 'string',
        },
        {
          label: trans('core.documentModel.customerPhoneField'),
          name: 'phone',
          type: 'string',
        },
      ],
      type: 'object',
    },
    {
      description: trans('core.documentModel.itemsSourceDescription'),
      key: 'items',
      label: trans('core.documentModel.itemsSourceName'),
      sampleData: [
        {
          amount: 100,
          name: trans('core.documentModel.samplePaperProduct'),
          quantity: 2,
        },
        {
          amount: 200,
          name: trans('core.documentModel.sampleRibbonProduct'),
          quantity: 3,
        },
        {
          amount: 299,
          name: trans('core.documentModel.sampleScannerProduct'),
          quantity: 1,
        },
      ],
      schema: [
        {
          label: trans('core.documentModel.sampleProductColumn'),
          name: 'name',
          type: 'string',
        },
        {
          label: trans('core.documentModel.sampleQuantityColumn'),
          name: 'quantity',
          type: 'number',
        },
        {
          label: trans('core.documentModel.itemAmountField'),
          name: 'amount',
          type: 'number',
        },
      ],
      type: 'array',
    },
  ]
}

/** 校验文档至少包含一页；违反时抛出 DesignerException（`document.no-pages`）。 */
export function assertDocumentHasPages(
  document: Partial<PrintDocument>,
): asserts document is Partial<PrintDocument> & { pages: PageNode[] } {
  if (!Array.isArray(document.pages) || document.pages.length === 0) {
    throw new DesignerException(trans('core.documentModel.missingPages'), {
      code: 'document.no-pages',
    })
  }
}

/** 将模板快照序列化为可读的 JSON 字符串。 */
export function serializeDocument(document: PrintDocument): string {
  return JSON.stringify(document, null, 2)
}

/** 外部文档规范化结果。 */
export interface DocumentNormalizationResult {
  /** 完成字段补全与类型检查的文档快照。 */
  document: PrintDocument
  /** 因未注册而跳过的元素类型。 */
  skippedTypes: string[]
}

/**
 * 反序列化外部 JSON：宽容校验、字段补全并剔除未注册的元素类型。
 * 返回文档与跳过的元素类型，供调用方提示用户。
 */
export function deserializeDocument(
  raw: unknown,
  elements: ElementRegistry = elementRegistry,
): DocumentNormalizationResult {
  if (!raw || typeof raw !== 'object') {
    throw new DesignerException(trans('core.documentModel.invalidDocument'), {
      code: 'document.invalid',
    })
  }
  const source = raw as Partial<PrintDocument>
  assertDocumentHasPages(source)
  const skippedTypes: string[] = []
  const templates = deserializeTemplates(
    source.templates,
    skippedTypes,
    elements,
  )
  const templateDocument: PrintDocument = {
    name: '',
    pages: source.pages,
    templates,
    version: DOCUMENT_VERSION,
  }
  const pages = source.pages.map((rawPage, pageIndex) => {
    const templateId = rawPage?.templateId
    const hasMissingTemplate =
      templateId &&
      templateId !== NO_TEMPLATE_ID &&
      !templates.some((template) => template.id === templateId)
    const normalizedPage = hasMissingTemplate
      ? { ...rawPage, templateId: undefined }
      : rawPage
    const template = resolveDocumentTemplate(
      templateDocument,
      normalizedPage ?? {},
      pageIndex + 1,
    )
    const page = template
      ? {
          ...normalizedPage,
          ...resolvePageLayout(template.page),
        }
      : normalizedPage
    return deserializePage(page, pageIndex, skippedTypes, elements)
  })

  const document: PrintDocument = {
    dataSources: normalizeDataSources(source.dataSources),
    elementGroups: deserializeElementGroups(source.elementGroups),
    followBlocks: deserializeFollowBlocks(source.followBlocks),
    name:
      typeof source.name === 'string' && source.name
        ? source.name
        : trans('core.documentModel.defaultDocumentName'),
    pages,
    parserVersion: resolveParserVersion(source.parserVersion),
    repeatGroups: deserializeRepeatGroups(source.repeatGroups, pages),
    templates,
    version: DOCUMENT_VERSION,
  }
  const containers = [...iterateElementContainers(document)]
  for (const container of containers) {
    for (const node of container.elements) {
      reconcilePageExtensions(document, node, elements)
    }
  }
  pruneFollowBlocks(document)
  prunePageExtensions(document, elements)
  pruneElementGroups(document)
  return { document, skippedTypes }
}

/** 宽容恢复跟随块：丢弃缺字段或目标无效的条目，成员 id 去重。 */
function deserializeFollowBlocks(raw: unknown): FollowBlock[] {
  if (!Array.isArray(raw)) {
    return []
  }
  const blocks: FollowBlock[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') {
      continue
    }
    const block = item as Partial<FollowBlock>
    const target = block.target
    if (
      typeof block.id !== 'string' ||
      typeof block.pageId !== 'string' ||
      !Array.isArray(block.elementIds) ||
      !target ||
      typeof target.id !== 'string' ||
      !['element', 'followBlock', 'repeatGroup'].includes(target.kind)
    ) {
      continue
    }
    blocks.push({
      ...deserializeGroupPresentation(block),
      elementIds: [
        ...new Set(block.elementIds.filter((id) => typeof id === 'string')),
      ],
      gap: toFinite(block.gap, 2),
      id: block.id,
      name: typeof block.name === 'string' ? block.name : '',
      pageId: block.pageId,
      target: { id: target.id, kind: target.kind },
    })
  }
  return blocks
}

/** 宽容恢复单个页面：字段缺省补全，元素逐个反序列化。 */
function deserializePage(
  raw: null | Partial<PageNode>,
  index: number,
  skippedTypes: string[],
  elements: ElementRegistry,
): PageNode {
  const page: PageNode = {
    background:
      typeof raw?.background === 'string' ? raw.background : '#ffffff',
    elements: [],
    guides: deserializeGuides(raw?.guides),
    height: toFinite(raw?.height, 297),
    id: typeof raw?.id === 'string' ? raw.id : createId('page'),
    margins:
      raw?.margins === undefined ? undefined : resolvePageMargins(raw.margins),
    name:
      typeof raw?.name === 'string'
        ? raw.name
        : trans('core.documentModel.numberedPageName', {
            pageNumber: index + 1,
          }),
    templateId:
      typeof raw?.templateId === 'string' ? raw.templateId : undefined,
    width: toFinite(raw?.width, 210),
  }

  const position = raw?.position
  if (position && Number.isFinite(position.x) && Number.isFinite(position.y)) {
    page.position = {
      x: Math.max(0, round(position.x, 2)),
      y: Math.max(0, round(position.y, 2)),
    }
  }

  getPageContentRect(page)

  if (Array.isArray(raw?.elements)) {
    for (const rawNode of raw.elements) {
      const node = deserializeElement(rawNode, skippedTypes, elements)
      if (node) {
        page.elements.push(node)
      }
    }
  }

  return page
}

/** 宽容恢复页面模板集合：无效条目丢弃，强制保证内置空白模板存在 */
function deserializeTemplates(
  raw: unknown,
  skippedTypes: string[],
  elements: ElementRegistry,
): PageTemplate[] {
  const templates: PageTemplate[] = []
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== 'object') {
        continue
      }
      const source = item as Partial<PageTemplate>
      const id =
        typeof source.id === 'string' && source.id
          ? source.id
          : createId('template')
      const name =
        typeof source.name === 'string' && source.name
          ? source.name
          : trans('core.documentModel.defaultTemplateName')
      // 模板容器复用页面反序列化（元素 / 参考线宽容恢复），并强制对齐容器 id
      const page = deserializePage(
        source.page ?? null,
        templates.length,
        skippedTypes,
        elements,
      )
      page.id = id
      page.name = name
      let evenPage: PageNode | undefined
      if (source.evenPage || source.facingPages) {
        evenPage = deserializePage(
          source.evenPage ?? null,
          templates.length,
          skippedTypes,
          elements,
        )
        evenPage.id = `${id}-even`
        evenPage.name = name
        if (!source.evenPage) {
          Object.assign(evenPage, resolvePageLayout(page))
        } else {
          evenPage = inheritPageMargins(evenPage, page)
        }
      }
      templates.push({
        background:
          typeof source.background === 'string' && source.background
            ? source.background
            : undefined,
        baseTemplateId:
          typeof source.baseTemplateId === 'string'
            ? source.baseTemplateId
            : undefined,
        builtin: source.builtin === true,
        evenPage,
        evenPages: source.evenPages !== false,
        facingPages: source.facingPages === true,
        id,
        name,
        oddPages: source.oddPages !== false,
        owner:
          source.owner &&
          typeof source.owner.elementId === 'string' &&
          typeof source.owner.purpose === 'string'
            ? { ...source.owner }
            : undefined,
        page,
        requiredElements: Array.isArray(source.requiredElements)
          ? source.requiredElements
              .filter(
                (item) =>
                  typeof item?.elementId === 'string' &&
                  typeof item?.type === 'string',
              )
              .map((item) => {
                return { ...item }
              })
          : undefined,
      })
    }
  }
  if (!templates.some((template) => template.id === BLANK_TEMPLATE_ID)) {
    templates.unshift(createBlankTemplate())
  }
  return templates
}

function deserializeGuides(raw: unknown): Guide[] {
  if (!Array.isArray(raw)) {
    return []
  }

  const guides: Guide[] = []
  for (const guide of raw) {
    if (
      guide &&
      typeof guide === 'object' &&
      typeof guide.orientation === 'string'
    ) {
      guides.push({
        id: typeof guide.id === 'string' ? guide.id : createId('guide'),
        orientation:
          guide.orientation === 'vertical' ? 'vertical' : 'horizontal',
        position: toFinite(guide.position, 0),
      })
    }
  }

  return guides
}

/** 宽容恢复单个元素：未注册类型记入 skippedTypes 并跳过。 */
function deserializeElement(
  raw: unknown,
  skippedTypes: string[],
  elements: ElementRegistry,
): ElementNode | undefined {
  if (
    !raw ||
    typeof raw !== 'object' ||
    !('type' in raw) ||
    typeof raw.type !== 'string'
  ) {
    return undefined
  }

  const definition = elements.get(raw.type)
  if (!definition) {
    if (!skippedTypes.includes(raw.type)) {
      skippedTypes.push(raw.type)
    }
    return undefined
  }

  const source = raw as Partial<ElementNode>
  const base = createElement(raw.type, {}, elements)
  const node: ElementNode = {
    bindings: deserializeBindings(source.bindings),
    height: toFinite(source.height, definition.defaultSize.height),
    id: typeof source.id === 'string' ? source.id : base.id,
    locked: source.locked === true,
    name: typeof source.name === 'string' ? source.name : definition.label,
    opacity: toFinite(source.opacity, 1),
    props: normalizeElementProps(
      definition,
      source.props && typeof source.props === 'object' ? source.props : {},
    ),
    rotation: toFinite(source.rotation, 0),
    type: raw.type,
    visible: source.visible !== false,
    width: toFinite(source.width, definition.defaultSize.width),
    x: toFinite(source.x, 0),
    y: toFinite(source.y, 0),
  }

  if (definition.pointBased) {
    node.points = base.points?.map((point) => {
      return { ...point }
    })
    restoreNodePoints(node, source.points)
  }
  Object.assign(
    node,
    constrainElementSize(node, { width: node.width }, elements),
  )

  return node
}

/** 宽容恢复结构化绑定：仅保留值为字符串的条目。 */
function deserializeBindings(raw: unknown): ElementNode['bindings'] {
  if (!raw || typeof raw !== 'object') {
    return undefined
  }

  return Object.fromEntries(
    Object.entries(raw).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    ),
  )
}

/** 恢复点驱动节点点集：无效输入回退默认点集并同步包围盒。 */
function restoreNodePoints(node: ElementNode, raw: unknown): void {
  const rawPoints = Array.isArray(raw) ? raw : []
  const points = rawPoints
    .filter((item) => item && typeof item === 'object')
    .map((item) => {
      return {
        x: toFinite((item as { x?: unknown }).x, 0),
        y: toFinite((item as { y?: unknown }).y, 0),
      }
    })

  if (points.length === 0) {
    Object.assign(node, pointsNodePatch(node, node.points ?? []))
    return
  }

  Object.assign(node, pointsNodePatch(node, points))
}

/** 宽容恢复循环区块：丢弃指向不存在元素 / 页面的区块 */
function deserializeRepeatGroups(
  raw: unknown,
  pages: PageNode[],
): RepeatGroup[] {
  if (!Array.isArray(raw)) {
    return []
  }
  const result: RepeatGroup[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') {
      continue
    }
    const group = item as Partial<RepeatGroup>
    const pageExists = pages.some((page) => page.id === group.pageId)
    const elementIds = Array.isArray(group.elementIds)
      ? group.elementIds.filter(
          (id) =>
            typeof id === 'string' &&
            pages.some(
              (page) =>
                page.id === group.pageId &&
                page.elements.some((node) => node.id === id),
            ),
        )
      : []
    if (
      !pageExists ||
      elementIds.length === 0 ||
      typeof group.collection !== 'string'
    ) {
      continue
    }
    result.push({
      ...deserializeGroupPresentation(group),
      collection: group.collection,
      columns: Math.max(1, Math.trunc(toFinite(group.columns, 2))),
      direction:
        group.direction === 'grid' || group.direction === 'page'
          ? group.direction
          : 'vertical',
      elementIds,
      gapX: toFinite(group.gapX, 2),
      gapY: toFinite(group.gapY, 2),
      id: typeof group.id === 'string' ? group.id : createId('group'),
      name:
        typeof group.name === 'string' && group.name
          ? group.name
          : trans('core.documentModel.defaultRepeatGroupName'),
      pageId: group.pageId as string,
      positionMode: group.positionMode === 'flow' ? 'flow' : 'fixed',
    })
  }
  return result
}

function toFinite(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }
  return fallback
}
