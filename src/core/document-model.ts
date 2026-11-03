/**
 * 文档模型的操作函数：创建、查找、克隆、序列化校验。
 * 保持纯函数，便于在任何环境（不依赖 Vue）中使用。
 */

import type {
  DataSource,
  DataSourceField,
  ElementNode,
  PageNode,
  PrintDocument,
  RepeatGroup,
} from './types'
import { elementRegistry } from './element-registry'
import { normalizeDataSources } from './data-source'

export const DOCUMENT_VERSION = '1.0'

let idCounter = 0

export function createId(prefix = 'id'): string {
  idCounter += 1
  const random = Math.random().toString(36).slice(2, 8)
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}-${random}`
}

export function createPage(width = 210, height = 297, name?: string): PageNode {
  return {
    id: createId('page'),
    name: name ?? '页面',
    width,
    height,
    background: '#ffffff',
    elements: [],
    guides: [],
  }
}

export function createElement(type: string, overrides: Partial<ElementNode> = {}): ElementNode {
  const definition = elementRegistry.get(type)
  if (!definition) {
    throw new Error(`未注册的元素类型: ${type}`)
  }
  return {
    id: createId('el'),
    type,
    name: definition.label,
    x: 0,
    y: 0,
    width: definition.defaultSize.width,
    height: definition.defaultSize.height,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    props: definition.createProps(),
    ...overrides,
  }
}

export function cloneElement(node: ElementNode): ElementNode {
  return {
    ...node,
    props: JSON.parse(JSON.stringify(node.props)),
  }
}

export function findElement(doc: PrintDocument, id: string): { page: PageNode, node: ElementNode, index: number } | null {
  for (const page of doc.pages) {
    const index = page.elements.findIndex(item => item.id === id)
    if (index >= 0) {
      return { page, node: page.elements[index], index }
    }
  }
  return null
}

/** 首次运行的示例文档：内置数据源与绑定演示，打开即看到数据驱动模板的完整用法 */
export function createSeedDocument(): PrintDocument {
  const page = createPage(210, 297, '页面 1')
  page.elements = [
    createElement('text', {
      name: '标题',
      x: 20,
      y: 16,
      width: 170,
      height: 14,
      props: {
        text: '出 库 单',
        fontFamily: 'Microsoft YaHei',
        fontSize: 22,
        fontWeight: '700',
        textAlign: 'center',
        verticalAlign: 'middle',
        color: '#111111',
      },
    }),
    createElement('line', {
      name: '分隔线',
      x: 20,
      y: 34,
      width: 170,
      height: 1,
      props: { color: '#222222', strokeWidth: 0.5, dash: 'solid' },
    }),
    createElement('text', {
      name: '单据信息',
      x: 20,
      y: 40,
      width: 170,
      height: 12,
      props: {
        text: '单号：{{ data.orderNo }}\n日期：{{ data.date | date:yyyy-MM-dd }}\n客户：{{ customer.name }}（{{ customer.phone }}）',
        fontFamily: 'Microsoft YaHei',
        fontSize: 10,
        lineHeight: 1.6,
        color: '#333333',
      },
    }),
    createElement('table', {
      name: '明细表格',
      x: 20,
      y: 82,
      width: 170,
      height: 42,
      bindings: { rows: 'items' },
      props: {
        columns: [
          { title: '货品名称', width: 2, align: 'left', bind: 'name' },
          { title: '数量', width: 1, align: 'center', bind: 'quantity' },
          { title: '金额(元)', width: 1.2, align: 'right', bind: 'amount' },
        ],
        rows: [
          ['热敏打印纸 80×80', '2', '100.00'],
          ['碳带', '3', '200.00'],
          ['扫码枪 HD-200', '1', '299.00'],
        ],
        headerVisible: true,
        headerBackground: '#f0f0f0',
        headerColor: '#111111',
        color: '#222222',
        borderColor: '#999999',
        borderWidth: 0.2,
        fontSize: 9,
        stripe: true,
        stripeColor: '#f7f7f7',
        padding: 1.5,
      },
    }),
    createElement('qrcode', {
      name: '单据二维码',
      x: 160,
      y: 246,
      width: 26,
      height: 26,
      props: { value: '{{ data.orderNo }}', level: 'M', color: '#111111', background: '#ffffff', margin: 1 },
    }),
    createElement('text', {
      name: '备注',
      x: 20,
      y: 250,
      width: 120,
      height: 20,
      props: {
        text: '备注：\n1. 收货时请当场验收；\n2. 如有问题请在三日内联系客服。',
        fontSize: 9,
        lineHeight: 1.5,
        color: '#555555',
      },
    }),
    createElement('text', {
      name: '页脚',
      x: 20,
      y: 282,
      width: 170,
      height: 6,
      props: {
        text: '第 1 页 · 由 Print Studio 生成',
        fontSize: 7.5,
        textAlign: 'center',
        color: '#999999',
      },
    }),
  ]
  return {
    version: DOCUMENT_VERSION,
    name: '未命名模板',
    pages: [page],
    dataSources: createSeedDataSources(),
    repeatGroups: [],
  }
}

/** 种子文档的示例数据源：结构与需求示例 input 对应（input.data / input.customer / input.items） */
function createSeedDataSources(): DataSource[] {
  return [
    {
      key: 'data',
      label: '单据信息',
      description: '单据头字段：单号、日期、金额等',
      schema: [
        { name: 'orderNo', label: '单号', type: 'string' },
        { name: 'description', label: '摘要', type: 'string' },
        { name: 'amount', label: '合计金额', type: 'number' },
        { name: 'date', label: '单据日期', type: 'date' },
      ],
      sampleData: {
        orderNo: 'SO202611030001',
        description: '采购订单',
        amount: 1280.5,
        date: '2026-11-03',
      },
    },
    {
      key: 'customer',
      label: '客户信息',
      description: '客户联系信息',
      schema: [
        { name: 'name', label: '客户名称', type: 'string' },
        { name: 'phone', label: '联系电话', type: 'string' },
      ],
      sampleData: {
        name: '某某科技有限公司',
        phone: '13800000000',
      },
    },
    {
      key: 'items',
      label: '明细列表',
      description: '数组数据源：表格行绑定 / 循环区块都使用它',
      schema: [
        {
          name: 'item',
          label: '明细项',
          type: 'array',
          children: [
            { name: 'name', label: '货品名称', type: 'string' },
            { name: 'quantity', label: '数量', type: 'number' },
            { name: 'amount', label: '金额', type: 'number' },
          ],
        },
      ],
      sampleData: [
        { name: '热敏打印纸 80×80', quantity: 2, amount: 100 },
        { name: '碳带', quantity: 3, amount: 200 },
        { name: '扫码枪 HD-200', quantity: 1, amount: 299 },
      ],
    },
  ]
}

/**
 * 反序列化外部 JSON：宽容校验 + 字段补全 + 剔除未注册的元素类型。
 * 返回 { document, skippedTypes }，调用方据此提示用户。
 */
export function deserializeDocument(raw: unknown): { document: PrintDocument, skippedTypes: string[] } {
  if (!raw || typeof raw !== 'object') {
    throw new Error('不是有效的文档 JSON')
  }
  const source = raw as Partial<PrintDocument>
  if (!Array.isArray(source.pages) || source.pages.length === 0) {
    throw new Error('文档缺少页面数据')
  }
  const skippedTypes: string[] = []
  const pages: PageNode[] = []
  source.pages.forEach((rawPage, pageIndex) => {
    const page: PageNode = {
      id: typeof rawPage?.id === 'string' ? rawPage.id : createId('page'),
      name: typeof rawPage?.name === 'string' ? rawPage.name : `页面 ${pageIndex + 1}`,
      width: toFinite(rawPage?.width, 210),
      height: toFinite(rawPage?.height, 297),
      background: typeof rawPage?.background === 'string' ? rawPage.background : '#ffffff',
      elements: [],
      guides: [],
    }
    if (Array.isArray(rawPage?.guides)) {
      for (const guide of rawPage.guides) {
        if (guide && typeof guide === 'object' && typeof guide.orientation === 'string') {
          page.guides.push({
            id: typeof guide.id === 'string' ? guide.id : createId('guide'),
            orientation: guide.orientation === 'vertical' ? 'vertical' : 'horizontal',
            position: toFinite(guide.position, 0),
          })
        }
      }
    }
    if (Array.isArray(rawPage?.elements)) {
      for (const rawNode of rawPage.elements) {
        if (!rawNode || typeof rawNode !== 'object' || typeof rawNode.type !== 'string') {
          continue
        }
        const definition = elementRegistry.get(rawNode.type)
        if (!definition) {
          if (!skippedTypes.includes(rawNode.type)) {
            skippedTypes.push(rawNode.type)
          }
          continue
        }
        const base = createElement(rawNode.type)
        page.elements.push({
          id: typeof rawNode.id === 'string' ? rawNode.id : base.id,
          type: rawNode.type,
          name: typeof rawNode.name === 'string' ? rawNode.name : definition.label,
          x: toFinite(rawNode.x, 0),
          y: toFinite(rawNode.y, 0),
          width: toFinite(rawNode.width, definition.defaultSize.width),
          height: toFinite(rawNode.height, definition.defaultSize.height),
          rotation: toFinite(rawNode.rotation, 0),
          opacity: toFinite(rawNode.opacity, 1),
          visible: rawNode.visible !== false,
          locked: rawNode.locked === true,
          props: { ...base.props, ...(rawNode.props && typeof rawNode.props === 'object' ? rawNode.props : {}) },
          bindings: rawNode.bindings && typeof rawNode.bindings === 'object'
            ? Object.fromEntries(
              Object.entries(rawNode.bindings).filter(([, value]) => typeof value === 'string'),
            )
            : undefined,
        })
      }
    }
    pages.push(page)
  })
  return {
    document: {
      version: DOCUMENT_VERSION,
      name: typeof source.name === 'string' && source.name ? source.name : '未命名模板',
      pages,
      dataSources: normalizeDataSources(Array.isArray(source.dataSources) ? source.dataSources as DataSource[] : []),
      repeatGroups: deserializeRepeatGroups(source.repeatGroups, pages),
    },
    skippedTypes,
  }
}

/** 宽容恢复循环区块：丢弃指向不存在元素 / 页面的区块 */
function deserializeRepeatGroups(raw: unknown, pages: PageNode[]): RepeatGroup[] {
  if (!Array.isArray(raw)) {
    return []
  }
  const result: RepeatGroup[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') {
      continue
    }
    const group = item as Partial<RepeatGroup>
    const pageExists = pages.some(page => page.id === group.pageId)
    const elementIds = Array.isArray(group.elementIds)
      ? group.elementIds.filter(id =>
          typeof id === 'string' && pages.some(page => page.id === group.pageId && page.elements.some(node => node.id === id)),
        )
      : []
    if (!pageExists || elementIds.length === 0 || typeof group.collection !== 'string' || !group.collection) {
      continue
    }
    result.push({
      id: typeof group.id === 'string' ? group.id : createId('group'),
      name: typeof group.name === 'string' && group.name ? group.name : '循环区块',
      pageId: group.pageId as string,
      collection: group.collection,
      elementIds,
      direction: group.direction === 'grid' ? 'grid' : 'vertical',
      gapY: toFinite(group.gapY, 2),
      gapX: toFinite(group.gapX, 2),
      columns: Math.max(1, Math.trunc(toFinite(group.columns, 2))),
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
