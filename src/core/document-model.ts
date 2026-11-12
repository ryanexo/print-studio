/**
 * 文档模型的操作函数：创建、查找、克隆、序列化校验。
 * 保持纯函数，便于在任何环境（不依赖 Vue）中使用。
 */

import { v7 as uuidv7 } from 'uuid'

import { trans } from '@/locales/runtime'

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

import { normalizeDataSources } from './data-source'
import { deserializeElementGroups, pruneElementGroups } from './element-group'
import { elementRegistry } from './element-registry'
import { constrainElementSize } from './element-transform'
import { describeError, DesignerException } from './errors'
import { pruneFollowBlocks } from './follow-block'
import { pointsNodePatch } from './geometry'
import {
  copyPageExtensions,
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

export const DOCUMENT_VERSION = '1.0'

export function createId(prefix = 'id'): string {
  return `${prefix}-${uuidv7()}`
}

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
export const NO_TEMPLATE_ID = 'template-none'

/** 内置空白模板：不可删除；无背景（页面沿用自身背景）且初始无内容，可被编辑 */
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

function isTemplateEnabled(
  template: PageTemplate,
  pageNumber: number,
): boolean {
  return (
    pageNumber <= 0 ||
    (pageNumber % 2 === 0 ? template.evenPages : template.oddPages) !== false
  )
}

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

export function getTemplatePages(template: PageTemplate): PageNode[] {
  if (template.facingPages && template.evenPage) {
    return [template.evenPage, template.page]
  }
  return [template.page]
}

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
  // 点驱动元素缺点集时按旧定界框迁移（seed 文档 / 外部数据等所有创建路径统一兜底）
  normalizeNodePoints(node, definition)
  // 属性归一化：数据模型演进时补默认值 / 迁移旧字段（幂等）
  node.props = definition.normalizeProps?.(node.props) ?? node.props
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

/** 点驱动节点缺 points 时按定义的 migrateRect 补齐并同步包围盒；其余节点原样返回 */
export function normalizeNodePoints(
  node: ElementNode,
  definition = elementRegistry.get(node.type),
): ElementNode {
  if (definition?.pointBased && !Array.isArray(node.points)) {
    const points = definition.pointBased.migrateRect
      ? definition.pointBased.migrateRect(node)
      : [
          { x: node.x, y: node.y + node.height / 2 },
          { x: node.x + node.width, y: node.y + node.height / 2 },
        ]
    Object.assign(node, pointsNodePatch(node, points))
  }
  return node
}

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

/** 解析页面应用的页面模板；无引用时解析到内置空白模板，悬空引用视为未应用 */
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
    const mergeable =
      template !== undefined &&
      (template.background !== undefined ||
        template.page.elements.length > 0 ||
        template.page.margins !== undefined ||
        page.margins !== undefined ||
        page.width !== template.page.width ||
        page.height !== template.page.height)
    if (!template || !mergeable) {
      return page
    }
    const templateElements = template.page.elements.map((node) => {
      const clone = cloneElement(node)
      clone.id = createId('el')
      return resolveElement(clone)
    })
    return {
      ...resolvePageLayout(template.page),
      background: template.background ?? page.background,
      elements: [...templateElements, ...page.elements],
      guides: page.guides,
      id: page.id,
      name: page.name,
    }
  })
  return { ...doc, pages, templates: undefined }
}

