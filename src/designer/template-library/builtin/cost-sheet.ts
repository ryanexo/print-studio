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

/** 页面模板预留的页眉页脚带：标题与单号条码在上边距，打印时间与页码在下边距 */
const PAGE_MARGINS = { bottom: 16, left: 12, right: 12, top: 16 }

const CONTENT_X = PAGE_MARGINS.left
const CONTENT_WIDTH = A4_PORTRAIT.width - PAGE_MARGINS.left - PAGE_MARGINS.right

/** 对齐常量：信息行两行 + 明细表 + 汇总区（跟随区块成员）按统一间距齐平堆叠 */
const ROW_GAP_MM = 1
const SECTION_GAP_MM = 4
const INFO_ROW_Y = 20
const INFO_ROW_HEIGHT = 5
/** 明细表设计高度：画布预览高度；打印时按每页可用高度自动切块并跨页续排 */
const TABLE_DESIGN_HEIGHT = 150
const SUMMARY_LABEL_Y = INFO_ROW_Y + TABLE_DESIGN_HEIGHT + SECTION_GAP_MM
const SUMMARY_LABEL_HEIGHT = 5
const SUMMARY_TABLE_Y = SUMMARY_LABEL_Y + SUMMARY_LABEL_HEIGHT + SECTION_GAP_MM
const SUMMARY_TABLE_HEIGHT = 38
const NOTES_Y = SUMMARY_TABLE_Y + SUMMARY_TABLE_HEIGHT + SECTION_GAP_MM
const NOTES_HEIGHT = 14
const SIGNATURE_Y = NOTES_Y + NOTES_HEIGHT + SECTION_GAP_MM

/** 页面模板页眉：标题左缘与条码右缘分列内容区两端，上下边缘齐平 */
const HEADER_Y = 5
const HEADER_HEIGHT = 11
const HEADER_BARCODE_WIDTH = 40
/** 页面模板页脚：打印时间与页码同 Row 同高，右缘对齐内容区 */
const FOOTER_Y = 287
const FOOTER_HEIGHT = 4.5

interface CostItem {
  amount: number
  category: string
  detail: string
  price: number
  quantity: number
  ratio: string
  unit: string
}

