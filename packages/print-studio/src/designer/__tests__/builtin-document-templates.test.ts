// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'

import type { ElementNode, PrintDocument } from '../../core/types'
import type { TableProps } from '../../elements/table/table-style'

import { buildSampleInput } from '../../core/data-source'
import { findBindingField } from '../../core/data-source-path'
import { expandDocument } from '../../core/document-expand'
import { deserializeDocument } from '../../core/document-model'
import { registerBuiltinElements } from '../../elements'
import { resolveTableMerges } from '../../elements/table/table-merges'
import { trans } from '../../locales/runtime'
import { createBuiltinTemplateProvider } from '../template-library/builtin-templates'

beforeEach(() => {
  registerBuiltinElements()
})

function tl(key: string, params?: Record<string, unknown>): string {
  return trans(`designer.templateLibrary.${key}`, params)
}

/** 与表格 thousand(2) 格式化器独立对照的金额格式（千分位 + 两位小数） */
function formatAmount(value: number): string {
  return value.toLocaleString('en-US', {
    maximumFractionDigits: 2,
    minimumFractionDigits: 2,
  })
}

async function loadDocument(entryId: string): Promise<PrintDocument> {
  const provider = createBuiltinTemplateProvider()
  const listed = provider.list()
  const entries = Array.isArray(listed) ? listed : []
  const entry = entries.find((item) => {
    return item.id === entryId
  })
  if (!entry) {
    throw new Error(`Missing builtin template entry: ${entryId}`)
  }
  return entry.load()
}

function deserialize(raw: PrintDocument): PrintDocument {
  return deserializeDocument(JSON.parse(JSON.stringify(raw))).document
}

function findTable(page: { elements: ElementNode[] }): ElementNode {
  const table = page.elements.find(
    (node) => node.type === 'table' && Array.isArray(node.props.rows),
  )
  if (!table) {
    throw new Error('Expanded page is missing the detail table')
  }
  return table
}

function findNamed(
  page: { elements: ElementNode[] },
  name: string,
): ElementNode {
  const node = page.elements.find((element) => element.name === name)
  if (!node) {
    throw new Error(`Expanded page is missing element: ${name}`)
  }
  return node
}

function summaryValues(table: ElementNode): string[] {
  return (table.props.summary as { values?: string[] }).values ?? []
}

function rowsOf(table: ElementNode): string[][] {
  return table.props.rows as string[][]
}

function computedMerges(table: ElementNode) {
  return resolveTableMerges(table.props as unknown as TableProps)
}

/** 断言元素存在并返回（避免非空断言） */
function required(node: ElementNode | undefined): ElementNode {
  if (!node) {
    throw new Error('Expected element to exist in template')
  }
  return node
}

/** 返回首页使用的页面模板（避免依赖模板列表顺序） */
function getPageTemplate(document: PrintDocument) {
  const template = document.templates?.find((candidate) => {
    return candidate.id === document.pages[0].templateId
  })
  if (!template) {
    throw new Error('Expected template to exist in document')
  }
  return template
}

interface CategoryGroup {
  category: string
  count: number
  start: number
}

/** 票面/单据版心边缘（mm）：发票横版 240×140 内容区与 A4 单据内容区 */
const CONTENT_X_MM = 5.1
const CONTENT_RIGHT_MM = 234.9
const PO_CONTENT_X_MM = 12
const PO_CONTENT_RIGHT_MM = 198

/** 按相邻同类分段切分明细数据（与 mergeRules 动态合并语义一致） */
function contiguousCategoryGroups(
  items: Array<{ category: string }>,
): CategoryGroup[] {
  const groups: CategoryGroup[] = []
  for (const [index, item] of items.entries()) {
    const last = groups[groups.length - 1]
    if (last && last.category === item.category) {
      last.count += 1
    } else {
      groups.push({ category: item.category, count: 1, start: index })
    }
  }
  return groups
}

