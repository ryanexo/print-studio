import type { ElementRegistry } from '@/core/element-registry'
import type {
  DataSource,
  DataSourceField,
  ElementNode,
  LayoutTarget,
  PrintDocument,
} from '@/core/types'
import type { TableColumn, TableSummary } from '@/elements/table/table-style'

import {
  createDocumentVariablePath,
  serializeBindingVariable,
} from '@/core/binding-expression'
import {
  createElement,
  createId,
  createPage,
  createTemplate,
  DOCUMENT_VERSION,
} from '@/core/document-model'
import { trans } from '@/locales/runtime'

import { buildText, dateNowVariable, documentBorders } from './shared'

/** A4 纵向（mm） */
const A4_PORTRAIT = { height: 297, width: 210 }

/** 发票页边距：版心紧贴纸面，还原真实票面 */
const PAGE_MARGINS = { bottom: 10, left: 10, right: 10, top: 10 }

const CONTENT_X = PAGE_MARGINS.left
const CONTENT_WIDTH = A4_PORTRAIT.width - PAGE_MARGINS.left - PAGE_MARGINS.right

/** 购买方/密码区 与 销售方/备注 带的竖分隔线位置 */
const PARTY_DIVIDER_X = CONTENT_X + 127
/** 价税合计带的两个竖分隔线位置：标签列 / 大写金额列 / 小写金额列 */
const TOTAL_DIVIDER_LEFT_X = CONTENT_X + 40
const TOTAL_DIVIDER_RIGHT_X = CONTENT_X + 135

/** 明细表格顶部：标题、号码区与购买方带依次排布 */
const ITEMS_TABLE_Y = 68

interface InvoiceItem {
  amount: number
  name: string
  quantity: number
  spec: string
  taxAmount: number
  taxRate: string
  unit: string
  unitPrice: number
}

function invoiceColumns(): TableColumn[] {
  return [
    {
      align: 'left',
      bind: 'name',
      title: trans('designer.templateLibrary.invoiceColumnProduct'),
      width: 3,
      wrap: true,
    },
    {
      align: 'center',
      bind: 'spec',
      title: trans('designer.templateLibrary.invoiceColumnSpec'),
      width: 1.1,
    },
    {
      align: 'center',
      bind: 'unit',
      title: trans('designer.templateLibrary.invoiceColumnUnit'),
      width: 0.7,
    },
    {
      align: 'right',
      bind: 'quantity',
      title: trans('designer.templateLibrary.invoiceColumnQuantity'),
      width: 0.9,
    },
    {
      align: 'right',
      bind: 'unitPrice',
      format: { digits: 2, type: 'thousand' },
      title: trans('designer.templateLibrary.invoiceColumnUnitPrice'),
      width: 1.1,
    },
    {
      align: 'right',
      bind: 'amount',
      format: { digits: 2, type: 'thousand' },
      title: trans('designer.templateLibrary.invoiceColumnAmount'),
      width: 1.4,
    },
    {
      align: 'center',
      bind: 'taxRate',
      title: trans('designer.templateLibrary.invoiceColumnTaxRate'),
      width: 1.1,
      wrap: true,
    },
    {
      align: 'right',
      bind: 'taxAmount',
      format: { digits: 2, type: 'thousand' },
      title: trans('designer.templateLibrary.invoiceColumnTaxAmount'),
      width: 1.3,
    },
  ]
}

function invoiceSummary(): TableSummary {
  return {
    columns: {
      0: {
        text: trans('designer.templateLibrary.sampleSummaryLabel'),
        type: 'text',
      },
      5: { type: 'sum' },
      7: { type: 'sum' },
    },
    enabled: true,
    position: 'bottom',
    scope: 'lastPage',
    style: { bold: true },
  }
}

function sampleUnit(kind: 'pack' | 'piece' | 'roll' | 'set'): string {
  const keys = {
    pack: 'sampleUnitPack',
    piece: 'sampleUnitPiece',
    roll: 'sampleUnitRoll',
    set: 'sampleUnitSet',
  } as const
  return trans(`designer.templateLibrary.${keys[kind]}`)
}

function sampleItemName(index: number): string {
  return trans(`designer.templateLibrary.invoiceItem${index}Name`)
}

