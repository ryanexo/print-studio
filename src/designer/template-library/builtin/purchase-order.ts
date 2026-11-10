import type { ElementRegistry } from '@/core/element-registry'
import type { DataSource, ElementNode, PrintDocument } from '@/core/types'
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

/** 页面模板预留的页眉页脚带：上下边距内放标题与页脚，正文表格在内容区内跨页 */
const PAGE_MARGINS = { bottom: 22, left: 12, right: 12, top: 30 }

/** 内容区几何：宽度 = 210 - 左右边距 */
const CONTENT_X = PAGE_MARGINS.left
const CONTENT_WIDTH = A4_PORTRAIT.width - PAGE_MARGINS.left - PAGE_MARGINS.right

/** 对齐常量：页眉信息行/表格纵向节奏（左块左缘、右块右缘与内容区精确对齐） */
const INFO_ROW_Y = 33
const INFO_ROW_HEIGHT = 17
const TABLE_GAP_MM = 3
const ITEMS_TABLE_Y = INFO_ROW_Y + INFO_ROW_HEIGHT + TABLE_GAP_MM
/** 明细表定界框铺满首页内容区剩余高度：表格在定界框内尽可能多渲染，放不下才跨页 */
const ITEMS_TABLE_HEIGHT =
  A4_PORTRAIT.height - PAGE_MARGINS.bottom - ITEMS_TABLE_Y
/** 订单条码：紧贴页眉分隔线下方、右缘对齐内容区，底边与信息行顶边齐平 */
const BARCODE_WIDTH_MM = 40
const BARCODE_HEIGHT_MM = 10
const BARCODE_X = CONTENT_X + CONTENT_WIDTH - BARCODE_WIDTH_MM
const BARCODE_Y = 23

/** 分批交货计划页：标题/二维码齐平行 + 批次卡片循环区块 */
const BATCHES_TITLE_Y = 33
const BATCHES_TITLE_HEIGHT = 18
const CARD_GAP_MM = 5
const CARD_Y = BATCHES_TITLE_Y + BATCHES_TITLE_HEIGHT + CARD_GAP_MM
const CARD_HEIGHT = 17
const CARD_INSET_MM = 2
const CARD_LINE_HEIGHT = 6
const CARD_LINE_GAP_MM = 1
const BATCH_GAP_MM = 6

interface PurchaseOrderItem {
  amount: number
  category: string
  deliveryDate: string
  name: string
  quantity: number
  spec: string
  unit: string
  unitPrice: number
}

interface PurchaseOrderBatch {
  batchNo: string
  content: string
  deliveryDate: string
  quantity: number
  transport: string
}

function documentPageVariable(name: 'pageCount' | 'pageNumber'): string {
  return serializeBindingVariable({
    args: [],
    path: createDocumentVariablePath(name),
  })
}

/** 页脚页码文案「第 x 页 / 共 y 页」（页码为文档内置变量） */
function pageIndicatorText(): string {
  return trans('designer.templateLibrary.purchaseOrderPageText', {
    pageCount: documentPageVariable('pageCount'),
    pageNumber: documentPageVariable('pageNumber'),
  })
}

/** 页面模板「订单页」：页眉标题 + 页脚打印时间与页码，所有输出页共用 */
function createOrderPageTemplate(elements: ElementRegistry) {
  const template = createTemplate(
    trans('designer.templateLibrary.purchaseOrderLayoutName'),
    {
      height: A4_PORTRAIT.height,
      margins: PAGE_MARGINS,
      width: A4_PORTRAIT.width,
    },
  )
  template.page.elements = [
    buildText({
      align: 'center',
      bold: true,
      elements,
      fontSize: 16,
      height: 10,
      lineHeight: 1.3,
      name: trans('designer.templateLibrary.purchaseOrderTitleName'),
      text: trans('designer.templateLibrary.purchaseOrderName'),
      width: CONTENT_WIDTH,
      x: CONTENT_X,
      y: 8,
    }),
    createElement(
      'line',
      {
        height: 0.4,
        name: trans('designer.templateLibrary.purchaseOrderDividerName'),
        points: [
          { x: CONTENT_X, y: 22 },
          { x: CONTENT_X + CONTENT_WIDTH, y: 22 },
        ],
        props: { color: '#222222', dash: 'solid', strokeWidth: 0.4 },
        width: CONTENT_WIDTH,
        x: CONTENT_X,
        y: 22,
      },
      elements,
    ),
    buildText({
      color: '#666666',
      elements,
      fontSize: 7.5,
      height: 4.5,
      name: trans('designer.templateLibrary.purchaseOrderPrintTimeName'),
      text: trans('designer.templateLibrary.purchaseOrderPrintTimeText', {
        now: dateNowVariable('yyyy-MM-dd HH:mm'),
      }),
      width: 100,
      x: CONTENT_X,
      y: 283,
    }),
    buildText({
      align: 'right',
      color: '#666666',
      elements,
      fontSize: 7.5,
      height: 4.5,
      name: trans('designer.templateLibrary.purchaseOrderPageNumberName'),
      text: pageIndicatorText(),
      width: 86,
      x: CONTENT_X + CONTENT_WIDTH - 86,
      y: 283,
    }),
  ]
  return template
}