describe('builtin document templates', () => {
  it('returns independent copies of JSON documents on each load', async () => {
    const first = await loadDocument('builtin.invoice')
    const second = await loadDocument('builtin.invoice')
    first.pages[0].elements[0].name = 'modified'
    expect(second.pages[0].elements[0].name).not.toBe('modified')
  })

  it.each([
    ['builtin.purchaseOrder'],
    ['builtin.costSheet'],
    ['builtin.invoice'],
  ])(
    'round-trips %s through deserialization and expands sample data without warnings',
    async (entryId) => {
      const raw = await loadDocument(entryId)
      const { document, skippedTypes } = deserializeDocument(
        JSON.parse(JSON.stringify(raw)),
      )
      expect(skippedTypes).toEqual([])
      expect(document.name).toBe(raw.name)
      expect(document.dataSources).toEqual(raw.dataSources)
      expect(document.templates?.length).toBeGreaterThanOrEqual(
        raw.templates?.length ?? 0,
      )
      expect(
        expandDocument(document, buildSampleInput(document)).warnings,
      ).toEqual([])
    },
  )

  it.each([
    ['builtin.purchaseOrder', 'items', 'array', 'quantity', 'number'],
    ['builtin.purchaseOrder', 'batches', 'array', 'batchNo', 'string'],
    ['builtin.costSheet', 'costItems', 'array', 'amount', 'number'],
    ['builtin.costSheet', 'costSummary', 'array', 'category', 'string'],
    ['builtin.invoice', 'invoice.items', 'object', 'name', 'string'],
  ])(
    'resolves collection %s / %s and its row fields',
    async (entryId, path, sourceType, field, fieldType) => {
      const document = deserialize(await loadDocument(entryId))
      const sources = document.dataSources ?? []
      expect(findBindingField(sources, path)).toMatchObject({
        field: { type: 'array' },
        source: { type: sourceType },
      })
      expect(findBindingField(sources, field, path)?.field.type).toBe(fieldType)
      expect(findBindingField(sources, `${path}[0].${field}`)?.field.type).toBe(
        fieldType,
      )
    },
  )

  it('auto-fits purchase order rows per page and repeats page template content', async () => {
    const document = deserialize(await loadDocument('builtin.purchaseOrder'))
    const input = buildSampleInput(document) as {
      items: Array<{ amount: number; category: string; quantity: number }>
      order: { orderNo: string }
    }
    const result = expandDocument(document, input)
    const pages = result.document.pages
    // 明细跨页 + 分批交货计划页
    expect(pages).toHaveLength(3)

    // 每页行数按页高自动计算：各页行数之和 = 总行数，首页行数远超旧的 12 行上限
    const tableCounts = pages
      .filter((page) => {
        return page.elements.some((node) => {
          return node.type === 'table'
        })
      })
      .map((page) => {
        return rowsOf(findTable(page)).length
      })
    expect(tableCounts.length).toBe(2)
    expect(tableCounts[0]).toBeGreaterThan(15)
    expect(tableCounts[0] + tableCounts[1]).toBe(input.items.length)

    // 页面模板内容（标题）在续页重复
    const pageTitle = pages[1].elements.find(
      (node) =>
        node.type === 'text' && node.props.text === tl('purchaseOrderName'),
    )
    expect(pageTitle).toBeDefined()

    // 末页合计 = 全量合计（期望值由 sampleData 独立推导）
    const lastTable = findTable(pages[1])
    expect(lastTable.props.headerVisible).toBe(true)
    const expectedQuantity = input.items.reduce(
      (sum, item) => sum + item.quantity,
      0,
    )
    const expectedAmount = input.items.reduce(
      (sum, item) => sum + item.amount,
      0,
    )
    expect(summaryValues(lastTable)[4]).toBe(String(expectedQuantity))
    expect(summaryValues(lastTable)[6]).toBe(formatAmount(expectedAmount))

    // 类别合并组与 sampleData 相邻同类段一致（含跨页锚点延续）
    const groups = contiguousCategoryGroups(input.items)
    const firstTable = findTable(pages[0])
    const chunkSize = rowsOf(firstTable).length
    expect(computedMerges(firstTable)).toEqual(
      groups
        .filter((group) => {
          return group.start < chunkSize
        })
        .map((group) => {
          return {
            col: 2,
            colspan: 1,
            row: group.start,
            rowspan: Math.min(group.count, chunkSize - group.start),
          }
        }),
    )
    const lastStart = input.items.length - tableCounts[1]
    expect(rowsOf(lastTable)[0][2]).toBe(input.items[lastStart].category)

    // 订单条码解析为单号
    const barcode = pages[0].elements.find((node) => {
      return node.type === 'barcode'
    })
    expect(barcode?.props.value).toBe(input.order.orderNo)
  })

  it('lays out delivery batches via the repeat group on a dedicated page', async () => {
    const document = deserialize(await loadDocument('builtin.purchaseOrder'))
    const input = buildSampleInput(document) as {
      batches: Array<{
        batchNo: string
        content: string
        deliveryDate: string
        quantity: number
        transport: string
      }>
      order: { orderNo: string }
    }
    const result = expandDocument(document, input)
    const batchesPage = result.document.pages[2]

    // 每个批次生成一份卡片（外框成员副本数 = 批次数）
    const cardName = tl('purchaseOrderBatchCardName')
    const cards = batchesPage.elements.filter((node) => {
      return node.name === cardName
    })
    expect(cards).toHaveLength(input.batches.length)

    // 卡片文本解析为批次数据（相对路径绑定）
    const line1Name = tl('purchaseOrderBatchLine1Name')
    const firstLine = batchesPage.elements.find((node) => {
      return node.name === line1Name
    })
    expect(firstLine?.props.text).toBe(
      tl('purchaseOrderBatchLine1Text', {
        batchNo: input.batches[0].batchNo,
        deliveryDate: input.batches[0].deliveryDate,
        quantity: String(input.batches[0].quantity),
      }),
    )
    const line2Name = tl('purchaseOrderBatchLine2Name')
    const secondLine = batchesPage.elements.find((node) => {
      return node.name === line2Name
    })
    expect(secondLine?.props.text).toBe(
      tl('purchaseOrderBatchLine2Text', {
        content: input.batches[0].content,
        transport: input.batches[0].transport,
      }),
    )

    // 追溯二维码解析为单号文案
    const qrcode = batchesPage.elements.find((node) => {
      return node.type === 'qrcode'
    })
    expect(qrcode?.props.value).toBe(
      tl('purchaseOrderTraceText', { orderNo: input.order.orderNo }),
    )
  })

  it('flows the cost sheet across pages and follows the summary block after the last chunk', async () => {
    const document = deserialize(await loadDocument('builtin.costSheet'))
    const input = buildSampleInput(document) as {
      costItems: Array<{ amount: number; category: string }>
    }
    const result = expandDocument(document, input)
    const pages = result.document.pages
    // 明细跨两页，汇总区跟随末块
    expect(pages).toHaveLength(2)

    const detail = findTable(pages[0])
    expect(detail.props.mergeRules).toEqual([
      { columns: [0], fields: ['category'], type: 'fields' },
    ])
    // 页 1 行数按页高自动计算（远超旧的 9 行设计）
    const chunkSize = rowsOf(detail).length
    expect(chunkSize).toBeGreaterThan(9)

    // 合并组与 sampleData 类别连续段一致（含跨页截断）
    const groups = contiguousCategoryGroups(input.costItems)
    expect(computedMerges(detail)).toEqual(
      groups
        .filter((group) => {
          // 截断后仅剩单行的分组不构成合并
          return (
            group.start < chunkSize &&
            Math.min(group.count, chunkSize - group.start) > 1
          )
        })
        .map((group) => {
          return {
            col: 0,
            colspan: 1,
            row: group.start,
            rowspan: Math.min(group.count, chunkSize - group.start),
          }
        }),
    )

    // 末页合计 = 全量金额合计（分块时已按全量行预计算）
    const lastTable = findTable(pages[1])
    const totalAmount = input.costItems.reduce(
      (sum, item) => sum + item.amount,
      0,
    )
    expect(summaryValues(lastTable)[5]).toBe(formatAmount(totalAmount))

    // 汇总区与末块底边保持 10mm 间距，成员间保持设计间距 4mm
    const label = findNamed(pages[1], tl('costSheetSummaryLabelName'))
    // 布局坐标统一舍入至 0.01mm，表格自然高度保留三位小数。
    expect(label.y).toBeCloseTo(lastTable.y + lastTable.height + 10, 2)
    const summaryTable = findNamed(pages[1], tl('costSheetSummaryTableName'))
    expect(summaryTable.y - (label.y + label.height)).toBeCloseTo(4, 5)

    // 静态汇总表合并与行数保留
    expect(summaryTable.props.merges).toEqual([
      { col: 2, colspan: 1, row: 2, rowspan: 2 },
      { col: 3, colspan: 1, row: 2, rowspan: 2 },
    ])
    expect(rowsOf(summaryTable)).toHaveLength(4)

    // 页面模板页眉（单号条码）在两页重复
    for (const page of pages) {
      expect(
        page.elements.some((node) => {
          return node.type === 'barcode'
        }),
      ).toBe(true)
    }
  })

  it('renders the invoice ticket at 240x140 and generates full-grid A4 sales list pages', async () => {
    const document = deserialize(await loadDocument('builtin.invoice'))
    const input = buildSampleInput(document) as {
      invoice: {
        items: Array<{ amount: number; name: string; taxAmount: number }>
      }
    }
    const result = expandDocument(document, input)
    const pages = result.document.pages
    // 首页票面横版 240×140，清单页 A4 纵向
    expect(pages[0].width).toBe(240)
    expect(pages[0].height).toBe(140)
    // 50 行样例按 4.5mm 官方行高在单页 A4 清单内满版承接
    expect(pages.length).toBe(2)
    for (const listPage of pages.slice(1)) {
      expect(listPage.width).toBe(210)
      expect(listPage.height).toBe(297)
    }

    // 首页明细折叠为提示行（超限语义保持现状），合计为全量合计
    const homeTable = findTable(pages[0])
    const message = tl('invoiceOverflowMessage')
    expect(rowsOf(homeTable)).toEqual([[message, '', '', '', '', '', '', '']])
    const items = input.invoice.items
    const expectedAmount = items.reduce((sum, item) => sum + item.amount, 0)
    const expectedTax = items.reduce((sum, item) => sum + item.taxAmount, 0)
    expect(summaryValues(homeTable)[5]).toBe(formatAmount(expectedAmount))
    expect(summaryValues(homeTable)[7]).toBe(formatAmount(expectedTax))

    // 清单行高跟随首页官方版式（4.5mm）：50 行样例在单页 A4 满版承接
    const listTables = pages.slice(1).map((page) => {
      return findTable(page)
    })
    expect(listTables.length).toBe(1)
    const listContentBottom = 297 - 24
    const bottoms = listTables.map((table) => {
      return table.y + table.height
    })
    expect(bottoms[0]).toBeLessThanOrEqual(listContentBottom + 0.05)
    const counts = listTables.map((table) => {
      return rowsOf(table).length
    })
    // 满版补行后首页行数 = 全量 50 行 + 1 空行补位
    expect(counts[0]).toBe(items.length + 1)
    // 明细全量承接（空白补行不计入真实行数）
    const realRowCount = (rows: string[][]): number => {
      return rows.filter((row) => {
        return row.some((cell) => {
          return cell !== ''
        })
      }).length
    }
    expect(
      listTables.reduce((sum, table) => sum + realRowCount(rowsOf(table)), 0),
    ).toBe(items.length)
    const lastList = listTables[listTables.length - 1]
    expect(summaryValues(lastList)[5]).toBe(formatAmount(expectedAmount))
    expect(summaryValues(lastList)[7]).toBe(formatAmount(expectedTax))
    for (const listTable of listTables) {
      expect(listTable.props.headerVisible).toBe(true)
    }

    // 合计带与明细表共享一条边线（跟随区块，重叠 0.25 线宽）
    const homeTableBottom = homeTable.y + homeTable.height
    const totalFrame = findNamed(pages[0], tl('invoiceTotalFrameName'))
    expect(totalFrame.y).toBeCloseTo(homeTableBottom - 0.25, 1)

    // 价税合计带分隔线按官方版式：左线与明细表首列右边界对齐，
    // 右线 = 左线 + 大写金额区宽（版式标注 96mm，240/210 等比 ≈ 109.7）
    const columns = homeTable.props.columns as Array<{ width: number }>
    const firstColumnEdge = CONTENT_X_MM + columns[0].width
    const dividers = pages[0].elements
      .filter((node) => {
        return (
          node.type === 'line' && node.name === tl('invoiceTotalDividerName')
        )
      })
      .map((divider) => divider.x)
      .sort((left, right) => left - right)
    expect(dividers[0]).toBeCloseTo(firstColumnEdge, 1)
    expect(dividers[1]).toBeCloseTo(firstColumnEdge + 109.7, 1)
  })

  it('keeps the whole invoice on one page when details fit the threshold', async () => {
    const document = deserialize(await loadDocument('builtin.invoice'))
    const input = buildSampleInput(document) as {
      invoice: { items: unknown[] }
    }
    input.invoice.items = input.invoice.items.slice(0, 6)
    const result = expandDocument(document, input)
    expect(result.document.pages).toHaveLength(1)
    const homeTable = findTable(result.document.pages[0])
    expect(rowsOf(homeTable)).toHaveLength(6)
  })
})