/** 示例发票明细（表格示例行与数据源 sampleData 共用），20 行确保预览演示超限清单 */
function invoiceItems(): InvoiceItem[] {
  const pack = sampleUnit('pack')
  const piece = sampleUnit('piece')
  const roll = sampleUnit('roll')
  const set = sampleUnit('set')

  return [
    { amount: 250.0, name: sampleItemName(1), quantity: 20, spec: '57×50', taxAmount: 32.5, taxRate: '13%', unit: pack, unitPrice: 12.5 },
    { amount: 252.0, name: sampleItemName(2), quantity: 15, spec: '80×80', taxAmount: 32.76, taxRate: '13%', unit: pack, unitPrice: 16.8 },
    { amount: 740.0, name: sampleItemName(3), quantity: 40, spec: '70g×500', taxAmount: 96.2, taxRate: '13%', unit: pack, unitPrice: 18.5 },
    { amount: 380.0, name: sampleItemName(4), quantity: 10, spec: '80g×500', taxAmount: 49.4, taxRate: '13%', unit: pack, unitPrice: 38.0 },
    { amount: 550.0, name: sampleItemName(5), quantity: 25, spec: '241×3', taxAmount: 71.5, taxRate: '13%', unit: pack, unitPrice: 22.0 },
    { amount: 270.0, name: sampleItemName(6), quantity: 15, spec: '241×2', taxAmount: 35.1, taxRate: '13%', unit: pack, unitPrice: 18.0 },
    { amount: 780.0, name: sampleItemName(7), quantity: 30, spec: 'A4×100', taxAmount: 101.4, taxRate: '13%', unit: pack, unitPrice: 26.0 },
    { amount: 504.0, name: sampleItemName(8), quantity: 12, spec: 'A4×200', taxAmount: 65.52, taxRate: '13%', unit: pack, unitPrice: 42.0 },
    { amount: 1044.0, name: sampleItemName(9), quantity: 18, spec: '110×300', taxAmount: 135.72, taxRate: '13%', unit: roll, unitPrice: 58.0 },
    { amount: 860.0, name: sampleItemName(10), quantity: 10, spec: '110×300', taxAmount: 111.8, taxRate: '13%', unit: roll, unitPrice: 86.0 },
    { amount: 736.0, name: sampleItemName(11), quantity: 8, spec: '60×300', taxAmount: 95.68, taxRate: '13%', unit: roll, unitPrice: 92.0 },
    { amount: 2754.0, name: sampleItemName(12), quantity: 6, spec: 'CF218A', taxAmount: 358.02, taxRate: '13%', unit: piece, unitPrice: 459.0 },
    { amount: 2690.0, name: sampleItemName(13), quantity: 10, spec: '88A', taxAmount: 349.7, taxRate: '13%', unit: piece, unitPrice: 269.0 },
    { amount: 712.0, name: sampleItemName(14), quantity: 8, spec: '680', taxAmount: 92.56, taxRate: '13%', unit: piece, unitPrice: 89.0 },
    { amount: 3840.0, name: sampleItemName(15), quantity: 3, spec: 'T200', taxAmount: 499.2, taxRate: '13%', unit: set, unitPrice: 1280.0 },
    { amount: 3120.0, name: sampleItemName(16), quantity: 2, spec: 'T300', taxAmount: 405.6, taxRate: '13%', unit: set, unitPrice: 1560.0 },
    { amount: 2280.0, name: sampleItemName(17), quantity: 1, spec: 'L300', taxAmount: 296.4, taxRate: '13%', unit: set, unitPrice: 2280.0 },
    { amount: 1430.0, name: sampleItemName(18), quantity: 5, spec: 'X620', taxAmount: 185.9, taxRate: '13%', unit: set, unitPrice: 286.0 },
    { amount: 1260.0, name: sampleItemName(19), quantity: 4, spec: 'C400', taxAmount: 163.8, taxRate: '13%', unit: piece, unitPrice: 315.0 },
    { amount: 1136.0, name: sampleItemName(20), quantity: 2, spec: 'B800', taxAmount: 147.68, taxRate: '13%', unit: set, unitPrice: 568.0 },
  ]
}

function invoiceSampleRows(): string[][] {
  return invoiceItems().map((item) => {
    return [
      item.name,
      item.spec,
      item.unit,
      String(item.quantity),
      item.unitPrice.toFixed(2),
      item.amount.toFixed(2),
      item.taxRate,
      item.taxAmount.toFixed(2),
    ]
  })
}