interface CostSummaryRow {
  amount: number
  category: string
  note: string
  ratio: string
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

/** 明细列定义：成本项目 / 明细说明 / 计量单位 / 数量 / 单价 / 金额 / 占比 */
function detailColumns(): TableColumn[] {
  return [
    {
      align: 'center',
      bind: 'category',
      title: trans('designer.templateLibrary.costSheetColumnCategory'),
      width: 1.2,
    },
    {
      align: 'left',
      bind: 'detail',
      title: trans('designer.templateLibrary.costSheetColumnDetail'),
      width: 2.4,
    },
    {
      align: 'center',
      bind: 'unit',
      title: trans('designer.templateLibrary.costSheetColumnUnit'),
      width: 0.9,
    },
    {
      align: 'right',
      bind: 'quantity',
      title: trans('designer.templateLibrary.costSheetColumnQuantity'),
      width: 0.9,
    },
    {
      align: 'right',
      bind: 'price',
      format: { digits: 2, type: 'thousand' },
      title: trans('designer.templateLibrary.costSheetColumnPrice'),
      width: 1,
    },
    {
      align: 'right',
      bind: 'amount',
      format: { digits: 2, type: 'thousand' },
      title: trans('designer.templateLibrary.costSheetColumnAmount'),
      width: 1.3,
    },
    {
      align: 'right',
      bind: 'ratio',
      title: trans('designer.templateLibrary.costSheetColumnRatio'),
      width: 0.9,
    },
  ]
}

/** 两级表头：成本构成 / 耗用情况（纵跨两行）/ 金额信息 */
function detailHeaderRows(): string[][] {
  return [
    [
      trans('designer.templateLibrary.costSheetGroupComposition'),
      '',
      '',
      trans('designer.templateLibrary.costSheetGroupConsumption'),
      trans('designer.templateLibrary.costSheetGroupAmount'),
      '',
      '',
    ],
    detailColumns().map((column) => {
      return column.title
    }),
  ]
}

function detailHeaderMerges() {
  return [
    { col: 0, colspan: 3, row: 0, rowspan: 1 },
    { col: 3, colspan: 1, row: 0, rowspan: 2 },
    { col: 4, colspan: 3, row: 0, rowspan: 1 },
  ]
}

function detailSummary(): TableSummary {
  return {
    columns: {
      0: {
        text: trans('designer.templateLibrary.sampleSummaryLabel'),
        type: 'text',
      },
      5: { type: 'sum' },
    },
    enabled: true,
    position: 'bottom',
    scope: 'lastPage',
    style: { bold: true },
  }
}

function sampleCostCategory(
  kind: 'labor' | 'material' | 'other' | 'overhead',
): string {
  const keys = {
    labor: 'costSheetCategoryLabor',
    material: 'costSheetCategoryMaterial',
    other: 'costSheetCategoryOther',
    overhead: 'costSheetCategoryOverhead',
  } as const
  return trans(`designer.templateLibrary.${keys[kind]}`)
}

function sampleCostDetail(index: number): string {
  return trans(`designer.templateLibrary.costSheetItem${index}Detail`)
}

function sampleUnit(
  kind: 'batch' | 'hour' | 'month' | 'set' | 'sheet',
): string {
  const keys = {
    batch: 'sampleUnitBatch',
    hour: 'sampleUnitWorkHour',
    month: 'sampleUnitMonth',
    set: 'sampleUnitSet',
    sheet: 'sampleUnitSheet',
  } as const
  return trans(`designer.templateLibrary.${keys[kind]}`)
}

/** 手写示例成本明细（相邻同类行供动态合并） */
function baseCostItems(): CostItem[] {
  const material = sampleCostCategory('material')
  const labor = sampleCostCategory('labor')
  const overhead = sampleCostCategory('overhead')
  const other = sampleCostCategory('other')

  return [
    {
      amount: 53010.0,
      category: material,
      detail: sampleCostDetail(1),
      price: 28.5,
      quantity: 1860,
      ratio: '',
      unit: 'kg',
    },
    {
      amount: 15456.0,
      category: material,
      detail: sampleCostDetail(2),
      price: 16.8,
      quantity: 920,
      ratio: '',
      unit: 'kg',
    },
    {
      amount: 8320.0,
      category: material,
      detail: sampleCostDetail(3),
      price: 3.2,
      quantity: 2600,
      ratio: '',
      unit: sampleUnit('sheet'),
    },
    {
      amount: 28800.0,
      category: labor,
      detail: sampleCostDetail(4),
      price: 45.0,
      quantity: 640,
      ratio: '',
      unit: sampleUnit('hour'),
    },
    {
      amount: 18240.0,
      category: labor,
      detail: sampleCostDetail(5),
      price: 38.0,
      quantity: 480,
      ratio: '',
      unit: sampleUnit('hour'),
    },
    {
      amount: 21600.0,
      category: overhead,
      detail: sampleCostDetail(6),
      price: 21600.0,
      quantity: 1,
      ratio: '',
      unit: sampleUnit('month'),
    },
    {
      amount: 12800.0,
      category: overhead,
      detail: sampleCostDetail(7),
      price: 12800.0,
      quantity: 1,
      ratio: '',
      unit: sampleUnit('month'),
    },
    {
      amount: 14400.0,
      category: other,
      detail: sampleCostDetail(8),
      price: 3600.0,
      quantity: 4,
      ratio: '',
      unit: sampleUnit('set'),
    },
    {
      amount: 8500.0,
      category: other,
      detail: sampleCostDetail(9),
      price: 4250.0,
      quantity: 2,
      ratio: '',
      unit: sampleUnit('batch'),
    },
  ]
}

/**
 * 确定性生成补足明细：类别按「直接材料 → 直接人工 → 制造费用 → 其他费用」
 * 整段追加并保持单一连续段，跨页续表可演示合并锚点延续。
 * 占比在全部金额生成后统一回填（金额 / 总额，保留 1 位小数）。
 */
function generatedCostItems(
  base: CostItem[],
  plan: Array<{ category: string; count: number }>,
): CostItem[] {
  const units = [
    'kg',
    sampleUnit('sheet'),
    sampleUnit('hour'),
    sampleUnit('set'),
    sampleUnit('batch'),
  ]
  const items: CostItem[] = []
  let index = base.length
  for (const { category, count } of plan) {
    for (let n = 0; n < count; n++) {
      index += 1
      const quantity = 5 + ((index * 13) % 600)
      const price = round2(2 + ((index * 7) % 90) / 4)
      items.push({
        amount: round2(quantity * price),
        category,
        detail: sampleCostDetail(((index - 1) % 9) + 1),
        price,
        quantity,
        ratio: '',
        unit: units[index % units.length],
      })
    }
  }
  return items
}

function costItems(): CostItem[] {
  const base = baseCostItems()
  const byCategory = (category: string): CostItem[] => {
    return base.filter((item) => {
      return item.category === category
    })
  }
  const plan = [
    {
      category: sampleCostCategory('material'),
      count: 9,
      seed: byCategory(sampleCostCategory('material')),
    },
    {
      category: sampleCostCategory('labor'),
      count: 8,
      seed: byCategory(sampleCostCategory('labor')),
    },
    {
      category: sampleCostCategory('overhead'),
      count: 8,
      seed: byCategory(sampleCostCategory('overhead')),
    },
    {
      category: sampleCostCategory('other'),
      count: 6,
      seed: byCategory(sampleCostCategory('other')),
    },
  ]
  const items: CostItem[] = []
  for (const { category, count, seed } of plan) {
    items.push(...seed, ...generatedCostItems(seed, [{ category, count }]))
  }
  const totalAmount = items.reduce((sum, item) => {
    return sum + item.amount
  }, 0)
  for (const item of items) {
    item.ratio = `${((item.amount / totalAmount) * 100).toFixed(1)}%`
  }
  return items
}

function detailSampleRows(): string[][] {
  return costItems().map((item) => {
    return [
      item.category,
      item.detail,
      item.unit,
      String(item.quantity),
      item.price.toFixed(2),
      item.amount.toFixed(2),
      item.ratio,
    ]
  })
}

/** 成本汇总（单一数据源）：金额取自明细各成本项目合计，占比按总额换算 */
function costSummaryRows(): CostSummaryRow[] {
  const items = costItems()
  const totalAmount = items.reduce((sum, item) => {
    return sum + item.amount
  }, 0)
  const summaryFor = (category: string): CostSummaryRow => {
    const amount = round2(
      items.reduce((sum, item) => {
        return item.category === category ? sum + item.amount : sum
      }, 0),
    )
    return {
      amount,
      category,
      note: '',
      ratio: `${((amount / totalAmount) * 100).toFixed(1)}%`,
    }
  }
  const material = summaryFor(sampleCostCategory('material'))
  material.note = trans('designer.templateLibrary.costSheetSummaryNoteMaterial')
  const labor = summaryFor(sampleCostCategory('labor'))
  labor.note = trans('designer.templateLibrary.costSheetSummaryNoteLabor')
  const overhead = summaryFor(sampleCostCategory('overhead'))
  overhead.note = trans('designer.templateLibrary.costSheetSummaryNoteMerged')
  const other = summaryFor(sampleCostCategory('other'))
  // 占比与备注跨「制造费用 / 其他费用」两行合并，末行留空
  other.ratio = ''
  return [material, labor, overhead, other]
}

function summarySampleRows(): string[][] {
  return costSummaryRows().map((row) => {
    return [row.category, row.amount.toFixed(2), row.ratio, row.note]
  })
}

/** 成本汇总表：固定行高 + 两处纵向合并（占比与备注跨「制造费用 / 其他费用」两行） */
function createSummaryTable(elements: ElementRegistry, y: number) {
  return createElement(
    'table',
    {
      bindings: { rows: 'costSummary' },
      height: SUMMARY_TABLE_HEIGHT,
      name: trans('designer.templateLibrary.costSheetSummaryTableName'),
      props: {
        background: '#ffffff',
        borders: documentBorders('#555555'),
        color: '#222222',
        columns: [
          {
            align: 'center',
            bind: 'category',
            title: trans('designer.templateLibrary.costSheetColumnCategory'),
            width: 1.4,
          },
          {
            align: 'right',
            bind: 'amount',
            format: { digits: 2, type: 'thousand' },
            title: trans('designer.templateLibrary.costSheetColumnAmount'),
            width: 1.2,
          },
          {
            align: 'center',
            bind: 'ratio',
            title: trans('designer.templateLibrary.costSheetColumnRatio'),
            width: 1,
          },
          {
            align: 'left',
            bind: 'note',
            title: trans('designer.templateLibrary.costSheetColumnNote'),
            width: 2.4,
          },
        ],
        fontFamily: 'Microsoft YaHei',
        fontSize: 9,
        headerBackground: '#f0f0f0',
        headerColor: '#111111',
        headerVisible: true,
        heightMode: 'fixed',
        merges: [
          { col: 2, colspan: 1, row: 2, rowspan: 2 },
          { col: 3, colspan: 1, row: 2, rowspan: 2 },
        ],
        minRowHeightMm: 0,
        nullText: '',
        padding: 1.2,
        pagination: { crossPage: false, repeatHeader: false, rowsPerPage: 0 },
        rows: summarySampleRows(),
        stripe: false,
        summary: {
          columns: {},
          enabled: false,
          position: 'bottom',
          scope: 'lastPage',
        },
      },
      width: CONTENT_WIDTH,
      x: CONTENT_X,
      y,
    },
    elements,
  )
}

/** 页面模板「核算单页」：页眉标题 + 单号条码，页脚打印时间与页码，所有输出页共用 */
function createCostPageTemplate(elements: ElementRegistry) {
  const template = createTemplate(
    trans('designer.templateLibrary.costSheetLayoutName'),
    {
      height: A4_PORTRAIT.height,
      margins: PAGE_MARGINS,
      width: A4_PORTRAIT.width,
    },
  )
  const barcodeWidth = HEADER_BARCODE_WIDTH
  template.page.elements = [
    buildText({
      bold: true,
      elements,
      fontSize: 16,
      height: HEADER_HEIGHT,
      lineHeight: 1.3,
      name: trans('designer.templateLibrary.costSheetTitleName'),
      text: trans('designer.templateLibrary.costSheetName'),
      width: CONTENT_WIDTH - barcodeWidth,
      x: CONTENT_X,
      y: HEADER_Y,
    }),
    createElement(
      'barcode',
      {
        height: HEADER_HEIGHT,
        name: trans('designer.templateLibrary.costSheetBarcodeName'),
        props: {
          background: 'transparent',
          color: '#111111',
          displayValue: false,
          fontSize: 9,
          format: 'CODE128',
          margin: 0,
          value: '{{ cost.sheetNo }}',
        },
        width: barcodeWidth,
        x: CONTENT_X + CONTENT_WIDTH - barcodeWidth,
        y: HEADER_Y,
      },
      elements,
    ),
    buildText({
      color: '#666666',
      elements,
      fontSize: 7.5,
      height: FOOTER_HEIGHT,
      name: trans('designer.templateLibrary.costSheetPrintTimeName'),
      text: trans('designer.templateLibrary.costSheetPrintTimeText', {
        now: dateNowVariable('yyyy-MM-dd HH:mm'),
      }),
      width: 100,
      x: CONTENT_X,
      y: FOOTER_Y,
    }),
    buildText({
      align: 'right',
      color: '#666666',
      elements,
      fontSize: 7.5,
      height: FOOTER_HEIGHT,
      name: trans('designer.templateLibrary.costSheetPageNumberName'),
      text: trans('designer.templateLibrary.costSheetPageText', {
        pageCount: serializeBindingVariable({
          args: [],
          path: createDocumentVariablePath('pageCount'),
        }),
        pageNumber: serializeBindingVariable({
          args: [],
          path: createDocumentVariablePath('pageNumber'),
        }),
      }),
      width: 86,
      x: CONTENT_X + CONTENT_WIDTH - 86,
      y: FOOTER_Y,
    }),
  ]
  return template
}

function createInfoRow(
  elements: ElementRegistry,
  options: {
    align?: 'right'
    name: string
    text: string
    width: number
    x: number
    y: number
  },
): ElementNode {
  return buildText({
    align: options.align,
    elements,
    fontSize: 9,
    height: INFO_ROW_HEIGHT,
    name: options.name,
    text: options.text,
    width: options.width,
    x: options.x,
    y: options.y,
  })
}

/** 成本核算单：页面模板跨页公共内容 + 明细跨页自动行数 + 成本项目动态合并
 * + 汇总区跟随末块底部 + 静态汇总表单元格合并 + 单号条码 */
export function createCostSheetDocument(
  elements: ElementRegistry,
): PrintDocument {
  const pageTemplate = createCostPageTemplate(elements)
  const page = createPage(
    A4_PORTRAIT.width,
    A4_PORTRAIT.height,
    trans('designer.templateLibrary.costSheetPageName'),
    { margins: PAGE_MARGINS },
  )
  page.templateId = pageTemplate.id
  const detailTable = createElement(
    'table',
    {
      bindings: { rows: 'costItems' },
      height: TABLE_DESIGN_HEIGHT,
      name: trans('designer.templateLibrary.costSheetTableName'),
      props: {
        background: '#ffffff',
        borders: documentBorders('#555555'),
        color: '#222222',
        columns: detailColumns(),
        fontFamily: 'Microsoft YaHei',
        fontSize: 9,
        headerAlign: 'center',
        headerBackground: '#f0f0f0',
        headerColor: '#111111',
        headerMerges: detailHeaderMerges(),
        headerRows: detailHeaderRows(),
        headerVAlign: 'middle',
        headerVisible: true,
        headerWrap: true,
        heightMode: 'auto',
        mergeRules: [{ columns: [0], fields: ['category'], type: 'fields' }],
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
        rows: detailSampleRows(),
        stripe: true,
        stripeColor: '#f7f7f7',
        summary: detailSummary(),
      },
      width: CONTENT_WIDTH,
      x: CONTENT_X,
      y: 32,
    },
    elements,
  )
  const summaryLabel = buildText({
    bold: true,
    elements,
    fontSize: 9.5,
    height: SUMMARY_LABEL_HEIGHT,
    name: trans('designer.templateLibrary.costSheetSummaryLabelName'),
    text: trans('designer.templateLibrary.costSheetSummarySectionLabel'),
    width: 60,
    x: CONTENT_X,
    y: SUMMARY_LABEL_Y,
  })
  const summaryTable = createSummaryTable(elements, SUMMARY_TABLE_Y)
  const notes = buildText({
    color: '#555555',
    elements,
    fontSize: 8.5,
    height: NOTES_HEIGHT,
    lineHeight: 1.7,
    name: trans('designer.templateLibrary.costSheetNotesName'),
    text: trans('designer.templateLibrary.costSheetNotesText', {
      notes: '{{ cost.notes }}',
    }),
    vAlign: 'top',
    width: CONTENT_WIDTH,
    x: CONTENT_X,
    y: NOTES_Y,
  })
  const signature = buildText({
    elements,
    fontSize: 9,
    height: INFO_ROW_HEIGHT,
    name: trans('designer.templateLibrary.costSheetSignatureName'),
    text: trans('designer.templateLibrary.costSheetSignatureText', {
      approver: '{{ cost.approver }}',
      preparer: '{{ cost.preparer }}',
      reviewer: '{{ cost.reviewer }}',
    }),
    width: CONTENT_WIDTH,
    x: CONTENT_X,
    y: SIGNATURE_Y,
  })
  page.elements = [
    createInfoRow(elements, {
      name: trans('designer.templateLibrary.costSheetCompanyInfoName'),
      text: trans('designer.templateLibrary.costSheetCompanyInfoText', {
        name: '{{ company.name }}',
      }),
      width: 100,
      x: CONTENT_X,
      y: INFO_ROW_Y,
    }),
    createInfoRow(elements, {
      align: 'right',
      name: trans('designer.templateLibrary.costSheetPeriodInfoName'),
      text: trans('designer.templateLibrary.costSheetPeriodInfoText', {
        period: '{{ cost.period }}',
      }),
      width: 86,
      x: CONTENT_X + CONTENT_WIDTH - 86,
      y: INFO_ROW_Y,
    }),
    createInfoRow(elements, {
      name: trans('designer.templateLibrary.costSheetDeptInfoName'),
      text: trans('designer.templateLibrary.costSheetDeptInfoText', {
        department: '{{ cost.department }}',
      }),
      width: 100,
      x: CONTENT_X,
      y: INFO_ROW_Y + INFO_ROW_HEIGHT + ROW_GAP_MM,
    }),
    createInfoRow(elements, {
      align: 'right',
      name: trans('designer.templateLibrary.costSheetSheetNoName'),
      text: trans('designer.templateLibrary.costSheetSheetNoText', {
        date: dateNowVariable(
          trans('designer.templateLibrary.sampleDatePatternCn'),
        ),
        sheetNo: '{{ cost.sheetNo }}',
      }),
      width: 130,
      x: CONTENT_X + CONTENT_WIDTH - 130,
      y: INFO_ROW_Y + INFO_ROW_HEIGHT + ROW_GAP_MM,
    }),
    detailTable,
    summaryLabel,
    summaryTable,
    notes,
    signature,
  ]
  return {
    dataSources: createCostSheetDataSources(),
    followBlocks: [
      {
        elementIds: [summaryLabel.id, summaryTable.id, notes.id, signature.id],
        gap: 0,
        id: createId('block'),
        name: trans('designer.templateLibrary.costSheetFollowBlockName'),
        pageId: page.id,
        target: {
          id: detailTable.id,
          kind: 'element',
        } satisfies LayoutTarget,
      },
    ],
    name: trans('designer.templateLibrary.costSheetName'),
    pages: [page],
    repeatGroups: [],
    templates: [pageTemplate],
    version: DOCUMENT_VERSION,
  }
}

function createCostSheetDataSources(): DataSource[] {
  return [
    {
      description: trans(
        'designer.templateLibrary.costSheetCompanyDescription',
      ),
      key: 'company',
      label: trans('designer.templateLibrary.costSheetCompanyLabel'),
      sampleData: {
        name: trans('designer.templateLibrary.costSheetSampleCompany'),
      },
      schema: [
        {
          label: trans('designer.templateLibrary.companyNameField'),
          name: 'name',
          type: 'string',
        },
      ],
    },
    {
      description: trans('designer.templateLibrary.costSheetCostDescription'),
      key: 'cost',
      label: trans('designer.templateLibrary.costSheetCostLabel'),
      sampleData: {
        approver: trans('designer.templateLibrary.costSheetSampleApprover'),
        department: trans('designer.templateLibrary.costSheetSampleDepartment'),
        notes: trans('designer.templateLibrary.costSheetSampleNotes'),
        period: trans('designer.templateLibrary.costSheetSamplePeriod'),
        preparer: trans('designer.templateLibrary.costSheetSamplePreparer'),
        reviewer: trans('designer.templateLibrary.costSheetSampleReviewer'),
        sheetNo: 'CB202610-018',
      },
      schema: createCostSchemaFields(),
    },
    {
      description: trans(
        'designer.templateLibrary.costSheetSummaryDescription',
      ),
      key: 'costSummary',
      label: trans('designer.templateLibrary.costSheetSummaryLabel'),
      sampleData: costSummaryRows(),
      schema: [
        {
          label: trans('designer.templateLibrary.costSheetColumnCategory'),
          name: 'category',
          type: 'string',
        },
        {
          label: trans('designer.templateLibrary.costSheetColumnAmount'),
          name: 'amount',
          type: 'number',
        },
        {
          label: trans('designer.templateLibrary.costSheetColumnRatio'),
          name: 'ratio',
          type: 'string',
        },
        {
          label: trans('designer.templateLibrary.costSheetColumnNote'),
          name: 'note',
          type: 'string',
        },
      ],
    },
    {
      description: trans('designer.templateLibrary.costSheetItemsDescription'),
      key: 'costItems',
      label: trans('designer.templateLibrary.costSheetItemsLabel'),
      sampleData: costItems(),
      schema: [
        {
          children: detailColumns().map((column) => {
            return {
              label: column.title,
              name: column.bind ?? '',
              type:
                column.bind === 'quantity' ||
                column.bind === 'price' ||
                column.bind === 'amount'
                  ? ('number' as const)
                  : ('string' as const),
            }
          }),
          label: trans('designer.templateLibrary.costSheetItemsField'),
          name: 'item',
          type: 'array',
        },
      ],
    },
  ]
}

function createCostSchemaFields(): DataSourceField[] {
  return [
    {
      label: trans('designer.templateLibrary.costPeriodField'),
      name: 'period',
      type: 'string',
    },
    {
      label: trans('designer.templateLibrary.costSheetNoField'),
      name: 'sheetNo',
      type: 'string',
    },
    {
      label: trans('designer.templateLibrary.costDepartmentField'),
      name: 'department',
      type: 'string',
    },
    {
      label: trans('designer.templateLibrary.costNotesField'),
      name: 'notes',
      type: 'string',
    },
    {
      label: trans('designer.templateLibrary.costPreparerField'),
      name: 'preparer',
      type: 'string',
    },
    {
      label: trans('designer.templateLibrary.costReviewerField'),
      name: 'reviewer',
      type: 'string',
    },
    {
      label: trans('designer.templateLibrary.costApproverField'),
      name: 'approver',
      type: 'string',
    },
  ]
}