/** 明细列定义：名称 / 规格型号 / 类别（相邻同类合并）/ 单位 / 数量 / 单价 / 金额 / 交货日期 */
function orderColumns(): TableColumn[] {
  return [
    {
      align: 'left',
      bind: 'name',
      title: trans('designer.templateLibrary.purchaseOrderColumnProduct'),
      width: 2.4,
      wrap: true,
    },
    {
      align: 'center',
      bind: 'spec',
      title: trans('designer.templateLibrary.purchaseOrderColumnSpec'),
      width: 1.3,
    },
    {
      align: 'center',
      bind: 'category',
      mergeSame: true,
      title: trans('designer.templateLibrary.purchaseOrderColumnCategory'),
      width: 1,
    },
    {
      align: 'center',
      bind: 'unit',
      title: trans('designer.templateLibrary.purchaseOrderColumnUnit'),
      width: 0.7,
    },
    {
      align: 'right',
      bind: 'quantity',
      title: trans('designer.templateLibrary.purchaseOrderColumnQuantity'),
      width: 0.9,
    },
    {
      align: 'right',
      bind: 'unitPrice',
      format: { digits: 2, type: 'thousand' },
      title: trans('designer.templateLibrary.purchaseOrderColumnUnitPrice'),
      width: 1.1,
    },
    {
      align: 'right',
      bind: 'amount',
      format: { digits: 2, type: 'thousand' },
      title: trans('designer.templateLibrary.purchaseOrderColumnAmount'),
      width: 1.3,
    },
    {
      align: 'center',
      bind: 'deliveryDate',
      format: { pattern: 'yyyy-MM-dd', type: 'date' },
      title: trans('designer.templateLibrary.purchaseOrderColumnDeliveryDate'),
      width: 1.2,
    },
  ]
}

/** 两级表头：首行分组（物料信息 / 分类 / 价格信息），「交货信息」纵向合并两行 */
function orderHeaderRows(): string[][] {
  return [
    [
      trans('designer.templateLibrary.purchaseOrderGroupProduct'),
      '',
      trans('designer.templateLibrary.purchaseOrderGroupCategory'),
      '',
      trans('designer.templateLibrary.purchaseOrderGroupPrice'),
      '',
      '',
      trans('designer.templateLibrary.purchaseOrderGroupDelivery'),
    ],
    orderColumns().map((column) => {
      return column.title
    }),
  ]
}

function orderHeaderMerges() {
  return [
    { col: 0, colspan: 2, row: 0, rowspan: 1 },
    { col: 2, colspan: 2, row: 0, rowspan: 1 },
    { col: 4, colspan: 3, row: 0, rowspan: 1 },
    { col: 7, colspan: 1, row: 0, rowspan: 2 },
  ]
}

function orderSummary(): TableSummary {
  return {
    columns: {
      0: {
        text: trans('designer.templateLibrary.sampleSummaryLabel'),
        type: 'text',
      },
      4: { type: 'sum' },
      6: { type: 'sum' },
    },
    enabled: true,
    position: 'bottom',
    scope: 'lastPage',
    style: { bold: true },
  }
}

function sampleUnit(
  kind: 'box' | 'carton' | 'pack' | 'piece' | 'roll',
): string {
  const keys = {
    box: 'sampleUnitBox',
    carton: 'sampleUnitCarton',
    pack: 'sampleUnitPack',
    piece: 'sampleUnitPiece',
    roll: 'sampleUnitRoll',
  } as const
  return trans(`designer.templateLibrary.${keys[kind]}`)
}