/** 竖向分隔线（点驱动）：真实票面的栏内分栏 */
function createVerticalLine(
  elements: ElementRegistry,
  options: { name: string; x: number; y1: number; y2: number },
): ElementNode {
  return createElement(
    'line',
    {
      height: options.y2 - options.y1,
      name: options.name,
      points: [
        { x: options.x, y: options.y1 },
        { x: options.x, y: options.y2 },
      ],
      props: { color: '#000000', dash: 'solid', strokeWidth: 0.3 },
      width: 0.01,
      x: options.x,
      y: options.y1,
    },
    elements,
  )
}

/** 分栏带外框（真实票面的分栏边框） */
function createBandFrame(
  elements: ElementRegistry,
  options: { height: number; name: string; y: number },
): ElementNode {
  return createElement(
    'rect',
    {
      height: options.height,
      name: options.name,
      props: {
        dash: 'solid',
        fill: 'transparent',
        radius: 0,
        stroke: '#000000',
        strokeWidth: 0.3,
      },
      width: CONTENT_WIDTH,
      x: CONTENT_X,
      y: options.y,
    },
    elements,
  )
}

function invoiceText(
  elements: ElementRegistry,
  options: {
    align?: 'center' | 'left' | 'right'
    bold?: boolean
    fontSize?: number
    height: number
    letterSpacing?: number
    lineHeight?: number
    name: string
    text: string
    vAlign?: 'bottom' | 'middle' | 'top'
    width: number
    x: number
    y: number
  },
): ElementNode {
  return buildText({
    align: options.align,
    bold: options.bold,
    color: '#000000',
    elements,
    fontFamily: 'SimSun',
    fontSize: options.fontSize ?? 8.5,
    height: options.height,
    letterSpacing: options.letterSpacing,
    lineHeight: options.lineHeight,
    name: options.name,
    text: options.text,
    vAlign: options.vAlign,
    width: options.width,
    x: options.x,
    y: options.y,
  })
}

/**
 * 明细表格：发票首页与销货清单模板共用同一列结构
 * （超限续表与汇总列索引按列序对应，两表列定义必须一致）。
 */
function createItemsTable(
  elements: ElementRegistry,
  options: {
    bindings?: { rows: string }
    name: string
    overflow?: Record<string, unknown>
    pagination: Record<string, unknown>
    rows: string[][]
    summary: TableSummary
    y: number
  },
): ElementNode {
  return createElement(
    'table',
    {
      bindings: options.bindings,
      height: 150,
      name: options.name,
      props: {
        background: '#ffffff',
        borders: documentBorders('#000000'),
        color: '#000000',
        columns: invoiceColumns(),
        fontFamily: 'SimSun',
        fontSize: 9,
        headerBackground: '#ffffff',
        headerColor: '#000000',
        headerVisible: true,
        heightMode: 'auto',
        minRowHeightMm: 6.5,
        nullText: '',
        overflow: options.overflow ?? {
          elementId: '',
          enabled: false,
          message: trans('designer.templateLibrary.invoiceOverflowMessage'),
          scope: 'all',
          templateId: '',
          threshold: 8,
        },
        padding: 1.2,
        pagination: options.pagination,
        rows: options.rows,
        stripe: false,
        summary: options.summary,
      },
      width: CONTENT_WIDTH,
      x: CONTENT_X,
      y: options.y,
    },
    elements,
  )
}

/**
 * 销货清单页面模板（超限模板）：清单页眉每页重复、目标明细表承接完整明细。
 * 返回模板与目标表格 id（首页明细表的 overflow.elementId 引用）。
 */