/** 首次运行的示例文档：内置数据源与绑定演示，打开即看到数据驱动模板的完整用法 */
export function createSeedDocument(): PrintDocument {
  const page = createPage(210, 297, trans('core.documentModel.initialPageName'))
  page.elements = [
    createElement('text', {
      height: 14,
      name: trans('core.documentModel.sampleTitleName'),
      props: {
        color: '#111111',
        fontFamily: 'Microsoft YaHei',
        fontSize: 22,
        fontWeight: '700',
        text: trans('core.documentModel.sampleTitleContent'),
        textAlign: 'center',
        verticalAlign: 'middle',
      },
      width: 170,
      x: 20,
      y: 16,
    }),
    createElement('line', {
      height: 1,
      name: trans('core.documentModel.sampleDividerName'),
      props: { color: '#222222', dash: 'solid', strokeWidth: 0.5 },
      width: 170,
      x: 20,
      y: 34,
    }),
    createElement('text', {
      height: 12,
      name: trans('core.documentModel.sampleOrderInfoName'),
      props: {
        color: '#333333',
        fontFamily: 'Microsoft YaHei',
        fontSize: 10,
        lineHeight: 1.6,
        text: trans('core.documentModel.sampleOrderInfoContent'),
      },
      width: 170,
      x: 20,
      y: 40,
    }),
    createElement('table', {
      bindings: { rows: 'items' },
      name: trans('core.documentModel.sampleTableName'),
      props: {
        borders: {
          headerBottom: { color: '#555555', style: 'solid', width: 0.4 },
          inner: { color: '#999999', style: 'solid', width: 0.2 },
          mode: 'all',
          outer: { color: '#555555', style: 'solid', width: 0.3 },
        },
        color: '#222222',
        columns: [
          {
            align: 'left',
            bind: 'name',
            title: trans('core.documentModel.sampleProductColumn'),
            width: 2,
          },
          {
            align: 'center',
            bind: 'quantity',
            title: trans('core.documentModel.sampleQuantityColumn'),
            width: 1,
          },
          {
            align: 'right',
            bind: 'amount',
            format: { digits: 2, type: 'thousand' },
            title: trans('core.documentModel.sampleAmountColumn'),
            width: 1.2,
          },
        ],
        fontSize: 9,
        headerBackground: '#f0f0f0',
        headerColor: '#111111',
        headerVisible: true,
        heightMode: 'auto',
        minRowHeightMm: 0,
        nullText: '',
        padding: 1.5,
        rows: [
          [trans('core.documentModel.samplePaperProduct'), '2', '100'],
          [trans('core.documentModel.sampleRibbonProduct'), '3', '200'],
          [trans('core.documentModel.sampleScannerProduct'), '1', '299'],
        ],
        stripe: true,
        stripeColor: '#f7f7f7',
        summary: {
          columns: {
            0: {
              text: trans('core.documentModel.sampleSummaryLabel'),
              type: 'text',
            },
            2: { type: 'sum' },
          },
          enabled: true,
          position: 'bottom',
          scope: 'lastPage',
          style: { bold: true },
        },
      },
      width: 170,
      x: 20,
      y: 82,
    }),
    createElement('qrcode', {
      height: 26,
      name: trans('core.documentModel.sampleQrCodeName'),
      props: {
        background: '#ffffff',
        color: '#111111',
        level: 'M',
        margin: 1,
        value: '{{ data.orderNo }}',
      },
      width: 26,
      x: 160,
      y: 246,
    }),
    createElement('text', {
      height: 20,
      name: trans('core.documentModel.sampleNotesName'),
      props: {
        color: '#555555',
        fontSize: 9,
        lineHeight: 1.5,
        text: trans('core.documentModel.sampleNotesContent'),
      },
      width: 120,
      x: 20,
      y: 250,
    }),
    createElement('text', {
      height: 6,
      name: trans('core.documentModel.sampleFooterName'),
      props: {
        color: '#999999',
        fontSize: 7.5,
        text: trans('core.documentModel.sampleFooterContent'),
        textAlign: 'center',
      },
      width: 170,
      x: 20,
      y: 282,
    }),
  ]
  return {
    dataSources: createSeedDataSources(),
    name: trans('core.documentModel.defaultDocumentName'),
    pages: [page],
    parserVersion: INITIAL_PARSER_VERSION,
    repeatGroups: [],
    templates: [createBlankTemplate()],
    version: DOCUMENT_VERSION,
  }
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
          children: [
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
          label: trans('core.documentModel.itemsField'),
          name: 'item',
          type: 'array',
        },
      ],
    },
  ]
}

/**
 * 反序列化外部 JSON：宽容校验 + 字段补全 + 剔除未注册的元素类型。
 * 返回 { document, skippedTypes }，调用方据此提示用户。
 */
export function deserializeDocument(
  raw: unknown,
  elements: ElementRegistry = elementRegistry,
): {
  document: PrintDocument
  skippedTypes: string[]
} {
  if (!raw || typeof raw !== 'object') {
    throw new DesignerException(trans('core.documentModel.invalidDocument'), {
      code: 'document.invalid',
    })
  }
  const source = raw as Partial<PrintDocument>
  if (!Array.isArray(source.pages) || source.pages.length === 0) {
    throw new DesignerException(trans('core.documentModel.missingPages'), {
      code: 'document.no-pages',
    })
  }
  const skippedTypes: string[] = []
  const hasLegacyPages =
    !Array.isArray(source.templates) || source.templates.length === 0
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
    let normalizedPage = hasMissingTemplate
      ? { ...rawPage, templateId: undefined }
      : rawPage
    if (
      hasLegacyPages &&
      (normalizedPage?.templateId === undefined ||
        normalizedPage.templateId === BLANK_TEMPLATE_ID)
    ) {
      normalizedPage = { ...normalizedPage, templateId: NO_TEMPLATE_ID }
    }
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
    dataSources: normalizeDataSources(
      Array.isArray(source.dataSources)
        ? (source.dataSources as DataSource[])
        : [],
    ),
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
  for (const container of [...iterateElementContainers(document)]) {
    for (const node of container.elements) {
      copyPageExtensions(document, node, node, elements)
      reconcilePageExtensions(document, node, elements)
    }
  }
  pruneFollowBlocks(document)
  prunePageExtensions(document, elements)
  pruneElementGroups(document)
  return { document, skippedTypes }
}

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
    props: definition.normalizeProps?.({
      ...base.props,
      ...(source.props && typeof source.props === 'object' ? source.props : {}),
    }) ?? {
      ...base.props,
      ...(source.props && typeof source.props === 'object' ? source.props : {}),
    },
    rotation: toFinite(source.rotation, 0),
    type: raw.type,
    visible: source.visible !== false,
    width: toFinite(source.width, definition.defaultSize.width),
    x: toFinite(source.x, 0),
    y: toFinite(source.y, 0),
  }

  if (definition.pointBased) {
    restoreNodePoints(node, source.points)
  }
  Object.assign(
    node,
    constrainElementSize(node, { width: node.width }, elements),
  )

  return node
}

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
    normalizeNodePoints(node)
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
      typeof group.collection !== 'string' ||
      !group.collection
    ) {
      continue
    }
    result.push({
      collection: group.collection,
      columns: Math.max(1, Math.trunc(toFinite(group.columns, 2))),
      direction: group.direction === 'grid' ? 'grid' : 'vertical',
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