describe('builtin template edge alignment', () => {
  function expectSharedBorder(first: ElementNode, second: ElementNode): void {
    expect(first.y + first.height - second.y).toBeCloseTo(0.25, 5)
  }

  it('keeps invoice ticket bands flush with shared edges and dividers spanning their bands', async () => {
    const document = await loadDocument('builtin.invoice')
    const page = document.pages[0]
    const byName = (name: string): ElementNode => {
      return findNamed(page, tl(name))
    }

    // 通栏元素共享左右边缘
    const fullNames = [
      'invoiceBuyerFrameName',
      'invoiceItemsTableName',
      'invoiceTotalFrameName',
      'invoiceSellerFrameName',
    ]
    for (const name of fullNames) {
      const element = byName(name)
      expect(element.x).toBe(CONTENT_X_MM)
      expect(element.width).toBe(CONTENT_RIGHT_MM - CONTENT_X_MM)
    }

    // 相邻边框重叠一个线宽，避免双倍粗线
    const buyer = byName('invoiceBuyerFrameName')
    const table = byName('invoiceItemsTableName')
    const totalFrame = byName('invoiceTotalFrameName')
    const seller = byName('invoiceSellerFrameName')
    expectSharedBorder(buyer, table)
    expectSharedBorder(table, totalFrame)
    expectSharedBorder(totalFrame, seller)

    // 分隔线端点精确落在所在带上下边缘，且两带分隔线竖向对齐（同一 x）
    const buyerDivider = byName('invoiceBuyerDividerName')
    expect(buyerDivider.y).toBeCloseTo(buyer.y, 5)
    expect(buyerDivider.y + buyerDivider.height).toBeCloseTo(
      buyer.y + buyer.height,
      5,
    )
    const sellerDivider = byName('invoiceSellerDividerName')
    expect(sellerDivider.y).toBeCloseTo(seller.y, 5)
    expect(sellerDivider.y + sellerDivider.height).toBeCloseTo(
      seller.y + seller.height,
      5,
    )
    expect(buyerDivider.x).toBe(sellerDivider.x)

    // 价税合计带两条分隔线都精确跨带
    const totalDividers = page.elements.filter((node) => {
      return node.type === 'line' && node.name === tl('invoiceTotalDividerName')
    })
    expect(totalDividers).toHaveLength(2)
    for (const divider of totalDividers) {
      expect(divider.y).toBeCloseTo(totalFrame.y, 5)
      expect(divider.y + divider.height).toBeCloseTo(
        totalFrame.y + totalFrame.height,
        5,
      )
    }

    // 票据代码、号码、日期和校验码在右侧纵向排列，节距恒定（官方行间距 3mm 等比）
    const headerNames = [
      tl('invoiceCodeName'),
      '发票号码栏',
      tl('invoiceIssueDateName'),
      '校验码栏',
    ]
    const header = headerNames.map((name) => findNamed(page, name))
    for (const [index, element] of header.entries()) {
      expect(element.x + element.width).toBeCloseTo(CONTENT_RIGHT_MM, 5)
      if (index > 0) {
        expect(element.y - header[index - 1].y).toBeCloseTo(7.1, 5)
      }
    }
    for (const name of ['购买方标签', '密码区标签', '销售方标签', '备注标签']) {
      expect(findNamed(page, name).props.color).toBe('#a3785c')
    }

    // 签章带紧贴销售方带下方排布为四段
    // （收款人/复核人/开票人/销售方章）：首段贴内容区左缘，整体不越过票面底边
    const signatureLines = [
      '收款人行',
      '复核人行',
      '开票人行',
      '销售方章行',
    ].map((name) => findNamed(page, name))
    for (const line of signatureLines) {
      expect(line.y - (seller.y + seller.height)).toBeCloseTo(0.25, 5)
      expect(line.y + line.height).toBeLessThanOrEqual(136)
    }
    expect(signatureLines[0].x).toBe(CONTENT_X_MM)
    expect(signatureLines[3].x + signatureLines[3].width).toBeLessThanOrEqual(
      CONTENT_RIGHT_MM,
    )
  })

  it('keeps purchase order header rows, barcode, and batch page blocks edge aligned', async () => {
    const document = await loadDocument('builtin.purchaseOrder')
    const page = document.pages[0]
    const supplier = findNamed(page, tl('purchaseOrderSupplierInfoName'))
    const orderInfo = findNamed(page, tl('purchaseOrderOrderInfoName'))

    // 页眉信息两块同排同高：左块左缘对齐内容区，右块右缘对齐内容区
    expect(supplier.y).toBe(orderInfo.y)
    expect(supplier.height).toBe(orderInfo.height)
    expect(supplier.x).toBe(PO_CONTENT_X_MM)
    expect(orderInfo.x + orderInfo.width).toBeCloseTo(PO_CONTENT_RIGHT_MM, 5)

    // 订单条码右缘对齐内容区，底边与信息行顶边齐平
    const barcode = required(
      page.elements.find((node) => {
        return node.type === 'barcode'
      }),
    )
    expect(barcode.x + barcode.width).toBeCloseTo(PO_CONTENT_RIGHT_MM, 5)
    expect(barcode.y + barcode.height).toBeCloseTo(supplier.y, 5)

    // 明细表与信息行保持统一间距，通栏对齐内容区
    const table = findTable(page)
    expect(table.y).toBeCloseTo(supplier.y + supplier.height + 3, 5)
    expect(table.x).toBe(PO_CONTENT_X_MM)
    expect(table.width).toBe(PO_CONTENT_RIGHT_MM - PO_CONTENT_X_MM)

    // 页面模板：标题/分隔线通栏，页脚两块同排同高且右缘对齐
    const template = getPageTemplate(document).page.elements
    const title = required(
      template.find((node) => {
        return node.name === tl('purchaseOrderTitleName')
      }),
    )
    const divider = required(
      template.find((node) => {
        return node.type === 'line'
      }),
    )
    expect(title.x).toBe(PO_CONTENT_X_MM)
    expect(title.width).toBe(PO_CONTENT_RIGHT_MM - PO_CONTENT_X_MM)
    expect(divider.x).toBe(PO_CONTENT_X_MM)
    expect(divider.width).toBe(PO_CONTENT_RIGHT_MM - PO_CONTENT_X_MM)
    const printTime = required(
      template.find((node) => {
        return node.name === tl('purchaseOrderPrintTimeName')
      }),
    )
    const pageNumber = required(
      template.find((node) => {
        return node.name === tl('purchaseOrderPageNumberName')
      }),
    )
    expect(printTime.y).toBe(pageNumber.y)
    expect(printTime.height).toBe(pageNumber.height)
    expect(pageNumber.x + pageNumber.width).toBeCloseTo(PO_CONTENT_RIGHT_MM, 5)

    // 交货计划页：标题与追溯二维码上下边缘齐平
    const batchesPage = document.pages[1]
    const batchesTitle = findNamed(
      batchesPage,
      tl('purchaseOrderBatchesTitleName'),
    )
    const qrcode = required(
      batchesPage.elements.find((node) => {
        return node.type === 'qrcode'
      }),
    )
    expect(batchesTitle.y).toBe(qrcode.y)
    expect(batchesTitle.height).toBe(qrcode.height)
    expect(qrcode.x + qrcode.width).toBeCloseTo(PO_CONTENT_RIGHT_MM, 5)

    // 批次卡片：外框通栏，文本相对外框左右内缩对称
    const card = findNamed(batchesPage, tl('purchaseOrderBatchCardName'))
    expect(card.x).toBe(PO_CONTENT_X_MM)
    expect(card.width).toBe(PO_CONTENT_RIGHT_MM - PO_CONTENT_X_MM)
    const cardLine = required(
      batchesPage.elements.find((node) => {
        return node.name === tl('purchaseOrderBatchLine1Name')
      }),
    )
    expect(cardLine.x - card.x).toBeCloseTo(
      card.x + card.width - (cardLine.x + cardLine.width),
      5,
    )
    expect(cardLine.y - card.y).toBeGreaterThan(0)
    expect(
      card.y + card.height - (cardLine.y + cardLine.height),
    ).toBeGreaterThan(0)
  })

  it('keeps cost sheet info rows and the summary stack on a uniform rhythm', async () => {
    const document = await loadDocument('builtin.costSheet')
    const page = document.pages[0]

    // 信息两行：同行同高，左块左缘对齐内容区，右块右缘对齐内容区
    const rowPairs = [
      ['costSheetCompanyInfoName', 'costSheetPeriodInfoName'],
      ['costSheetDeptInfoName', 'costSheetSheetNoName'],
    ] as const
    for (const [leftName, rightName] of rowPairs) {
      const left = findNamed(page, tl(leftName))
      const right = findNamed(page, tl(rightName))
      expect(left.y).toBe(right.y)
      expect(left.height).toBe(right.height)
      expect(left.x).toBe(PO_CONTENT_X_MM)
      expect(right.x + right.width).toBeCloseTo(PO_CONTENT_RIGHT_MM, 5)
    }
    const companyRow = findNamed(page, tl('costSheetCompanyInfoName'))
    const deptRow = findNamed(page, tl('costSheetDeptInfoName'))
    expect(deptRow.y - (companyRow.y + companyRow.height)).toBeCloseTo(1, 5)

    // 明细表顶边与信息区保持统一间距，通栏对齐
    const table = findTable(page)
    expect(table.y).toBeCloseTo(deptRow.y + deptRow.height + 1, 5)
    expect(table.x).toBe(PO_CONTENT_X_MM)
    expect(table.width).toBe(PO_CONTENT_RIGHT_MM - PO_CONTENT_X_MM)

    // 汇总区成员按统一 4mm 间距齐平堆叠
    const label = findNamed(page, tl('costSheetSummaryLabelName'))
    const summaryTable = findNamed(page, tl('costSheetSummaryTableName'))
    const notes = findNamed(page, tl('costSheetNotesName'))
    const signature = findNamed(page, tl('costSheetSignatureName'))
    expect(summaryTable.y - (label.y + label.height)).toBeCloseTo(4, 5)
    expect(notes.y - (summaryTable.y + summaryTable.height)).toBeCloseTo(4, 5)
    expect(signature.y - (notes.y + notes.height)).toBeCloseTo(4, 5)

    // 页面模板：标题与单号条码上下边缘齐平，页脚两块同排同高
    const template = getPageTemplate(document).page.elements
    const title = required(
      template.find((node) => {
        return node.name === tl('costSheetTitleName')
      }),
    )
    const barcode = required(
      template.find((node) => {
        return node.type === 'barcode'
      }),
    )
    expect(title.y).toBe(barcode.y)
    expect(title.height).toBe(barcode.height)
    expect(title.x).toBe(PO_CONTENT_X_MM)
    expect(barcode.x + barcode.width).toBeCloseTo(PO_CONTENT_RIGHT_MM, 5)
    const printTime = required(
      template.find((node) => {
        return node.name === tl('costSheetPrintTimeName')
      }),
    )
    const pageNumber = required(
      template.find((node) => {
        return node.name === tl('costSheetPageNumberName')
      }),
    )
    expect(printTime.y).toBe(pageNumber.y)
    expect(printTime.height).toBe(pageNumber.height)
    expect(pageNumber.x + pageNumber.width).toBeCloseTo(PO_CONTENT_RIGHT_MM, 5)
  })
})