function createSalesListLayout(elements: ElementRegistry): {
  targetId: string
  template: ReturnType<typeof createTemplate>
} {
  const template = createTemplate(
    trans('designer.templateLibrary.invoiceListLayoutName'),
    {
      height: A4_PORTRAIT.height,
      margins: { bottom: 24, left: 10, right: 10, top: 12 },
      width: A4_PORTRAIT.width,
    },
  )
  const pageCount = serializeBindingVariable({
    args: [],
    path: createDocumentVariablePath('pageCount'),
  })
  const pageNumber = serializeBindingVariable({
    args: [],
    path: createDocumentVariablePath('pageNumber'),
  })
  const target = createItemsTable(elements, {
    bindings: { rows: 'invoice.items' },
    name: trans('designer.templateLibrary.invoiceListTableName'),
    pagination: {
      crossPage: true,
      fillEmptyRows: false,
      positionMode: 'fixed',
      repeatHeader: true,
      rowsPerPage: 12,
    },
    rows: invoiceSampleRows(),
    summary: {
      columns: {},
      enabled: true,
      position: 'bottom',
      scope: 'lastPage',
      style: { bold: true },
    },
    y: 27,
  })
  template.page.elements = [
    invoiceText(elements, {
      align: 'center',
      bold: true,
      fontSize: 15,
      height: 9,
      lineHeight: 1.3,
      name: trans('designer.templateLibrary.invoiceListTitleName'),
      text: trans('designer.templateLibrary.invoiceListTitle'),
      width: CONTENT_WIDTH,
      x: CONTENT_X,
      y: 6,
    }),
    invoiceText(elements, {
      height: 4.5,
      name: trans('designer.templateLibrary.invoiceListBuyerInfoName'),
      text: trans('designer.templateLibrary.invoiceListBuyerText', {
        buyer: '{{ invoice.buyerName }}',
        seller: '{{ invoice.sellerName }}',
      }),
      width: 120,
      x: CONTENT_X,
      y: 16.5,
    }),
    invoiceText(elements, {
      align: 'right',
      height: 4.5,
      name: trans('designer.templateLibrary.invoiceListNoInfoName'),
      text:
        trans('designer.templateLibrary.invoiceListNoText', {
          code: '{{ invoice.invoiceCode }}',
          no: '{{ invoice.invoiceNo }}',
        }) +
        '　' +
        trans('designer.templateLibrary.invoiceListPagesText', {
          pageCount,
          pageNumber,
        }),
      width: 150,
      x: CONTENT_X + CONTENT_WIDTH - 150,
      y: 21.5,
    }),
    target,
    invoiceText(elements, {
      height: 5,
      name: trans('designer.templateLibrary.invoiceListFooterName'),
      text: trans('designer.templateLibrary.invoiceListFooterText', {
        preparer: '{{ invoice.preparer }}',
        receiver: '{{ invoice.receiver }}',
        shipper: '{{ invoice.shipper }}',
      }),
      width: CONTENT_WIDTH,
      x: CONTENT_X,
      y: 277,
    }),
  ]
  return { targetId: target.id, template }
}

