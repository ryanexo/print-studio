/**
 * 文档模型的操作函数：创建、查找、克隆、序列化校验。
 * 保持纯函数，便于在任何环境（不依赖 Vue）中使用。
 */

import type {
  DataSource,
  ElementNode,
  Guide,
  PageNode,
  PrintDocument,
  RepeatGroup,
} from './types'

import { normalizeDataSources } from './data-source'
import { elementRegistry } from './element-registry'
import { DesignerException } from './errors'
import { pointsNodePatch } from './geometry'

export const DOCUMENT_VERSION = '1.0'

let idCounter = 0

export function createId(prefix = 'id'): string {
  idCounter += 1
  const random = Math.random().toString(36).slice(2, 8)
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}-${random}`
}

export function createPage(
  width = 210,
  height = 297,
  name?: string,
  overrides: Partial<
    Pick<PageNode, 'background' | 'height' | 'name' | 'width'>
  > = {},
): PageNode {
  return {
    background: '#ffffff',
    elements: [],
    guides: [],
    height,
    id: createId('page'),
    name: name ?? '页面',
    width,
    ...overrides,
  }
}

export function createElement(
  type: string,
  overrides: Partial<ElementNode> = {},
): ElementNode {
  const definition = elementRegistry.get(type)
  if (!definition) {
    throw new Error(`未注册的元素类型: ${type}`)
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
  return normalizeNodePoints(node, definition)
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
  for (const page of doc.pages) {
    const index = page.elements.findIndex((item) => item.id === id)
    if (index >= 0) {
      return { index, node: page.elements[index], page }
    }
  }
  return null
}

/** 首次运行的示例文档：内置数据源与绑定演示，打开即看到数据驱动模板的完整用法 */
export function createSeedDocument(): PrintDocument {
  const page = createPage(210, 297, '页面 1')
  page.elements = [
    createElement('text', {
      height: 14,
      name: '标题',
      props: {
        color: '#111111',
        fontFamily: 'Microsoft YaHei',
        fontSize: 22,
        fontWeight: '700',
        text: '出 库 单',
        textAlign: 'center',
        verticalAlign: 'middle',
      },
      width: 170,
      x: 20,
      y: 16,
    }),
    createElement('line', {
      height: 1,
      name: '分隔线',
      props: { color: '#222222', dash: 'solid', strokeWidth: 0.5 },
      width: 170,
      x: 20,
      y: 34,
    }),
    createElement('text', {
      height: 12,
      name: '单据信息',
      props: {
        color: '#333333',
        fontFamily: 'Microsoft YaHei',
        fontSize: 10,
        lineHeight: 1.6,
        text: '单号：{{ data.orderNo }}\n日期：{{ data.date | date:yyyy-MM-dd }}\n客户：{{ customer.name }}（{{ customer.phone }}）',
      },
      width: 170,
      x: 20,
      y: 40,
    }),
    createElement('table', {
      bindings: { rows: 'items' },
      height: 42,
      name: '明细表格',
      props: {
        borderColor: '#999999',
        borderWidth: 0.2,
        color: '#222222',
        columns: [
          { align: 'left', bind: 'name', title: '货品名称', width: 2 },
          { align: 'center', bind: 'quantity', title: '数量', width: 1 },
          { align: 'right', bind: 'amount', title: '金额(元)', width: 1.2 },
        ],
        fontSize: 9,
        headerBackground: '#f0f0f0',
        headerColor: '#111111',
        headerVisible: true,
        padding: 1.5,
        rows: [
          ['热敏打印纸 80×80', '2', '100.00'],
          ['碳带', '3', '200.00'],
          ['扫码枪 HD-200', '1', '299.00'],
        ],
        stripe: true,
        stripeColor: '#f7f7f7',
      },
      width: 170,
      x: 20,
      y: 82,
    }),
    createElement('qrcode', {
      height: 26,
      name: '单据二维码',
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
      name: '备注',
      props: {
        color: '#555555',
        fontSize: 9,
        lineHeight: 1.5,
        text: '备注：\n1. 收货时请当场验收；\n2. 如有问题请在三日内联系客服。',
      },
      width: 120,
      x: 20,
      y: 250,
    }),
    createElement('text', {
      height: 6,
      name: '页脚',
      props: {
        color: '#999999',
        fontSize: 7.5,
        text: '第 1 页 · 由 Print Studio 生成',
        textAlign: 'center',
      },
      width: 170,
      x: 20,
      y: 282,
    }),
  ]
  return {
    dataSources: createSeedDataSources(),
    name: '未命名模板',
    pages: [page],
    repeatGroups: [],
    version: DOCUMENT_VERSION,
  }
}

/** 种子文档的示例数据源：结构与需求示例 input 对应（input.data / input.customer / input.items） */
function createSeedDataSources(): DataSource[] {
  return [
    {
      description: '单据头字段：单号、日期、金额等',
      key: 'data',
      label: '单据信息',
      sampleData: {
        amount: 1280.5,
        date: '2026-11-03',
        description: '采购订单',
        orderNo: 'SO202611030001',
      },
      schema: [
        { label: '单号', name: 'orderNo', type: 'string' },
        { label: '摘要', name: 'description', type: 'string' },
        { label: '合计金额', name: 'amount', type: 'number' },
        { label: '单据日期', name: 'date', type: 'date' },
      ],
    },
    {
      description: '客户联系信息',
      key: 'customer',
      label: '客户信息',
      sampleData: {
        name: '某某科技有限公司',
        phone: '13800000000',
      },
      schema: [
        { label: '客户名称', name: 'name', type: 'string' },
        { label: '联系电话', name: 'phone', type: 'string' },
      ],
    },
    {
      description: '数组数据源：表格行绑定 / 循环区块都使用它',
      key: 'items',
      label: '明细列表',
      sampleData: [
        { amount: 100, name: '热敏打印纸 80×80', quantity: 2 },
        { amount: 200, name: '碳带', quantity: 3 },
        { amount: 299, name: '扫码枪 HD-200', quantity: 1 },
      ],
      schema: [
        {
          children: [
            { label: '货品名称', name: 'name', type: 'string' },
            { label: '数量', name: 'quantity', type: 'number' },
            { label: '金额', name: 'amount', type: 'number' },
          ],
          label: '明细项',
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
export function deserializeDocument(raw: unknown): {
  document: PrintDocument
  skippedTypes: string[]
} {
  if (!raw || typeof raw !== 'object') {
    throw new DesignerException('打开失败：不是有效的模板文件', {
      code: 'document.invalid',
    })
  }
  const source = raw as Partial<PrintDocument>
  if (!Array.isArray(source.pages) || source.pages.length === 0) {
    throw new DesignerException('打开失败：文档缺少页面数据', {
      code: 'document.no-pages',
    })
  }
  const skippedTypes: string[] = []
  const pages = source.pages.map((rawPage, pageIndex) =>
    deserializePage(rawPage, pageIndex, skippedTypes),
  )

  return {
    document: {
      dataSources: normalizeDataSources(
        Array.isArray(source.dataSources)
          ? (source.dataSources as DataSource[])
          : [],
      ),
      name:
        typeof source.name === 'string' && source.name
          ? source.name
          : '未命名模板',
      pages,
      repeatGroups: deserializeRepeatGroups(source.repeatGroups, pages),
      version: DOCUMENT_VERSION,
    },
    skippedTypes,
  }
}

function deserializePage(
  raw: null | Partial<PageNode>,
  index: number,
  skippedTypes: string[],
): PageNode {
  const page: PageNode = {
    background:
      typeof raw?.background === 'string' ? raw.background : '#ffffff',
    elements: [],
    guides: deserializeGuides(raw?.guides),
    height: toFinite(raw?.height, 297),
    id: typeof raw?.id === 'string' ? raw.id : createId('page'),
    name: typeof raw?.name === 'string' ? raw.name : `页面 ${index + 1}`,
    width: toFinite(raw?.width, 210),
  }

  if (Array.isArray(raw?.elements)) {
    for (const rawNode of raw.elements) {
      const node = deserializeElement(rawNode, skippedTypes)
      if (node) {
        page.elements.push(node)
      }
    }
  }

  return page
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
): ElementNode | undefined {
  if (
    !raw ||
    typeof raw !== 'object' ||
    !('type' in raw) ||
    typeof raw.type !== 'string'
  ) {
    return undefined
  }

  const definition = elementRegistry.get(raw.type)
  if (!definition) {
    if (!skippedTypes.includes(raw.type)) {
      skippedTypes.push(raw.type)
    }
    return undefined
  }

  const source = raw as Partial<ElementNode>
  const base = createElement(raw.type)
  const node: ElementNode = {
    bindings: deserializeBindings(source.bindings),
    height: toFinite(source.height, definition.defaultSize.height),
    id: typeof source.id === 'string' ? source.id : base.id,
    locked: source.locked === true,
    name: typeof source.name === 'string' ? source.name : definition.label,
    opacity: toFinite(source.opacity, 1),
    props: {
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
        typeof group.name === 'string' && group.name ? group.name : '循环区块',
      pageId: group.pageId as string,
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