function sampleCategory(kind: 'hardware' | 'office' | 'packaging'): string {
  const keys = {
    hardware: 'purchaseOrderCategoryHardware',
    office: 'purchaseOrderCategoryOffice',
    packaging: 'purchaseOrderCategoryPackaging',
  } as const
  return trans(`designer.templateLibrary.${keys[kind]}`)
}

function sampleItemName(index: number): string {
  return trans(`designer.templateLibrary.purchaseOrderItem${index}Name`)
}

/** 含中文字符的规格示例走文案键，其余规格保持技术符号字面量 */
function sampleItemSpec(index: number): string {
  const keys = {
    14: 'purchaseOrderSpec12Digit',
    15: 'purchaseOrderSpec12No',
  } as const
  const key = keys[index as 14 | 15]
  return key ? trans(`designer.templateLibrary.${key}`) : ''
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

/** 手写示例明细（单一数据源：表格示例行与数据源 sampleData 共用） */
function basePurchaseOrderItems(): PurchaseOrderItem[] {
  const hardware = sampleCategory('hardware')
  const packaging = sampleCategory('packaging')
  const office = sampleCategory('office')
  const unit = {
    box: sampleUnit('box'),
    carton: sampleUnit('carton'),
    pack: sampleUnit('pack'),
    piece: sampleUnit('piece'),
    roll: sampleUnit('roll'),
  }

  return [
    {
      amount: 170.0,
      category: hardware,
      deliveryDate: '2026-11-20',
      name: sampleItemName(1),
      quantity: 200,
      spec: 'M8×40',
      unit: unit.box,
      unitPrice: 0.85,
    },
    {
      amount: 63.0,
      category: hardware,
      deliveryDate: '2026-11-20',
      name: sampleItemName(2),
      quantity: 150,
      spec: 'M8',
      unit: unit.box,
      unitPrice: 0.42,
    },
    {
      amount: 33.6,
      category: hardware,
      deliveryDate: '2026-11-20',
      name: sampleItemName(3),
      quantity: 120,
      spec: 'M8',
      unit: unit.box,
      unitPrice: 0.28,
    },
    {
      amount: 30.0,
      category: hardware,
      deliveryDate: '2026-11-25',
      name: sampleItemName(4),
      quantity: 120,
      spec: 'M8',
      unit: unit.box,
      unitPrice: 0.25,
    },
    {
      amount: 64.8,
      category: hardware,
      deliveryDate: '2026-11-25',
      name: sampleItemName(5),
      quantity: 180,
      spec: 'M5×16',
      unit: unit.box,
      unitPrice: 0.36,
    },
    {
      amount: 1560.0,
      category: packaging,
      deliveryDate: '2026-11-28',
      name: sampleItemName(6),
      quantity: 60,
      spec: '1608',
      unit: unit.roll,
      unitPrice: 26.0,
    },
    {
      amount: 1480.0,
      category: packaging,
      deliveryDate: '2026-11-28',
      name: sampleItemName(7),
      quantity: 80,
      spec: '500mm',
      unit: unit.roll,
      unitPrice: 18.5,
    },
    {
      amount: 1920.0,
      category: packaging,
      deliveryDate: '2026-12-02',
      name: sampleItemName(8),
      quantity: 20,
      spec: '48mm',
      unit: unit.carton,
      unitPrice: 96.0,
    },
    {
      amount: 1064.0,
      category: packaging,
      deliveryDate: '2026-12-02',
      name: sampleItemName(9),
      quantity: 70,
      spec: '600mm',
      unit: unit.roll,
      unitPrice: 15.2,
    },
    {
      amount: 1536.0,
      category: packaging,
      deliveryDate: '2026-12-05',
      name: sampleItemName(10),
      quantity: 12,
      spec: '40×4',
      unit: unit.carton,
      unitPrice: 128.0,
    },
    {
      amount: 1850.0,
      category: office,
      deliveryDate: '2026-12-08',
      name: sampleItemName(11),
      quantity: 100,
      spec: '70g',
      unit: unit.pack,
      unitPrice: 18.5,
    },
    {
      amount: 960.0,
      category: office,
      deliveryDate: '2026-12-08',
      name: sampleItemName(12),
      quantity: 40,
      spec: '0.5mm',
      unit: unit.box,
      unitPrice: 24.0,
    },
    {
      amount: 612.0,
      category: office,
      deliveryDate: '2026-12-10',
      name: sampleItemName(13),
      quantity: 90,
      spec: '56mm',
      unit: unit.piece,
      unitPrice: 6.8,
    },
    {
      amount: 950.0,
      category: office,
      deliveryDate: '2026-12-10',
      name: sampleItemName(14),
      quantity: 25,
      spec: sampleItemSpec(14),
      unit: unit.piece,
      unitPrice: 38.0,
    },
    {
      amount: 675.0,
      category: office,
      deliveryDate: '2026-12-12',
      name: sampleItemName(15),
      quantity: 30,
      spec: sampleItemSpec(15),
      unit: unit.piece,
      unitPrice: 22.5,
    },
  ]
}

/**
 * 确定性生成补足明细：类别按「五金配件 → 包装材料 → 办公耗材」整段追加，
 * 保持相邻同类成组，跨页续表可演示合并锚点延续。
 */
function generatedPurchaseOrderItems(
  base: PurchaseOrderItem[],
): PurchaseOrderItem[] {
  const unit = {
    box: sampleUnit('box'),
    carton: sampleUnit('carton'),
    pack: sampleUnit('pack'),
    piece: sampleUnit('piece'),
    roll: sampleUnit('roll'),
  }
  const units = [unit.box, unit.carton, unit.pack, unit.piece, unit.roll]
  const dates = [
    '2026-11-20',
    '2026-11-25',
    '2026-12-02',
    '2026-12-08',
    '2026-12-15',
    '2026-12-18',
  ]
  const specs = [
    'M6×20',
    'M10×50',
    'Φ8×30',
    '45×40',
    '60m',
    '80m',
    '120g',
    '0.6mm',
    'A5',
    'B5',
    'Φ12',
    '30×30',
  ]
  const plan = [
    { category: sampleCategory('hardware'), count: 8 },
    { category: sampleCategory('packaging'), count: 8 },
    { category: sampleCategory('office'), count: 7 },
  ]
  const items: PurchaseOrderItem[] = []
  let index = base.length
  for (const { category, count } of plan) {
    for (let n = 0; n < count; n++) {
      index += 1
      const quantity = 40 + ((index * 17) % 360)
      const unitPrice = round2(0.3 + ((index * 11) % 60) / 2)
      items.push({
        amount: round2(quantity * unitPrice),
        category,
        deliveryDate: dates[index % dates.length],
        name: sampleItemName(((index - 1) % 15) + 1),
        quantity,
        spec: specs[index % specs.length],
        unit: units[index % units.length],
        unitPrice,
      })
    }
  }
  return items
}

function purchaseOrderItems(): PurchaseOrderItem[] {
  const base = basePurchaseOrderItems()
  return [...base, ...generatedPurchaseOrderItems(base)]
}

/** 设计时示例行（渲染时被 items 绑定数据替换） */
function orderSampleRows(): string[][] {
  return purchaseOrderItems().map((item) => {
    return [
      item.name,
      item.spec,
      item.category,
      item.unit,
      String(item.quantity),
      item.unitPrice.toFixed(2),
      item.amount.toFixed(2),
      item.deliveryDate,
    ]
  })
}

/** 分批交货计划示例（单一数据源：循环区块卡片与数据源 sampleData 共用） */
function purchaseOrderBatches(): PurchaseOrderBatch[] {
  const road = trans('designer.templateLibrary.purchaseOrderTransportRoad')
  return [
    {
      batchNo: 'PO2026111002-01',
      content: trans('designer.templateLibrary.purchaseOrderBatchContent1'),
      deliveryDate: '2026-11-15',
      quantity: 350,
      transport: road,
    },
    {
      batchNo: 'PO2026111002-02',
      content: trans('designer.templateLibrary.purchaseOrderBatchContent2'),
      deliveryDate: '2026-11-18',
      quantity: 200,
      transport: road,
    },
    {
      batchNo: 'PO2026111002-03',
      content: trans('designer.templateLibrary.purchaseOrderBatchContent3'),
      deliveryDate: '2026-11-22',
      quantity: 180,
      transport: trans('designer.templateLibrary.purchaseOrderTransportRail'),
    },
    {
      batchNo: 'PO2026111002-04',
      content: trans('designer.templateLibrary.purchaseOrderBatchContent4'),
      deliveryDate: '2026-11-26',
      quantity: 260,
      transport: road,
    },
    {
      batchNo: 'PO2026111002-05',
      content: trans('designer.templateLibrary.purchaseOrderBatchContent5'),
      deliveryDate: '2026-12-02',
      quantity: 90,
      transport: trans('designer.templateLibrary.purchaseOrderTransportAir'),
    },
  ]
}

function createOrderInfoElements(elements: ElementRegistry) {
  const supplierText = trans(
    'designer.templateLibrary.purchaseOrderSupplierInfoText',
    {
      contact: '{{ supplier.contact }}',
      name: '{{ supplier.name }}',
      phone: '{{ supplier.phone }}',
    },
  )
  const orderText = trans(
    'designer.templateLibrary.purchaseOrderOrderInfoText',
    {
      orderDate: `{{ order.orderDate | date:${trans('designer.templateLibrary.sampleDatePatternCn')} }}`,
      orderNo: '{{ order.orderNo }}',
      place: '{{ order.deliveryPlace }}',
    },
  )
  return [
    buildText({
      elements,
      fontSize: 9,
      height: INFO_ROW_HEIGHT,
      lineHeight: 1.8,
      name: trans('designer.templateLibrary.purchaseOrderSupplierInfoName'),
      text: supplierText,
      width: 92,
      x: CONTENT_X,
      y: INFO_ROW_Y,
    }),
    buildText({
      elements,
      fontSize: 9,
      height: INFO_ROW_HEIGHT,
      lineHeight: 1.8,
      name: trans('designer.templateLibrary.purchaseOrderOrderInfoName'),
      text: orderText,
      width: 94,
      x: CONTENT_X + CONTENT_WIDTH - 94,
      y: INFO_ROW_Y,
    }),
  ]
}

/** 订单条码：绑定单号，右缘对齐内容区、底边与信息行顶边齐平 */
function createOrderBarcode(elements: ElementRegistry): ElementNode {
  return createElement(
    'barcode',
    {
      height: BARCODE_HEIGHT_MM,
      name: trans('designer.templateLibrary.purchaseOrderBarcodeName'),
      props: {
        background: 'transparent',
        color: '#111111',
        displayValue: false,
        fontSize: 9,
        format: 'CODE128',
        margin: 0,
        value: '{{ order.orderNo }}',
      },
      width: BARCODE_WIDTH_MM,
      x: BARCODE_X,
      y: BARCODE_Y,
    },
    elements,
  )
}

function createOrderItems(elements: ElementRegistry) {
  return createElement(
    'table',
    {
      bindings: { rows: 'items' },
      height: ITEMS_TABLE_HEIGHT,
      name: trans('designer.templateLibrary.purchaseOrderTableName'),
      props: {
        background: '#ffffff',
        borders: documentBorders('#555555'),
        color: '#222222',
        columns: orderColumns(),
        fontFamily: 'Microsoft YaHei',
        fontSize: 9,
        headerAlign: 'center',
        headerBackground: '#f0f0f0',
        headerColor: '#111111',
        headerMerges: orderHeaderMerges(),
        headerRows: orderHeaderRows(),
        headerVAlign: 'middle',
        headerVisible: true,
        headerWrap: true,
        heightMode: 'auto',
        minRowHeightMm: 6.5,
        nullText: '',
        padding: 1.2,
        pagination: {
          crossPage: true,
          fillEmptyRows: false,
          positionMode: 'flow',
          repeatHeader: true,
          rowsPerPage: 0,
        },
        rows: orderSampleRows(),
        stripe: true,
        stripeColor: '#f7f7f7',
        summary: orderSummary(),
      },
      width: CONTENT_WIDTH,
      x: CONTENT_X,
      y: ITEMS_TABLE_Y,
    },
    elements,
  )
}

/** 分批交货计划页：标题与追溯二维码齐平，批次卡片由循环区块按数据源平铺 */
function createBatchesPage(
  elements: ElementRegistry,
  pageTemplateId: string,
): { page: ReturnType<typeof createPage>; repeatGroupIds: string[] } {
  const page = createPage(
    A4_PORTRAIT.width,
    A4_PORTRAIT.height,
    trans('designer.templateLibrary.purchaseOrderBatchesPageName'),
    { margins: PAGE_MARGINS },
  )
  page.templateId = pageTemplateId
  const title = buildText({
    bold: true,
    elements,
    fontSize: 11,
    height: BATCHES_TITLE_HEIGHT,
    name: trans('designer.templateLibrary.purchaseOrderBatchesTitleName'),
    text: trans('designer.templateLibrary.purchaseOrderBatchesTitle'),
    vAlign: 'middle',
    width: 120,
    x: CONTENT_X,
    y: BATCHES_TITLE_Y,
  })
  const qrcode = createElement(
    'qrcode',
    {
      height: BATCHES_TITLE_HEIGHT,
      name: trans('designer.templateLibrary.purchaseOrderQrcodeName'),
      props: {
        background: '#ffffff',
        borderColor: 'transparent',
        borderWidth: 0,
        color: '#111111',
        level: 'M',
        logo: '',
        logoSize: 20,
        margin: 1,
        value: trans('designer.templateLibrary.purchaseOrderTraceText', {
          orderNo: '{{ order.orderNo }}',
        }),
      },
      width: BATCHES_TITLE_HEIGHT,
      x: CONTENT_X + CONTENT_WIDTH - BATCHES_TITLE_HEIGHT,
      y: BATCHES_TITLE_Y,
    },
    elements,
  )
  const cardFrame = createElement(
    'rect',
    {
      height: CARD_HEIGHT,
      name: trans('designer.templateLibrary.purchaseOrderBatchCardName'),
      props: {
        dash: 'solid',
        fill: 'transparent',
        radius: 1,
        stroke: '#999999',
        strokeWidth: 0.3,
      },
      width: CONTENT_WIDTH,
      x: CONTENT_X,
      y: CARD_Y,
    },
    elements,
  )
  const cardLine = (options: {
    name: string
    text: string
    y: number
  }): ElementNode => {
    return buildText({
      color: '#444444',
      elements,
      fontSize: 8.5,
      height: CARD_LINE_HEIGHT,
      lineHeight: 1.4,
      name: options.name,
      text: options.text,
      width: CONTENT_WIDTH - CARD_INSET_MM * 2,
      x: CONTENT_X + CARD_INSET_MM,
      y: options.y,
    })
  }
  const cardLine1 = cardLine({
    name: trans('designer.templateLibrary.purchaseOrderBatchLine1Name'),
    text: trans('designer.templateLibrary.purchaseOrderBatchLine1Text', {
      batchNo: '{{ batchNo }}',
      deliveryDate: '{{ deliveryDate | date:yyyy-MM-dd }}',
      quantity: '{{ quantity }}',
    }),
    y: CARD_Y + CARD_INSET_MM,
  })
  const cardLine2 = cardLine({
    name: trans('designer.templateLibrary.purchaseOrderBatchLine2Name'),
    text: trans('designer.templateLibrary.purchaseOrderBatchLine2Text', {
      content: '{{ content }}',
      transport: '{{ transport }}',
    }),
    y: CARD_Y + CARD_INSET_MM + CARD_LINE_HEIGHT + CARD_LINE_GAP_MM,
  })
  page.elements = [title, qrcode, cardFrame, cardLine1, cardLine2]
  return {
    page,
    repeatGroupIds: [cardFrame.id, cardLine1.id, cardLine2.id],
  }
}

/**
 * 采购订单：页面模板跨页公共内容 + 两级表头 + 类别动态合并 + 每页自动行数跨页续表
 * + 订单条码 + 分批交货计划循环区块 + 追溯二维码。
 */
export function createPurchaseOrderDocument(
  elements: ElementRegistry,
): PrintDocument {
  const pageTemplate = createOrderPageTemplate(elements)
  const page = createPage(
    A4_PORTRAIT.width,
    A4_PORTRAIT.height,
    trans('designer.templateLibrary.purchaseOrderPageName'),
    { margins: PAGE_MARGINS },
  )
  page.templateId = pageTemplate.id
  page.elements = [
    ...createOrderInfoElements(elements),
    createOrderBarcode(elements),
    createOrderItems(elements),
  ]
  const batches = createBatchesPage(elements, pageTemplate.id)
  return {
    dataSources: createPurchaseOrderDataSources(),
    name: trans('designer.templateLibrary.purchaseOrderName'),
    pages: [page, batches.page],
    repeatGroups: [
      {
        collection: 'batches',
        columns: 1,
        direction: 'vertical',
        elementIds: batches.repeatGroupIds,
        gapX: 0,
        gapY: BATCH_GAP_MM,
        id: createId('group'),
        name: trans('designer.templateLibrary.purchaseOrderBatchesGroupName'),
        pageId: batches.page.id,
      },
    ],
    templates: [pageTemplate],
    version: DOCUMENT_VERSION,
  }
}

function createPurchaseOrderDataSources(): DataSource[] {
  return [
    {
      description: trans(
        'designer.templateLibrary.purchaseOrderSupplierDescription',
      ),
      key: 'supplier',
      label: trans('designer.templateLibrary.purchaseOrderSupplierLabel'),
      sampleData: {
        contact: trans('designer.templateLibrary.purchaseOrderSampleContact'),
        name: trans('designer.templateLibrary.purchaseOrderSampleSupplier'),
        phone: '0574-87862358',
      },
      schema: [
        {
          label: trans('designer.templateLibrary.supplierNameField'),
          name: 'name',
          type: 'string',
        },
        {
          label: trans('designer.templateLibrary.supplierContactField'),
          name: 'contact',
          type: 'string',
        },
        {
          label: trans('designer.templateLibrary.supplierPhoneField'),
          name: 'phone',
          type: 'string',
        },
      ],
    },
    {
      description: trans(
        'designer.templateLibrary.purchaseOrderOrderDescription',
      ),
      key: 'order',
      label: trans('designer.templateLibrary.purchaseOrderOrderLabel'),
      sampleData: {
        deliveryPlace: trans(
          'designer.templateLibrary.purchaseOrderSamplePlace',
        ),
        orderDate: '2026-11-10',
        orderNo: 'PO20261110002',
      },
      schema: [
        {
          label: trans('designer.templateLibrary.orderNoField'),
          name: 'orderNo',
          type: 'string',
        },
        {
          label: trans('designer.templateLibrary.orderDateField'),
          name: 'orderDate',
          type: 'date',
        },
        {
          label: trans('designer.templateLibrary.deliveryPlaceField'),
          name: 'deliveryPlace',
          type: 'string',
        },
      ],
    },
    {
      description: trans(
        'designer.templateLibrary.purchaseOrderItemsDescription',
      ),
      key: 'items',
      label: trans('designer.templateLibrary.purchaseOrderItemsLabel'),
      sampleData: purchaseOrderItems(),
      schema: [
        {
          children: orderColumns().map((column) => {
            return {
              label: column.title,
              name: column.bind ?? '',
              type: columnSchemaType(column),
            }
          }),
          label: trans('designer.templateLibrary.purchaseOrderItemsField'),
          name: 'item',
          type: 'array',
        },
      ],
    },
    {
      description: trans(
        'designer.templateLibrary.purchaseOrderBatchesDescription',
      ),
      key: 'batches',
      label: trans('designer.templateLibrary.purchaseOrderBatchesLabel'),
      sampleData: purchaseOrderBatches(),
      schema: [
        {
          label: trans('designer.templateLibrary.purchaseOrderBatchNoField'),
          name: 'batchNo',
          type: 'string',
        },
        {
          label: trans('designer.templateLibrary.purchaseOrderBatchDateField'),
          name: 'deliveryDate',
          type: 'date',
        },
        {
          label: trans(
            'designer.templateLibrary.purchaseOrderBatchContentField',
          ),
          name: 'content',
          type: 'string',
        },
        {
          label: trans(
            'designer.templateLibrary.purchaseOrderBatchQuantityField',
          ),
          name: 'quantity',
          type: 'number',
        },
        {
          label: trans(
            'designer.templateLibrary.purchaseOrderBatchTransportField',
          ),
          name: 'transport',
          type: 'string',
        },
      ],
    },
  ]
}

function columnSchemaType(column: TableColumn): 'date' | 'number' | 'string' {
  if (
    column.bind === 'quantity' ||
    column.bind === 'unitPrice' ||
    column.bind === 'amount'
  ) {
    return 'number'
  }
  if (column.bind === 'deliveryDate') {
    return 'date'
  }
  return 'string'
}