/** 发票首页票面：标题、号码区、购买方/密码区、明细表、价税合计、销售方/备注、签章行 */
export function createInvoiceDocument(elements: ElementRegistry): PrintDocument {
  const { targetId, template } = createSalesListLayout(elements)
  const page = createPage(
    A4_PORTRAIT.width,
    A4_PORTRAIT.height,
    trans('designer.templateLibrary.invoicePageName'),
    { margins: PAGE_MARGINS },
  )
  const itemsTable = createItemsTable(elements, {
    bindings: { rows: 'invoice.items' },
    name: trans('designer.templateLibrary.invoiceItemsTableName'),
    overflow: {
      elementId: targetId,
      enabled: true,
      message: trans('designer.templateLibrary.invoiceOverflowMessage'),
      scope: 'all',
      templateId: template.id,
      threshold: 8,
    },
    pagination: {
      crossPage: false,
      fillEmptyRows: false,
      positionMode: 'fixed',
      repeatHeader: false,
      rowsPerPage: 0,
    },
    rows: invoiceSampleRows(),
    summary: invoiceSummary(),
    y: ITEMS_TABLE_Y,
  })

  /**
   * 价税合计带设计位置：紧贴 20 行示例明细的自然高度底部；
   * 渲染时通过跟随区块贴合明细表实际底部（含超限收缩后的位置）。
   */
  const totalBandY = 215
  const sellerBandY = totalBandY + 9
  const followMembers = [
    ...buildTotalBand(elements, totalBandY),
    ...buildSellerBand(elements, sellerBandY),
    invoiceText(elements, {
      fontSize: 9,
      height: 5,
      name: trans('designer.templateLibrary.invoiceSignatureName'),
      text: trans('designer.templateLibrary.invoiceSignatureText', {
        drawer: '{{ invoice.drawer }}',
        payee: '{{ invoice.payee }}',
        reviewer: '{{ invoice.reviewer }}',
      }),
      width: CONTENT_WIDTH,
      x: CONTENT_X,
      y: sellerBandY + 33,
    }),
  ]
  page.elements = [
    invoiceText(elements, {
      align: 'center',
      bold: true,
      fontSize: 20,
      height: 11,
      letterSpacing: 2,
      lineHeight: 1.3,
      name: trans('designer.templateLibrary.invoiceTitleName'),
      text: trans('designer.templateLibrary.invoiceName'),
      width: CONTENT_WIDTH,
      x: CONTENT_X,
      y: 14,
    }),
    invoiceText(elements, {
      height: 4.5,
      name: trans('designer.templateLibrary.invoiceCodeName'),
      text: trans('designer.templateLibrary.invoiceCodeText', {
        code: '{{ invoice.invoiceCode }}',
      }),
      width: 80,
      x: CONTENT_X,
      y: 27,
    }),
    invoiceText(elements, {
      align: 'right',
      height: 4.5,
      name: trans('designer.templateLibrary.invoiceIssueDateName'),
      text: trans('designer.templateLibrary.invoiceDateText', {
        date: dateNowVariable(trans('designer.templateLibrary.sampleDatePatternCn')),
      }),
      width: 80,
      x: CONTENT_X + CONTENT_WIDTH - 80,
      y: 27,
    }),
    invoiceText(elements, {
      height: 4.5,
      name: trans('designer.templateLibrary.invoiceNoName'),
      text: trans('designer.templateLibrary.invoiceNoText', {
        no: '{{ invoice.invoiceNo }}',
      }),
      width: 80,
      x: CONTENT_X,
      y: 32,
    }),
    createBandFrame(elements, {
      height: 30,
      name: trans('designer.templateLibrary.invoiceBuyerFrameName'),
      y: 38,
    }),
    createVerticalLine(elements, {
      name: trans('designer.templateLibrary.invoiceBuyerDividerName'),
      x: PARTY_DIVIDER_X,
      y1: 38,
      y2: ITEMS_TABLE_Y,
    }),
    buildBuyerInfoText(elements),
    buildCipherZoneText(elements),
    itemsTable,
    ...followMembers,
  ]

  return {
    dataSources: createInvoiceDataSources(),
    followBlocks: [
      {
        elementIds: followMembers.map((node) => {
          return node.id
        }),
        gap: 0,
        id: createId('block'),
        name: trans('designer.templateLibrary.invoiceFollowBlockName'),
        pageId: page.id,
        target: { id: itemsTable.id, kind: 'element' } satisfies LayoutTarget,
      },
    ],
    name: trans('designer.templateLibrary.invoiceName'),
    pages: [page],
    repeatGroups: [],
    templates: [template],
    version: DOCUMENT_VERSION,
  }
}

function buildBuyerInfoText(elements: ElementRegistry): ElementNode {
  return invoiceText(elements, {
    height: 28,
    lineHeight: 1.65,
    name: trans('designer.templateLibrary.invoiceBuyerInfoName'),
    text: trans('designer.templateLibrary.invoiceBuyerInfoText', {
      address: '{{ invoice.buyerAddress }}',
      bank: '{{ invoice.buyerBank }}',
      name: '{{ invoice.buyerName }}',
      taxId: '{{ invoice.buyerTaxId }}',
    }),
    vAlign: 'top',
    width: PARTY_DIVIDER_X - CONTENT_X - 2,
    x: CONTENT_X + 1,
    y: 39,
  })
}

function buildCipherZoneText(elements: ElementRegistry): ElementNode {
  return invoiceText(elements, {
    fontSize: 9,
    height: 26,
    letterSpacing: 1,
    lineHeight: 1.8,
    name: trans('designer.templateLibrary.invoiceCipherZoneName'),
    text: trans('designer.templateLibrary.invoiceCipherText'),
    vAlign: 'middle',
    width: CONTENT_X + CONTENT_WIDTH - PARTY_DIVIDER_X - 2,
    x: PARTY_DIVIDER_X + 1,
    y: 40,
  })
}

function buildTotalBand(elements: ElementRegistry, y: number): ElementNode[] {
  return [
    createBandFrame(elements, {
      height: 9,
      name: trans('designer.templateLibrary.invoiceTotalFrameName'),
      y,
    }),
    createVerticalLine(elements, {
      name: trans('designer.templateLibrary.invoiceTotalDividerName'),
      x: TOTAL_DIVIDER_LEFT_X,
      y1: y,
      y2: y + 9,
    }),
    createVerticalLine(elements, {
      name: trans('designer.templateLibrary.invoiceTotalDividerName'),
      x: TOTAL_DIVIDER_RIGHT_X,
      y1: y,
      y2: y + 9,
    }),
    invoiceText(elements, {
      height: 5,
      name: trans('designer.templateLibrary.invoiceTotalLabelName'),
      text: trans('designer.templateLibrary.invoiceTotalUpperLabel'),
      width: TOTAL_DIVIDER_LEFT_X - CONTENT_X - 2,
      x: CONTENT_X + 1,
      y: y + 2,
    }),
    invoiceText(elements, {
      height: 5,
      name: trans('designer.templateLibrary.invoiceTotalWordsName'),
      text: '{{ invoice.totalInWords }}',
      width: TOTAL_DIVIDER_RIGHT_X - TOTAL_DIVIDER_LEFT_X - 2,
      x: TOTAL_DIVIDER_LEFT_X + 1,
      y: y + 2,
    }),
    invoiceText(elements, {
      height: 5,
      name: trans('designer.templateLibrary.invoiceTotalFigureName'),
      text: trans('designer.templateLibrary.invoiceTotalLowerText', {
        amount: '{{ invoice.totalAmount | currency:¥:2 }}',
      }),
      width: CONTENT_X + CONTENT_WIDTH - TOTAL_DIVIDER_RIGHT_X - 2,
      x: TOTAL_DIVIDER_RIGHT_X + 1,
      y: y + 2,
    }),
  ]
}

function buildSellerBand(elements: ElementRegistry, y: number): ElementNode[] {
  return [
    createBandFrame(elements, {
      height: 30,
      name: trans('designer.templateLibrary.invoiceSellerFrameName'),
      y,
    }),
    createVerticalLine(elements, {
      name: trans('designer.templateLibrary.invoiceSellerDividerName'),
      x: PARTY_DIVIDER_X,
      y1: y,
      y2: y + 30,
    }),
    invoiceText(elements, {
      height: 28,
      lineHeight: 1.65,
      name: trans('designer.templateLibrary.invoiceSellerInfoName'),
      text: trans('designer.templateLibrary.invoiceSellerInfoText', {
        address: '{{ invoice.sellerAddress }}',
        bank: '{{ invoice.sellerBank }}',
        name: '{{ invoice.sellerName }}',
        taxId: '{{ invoice.sellerTaxId }}',
      }),
      vAlign: 'top',
      width: PARTY_DIVIDER_X - CONTENT_X - 2,
      x: CONTENT_X + 1,
      y: y + 1,
    }),
    invoiceText(elements, {
      height: 28,
      lineHeight: 1.65,
      name: trans('designer.templateLibrary.invoiceRemarkName'),
      text: trans('designer.templateLibrary.invoiceRemarkText', {
        remark: '{{ invoice.remark }}',
      }),
      vAlign: 'top',
      width: CONTENT_X + CONTENT_WIDTH - PARTY_DIVIDER_X - 2,
      x: PARTY_DIVIDER_X + 1,
      y: y + 1,
    }),
  ]
}

function createInvoiceDataSources(): DataSource[] {
  return [
    {
      description: trans('designer.templateLibrary.invoiceSourceDescription'),
      key: 'invoice',
      label: trans('designer.templateLibrary.invoiceSourceLabel'),
      sampleData: {
        buyerAddress: trans('designer.templateLibrary.invoiceSampleBuyerAddress'),
        buyerBank: trans('designer.templateLibrary.invoiceSampleBuyerBank'),
        buyerName: trans('designer.templateLibrary.invoiceSampleBuyerName'),
        buyerTaxId: '91110108MA01C3XY2A',
        drawer: trans('designer.templateLibrary.invoiceSampleDrawer'),
        invoiceCode: '042032100210',
        invoiceNo: '23675489',
        issueDate: '2026-11-08',
        items: invoiceItems(),
        payee: trans('designer.templateLibrary.invoiceSamplePayee'),
        preparer: trans('designer.templateLibrary.invoiceSamplePreparer'),
        receiver: trans('designer.templateLibrary.invoiceSampleReceiver'),
        remark: trans('designer.templateLibrary.invoiceSampleRemark'),
        reviewer: trans('designer.templateLibrary.invoiceSampleReviewer'),
        sellerAddress: trans(
          'designer.templateLibrary.invoiceSampleSellerAddress',
        ),
        sellerBank: trans('designer.templateLibrary.invoiceSampleSellerBank'),
        sellerName: trans('designer.templateLibrary.invoiceSampleSellerName'),
        sellerTaxId: '91310115MA1K35XY0B',
        shipper: trans('designer.templateLibrary.invoiceSampleShipper'),
        totalAmount: 28914.44,
        totalInWords: trans(
          'designer.templateLibrary.invoiceSampleTotalInWords',
        ),
      },
      schema: createInvoiceSchemaFields(),
    },
  ]
}

function createInvoiceSchemaFields(): DataSourceField[] {
  const fields: DataSourceField[] = [
    {
      label: trans('designer.templateLibrary.invoiceFieldInvoiceCode'),
      name: 'invoiceCode',
      type: 'string',
    },
    {
      label: trans('designer.templateLibrary.invoiceFieldInvoiceNo'),
      name: 'invoiceNo',
      type: 'string',
    },
    {
      label: trans('designer.templateLibrary.invoiceFieldIssueDate'),
      name: 'issueDate',
      type: 'date',
    },
    {
      label: trans('designer.templateLibrary.invoiceFieldBuyerName'),
      name: 'buyerName',
      type: 'string',
    },
    {
      label: trans('designer.templateLibrary.invoiceFieldBuyerTaxId'),
      name: 'buyerTaxId',
      type: 'string',
    },
    {
      label: trans('designer.templateLibrary.invoiceFieldBuyerAddress'),
      name: 'buyerAddress',
      type: 'string',
    },
    {
      label: trans('designer.templateLibrary.invoiceFieldBuyerBank'),
      name: 'buyerBank',
      type: 'string',
    },
    {
      label: trans('designer.templateLibrary.invoiceFieldSellerName'),
      name: 'sellerName',
      type: 'string',
    },
    {
      label: trans('designer.templateLibrary.invoiceFieldSellerTaxId'),
      name: 'sellerTaxId',
      type: 'string',
    },
    {
      label: trans('designer.templateLibrary.invoiceFieldSellerAddress'),
      name: 'sellerAddress',
      type: 'string',
    },
    {
      label: trans('designer.templateLibrary.invoiceFieldSellerBank'),
      name: 'sellerBank',
      type: 'string',
    },
    {
      label: trans('designer.templateLibrary.invoiceFieldRemark'),
      name: 'remark',
      type: 'string',
    },
    {
      label: trans('designer.templateLibrary.invoiceFieldTotalAmount'),
      name: 'totalAmount',
      type: 'number',
    },
    {
      label: trans('designer.templateLibrary.invoiceFieldTotalInWords'),
      name: 'totalInWords',
      type: 'string',
    },
    {
      label: trans('designer.templateLibrary.invoiceFieldPayee'),
      name: 'payee',
      type: 'string',
    },
    {
      label: trans('designer.templateLibrary.invoiceFieldReviewer'),
      name: 'reviewer',
      type: 'string',
    },
    {
      label: trans('designer.templateLibrary.invoiceFieldDrawer'),
      name: 'drawer',
      type: 'string',
    },
    {
      label: trans('designer.templateLibrary.invoiceFieldShipper'),
      name: 'shipper',
      type: 'string',
    },
    {
      label: trans('designer.templateLibrary.invoiceFieldPreparer'),
      name: 'preparer',
      type: 'string',
    },
    {
      label: trans('designer.templateLibrary.invoiceFieldReceiver'),
      name: 'receiver',
      type: 'string',
    },
  ]
  fields.push({
    children: invoiceColumns().map((column) => {
      return {
        label: column.title,
        name: column.bind ?? '',
        type: columnSchemaType(column),
      }
    }),
    label: trans('designer.templateLibrary.invoiceItemsField'),
    name: 'items',
    type: 'array',
  })
  return fields
}

function columnSchemaType(column: TableColumn): 'date' | 'number' | 'string' {
  if (
    column.bind === 'quantity' ||
    column.bind === 'unitPrice' ||
    column.bind === 'amount' ||
    column.bind === 'taxAmount'
  ) {
    return 'number'
  }
  return 'string'
}
