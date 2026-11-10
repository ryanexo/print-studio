import type { ElementRegistry } from '@/core/element-registry'
import type { DataSource, PrintDocument } from '@/core/types'
import type { TableColumn, TableSummary } from '@/elements/table/table-style'

import { createElement, createPage, DOCUMENT_VERSION } from '@/core/document-model'
import { trans } from '@/locales/runtime'

import { buildText, dateNowVariable, documentBorders } from './shared'

/** A4 纵向（mm） */
const A4_PORTRAIT = { height: 297, width: 210 }

/** 单页版式：上下留装订余量，正文不出内容区 */
const PAGE_MARGINS = { bottom: 14, left: 12, right: 12, top: 14 }

const CONTENT_X = PAGE_MARGINS.left
const CONTENT_WIDTH = A4_PORTRAIT.width - PAGE_MARGINS.left - PAGE_MARGINS.right

interface CostItem {
  amount: number
  category: string
  detail: string
  price: number
  quantity: number
  ratio: string
  unit: string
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

function sampleCostCategory(kind: 'labor' | 'material' | 'other' | 'overhead'): string {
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

function sampleUnit(kind: 'batch' | 'hour' | 'month' | 'set' | 'sheet'): string {
  const keys = {
    batch: 'sampleUnitBatch',
    hour: 'sampleUnitWorkHour',
    month: 'sampleUnitMonth',
    set: 'sampleUnitSet',
    sheet: 'sampleUnitSheet',
  } as const
  return trans(`designer.templateLibrary.${keys[kind]}`)
}

/** 示例成本明细（单一数据源：表格示例行与数据源 sampleData 共用），同项目相邻行供动态合并 */
function costItems(): CostItem[] {
  const material = sampleCostCategory('material')
  const labor = sampleCostCategory('labor')
  const overhead = sampleCostCategory('overhead')
  const other = sampleCostCategory('other')

  return [
    { amount: 53010.0, category: material, detail: sampleCostDetail(1), price: 28.5, quantity: 1860, ratio: '29.3%', unit: 'kg' },
    { amount: 15456.0, category: material, detail: sampleCostDetail(2), price: 16.8, quantity: 920, ratio: '8.5%', unit: 'kg' },
    { amount: 8320.0, category: material, detail: sampleCostDetail(3), price: 3.2, quantity: 2600, ratio: '4.6%', unit: sampleUnit('sheet') },
    { amount: 28800.0, category: labor, detail: sampleCostDetail(4), price: 45.0, quantity: 640, ratio: '15.9%', unit: sampleUnit('hour') },
    { amount: 18240.0, category: labor, detail: sampleCostDetail(5), price: 38.0, quantity: 480, ratio: '10.1%', unit: sampleUnit('hour') },
    { amount: 21600.0, category: overhead, detail: sampleCostDetail(6), price: 21600.0, quantity: 1, ratio: '11.9%', unit: sampleUnit('month') },
    { amount: 12800.0, category: overhead, detail: sampleCostDetail(7), price: 12800.0, quantity: 1, ratio: '7.1%', unit: sampleUnit('month') },
    { amount: 14400.0, category: other, detail: sampleCostDetail(8), price: 3600.0, quantity: 4, ratio: '7.9%', unit: sampleUnit('set') },
    { amount: 8500.0, category: other, detail: sampleCostDetail(9), price: 4250.0, quantity: 2, ratio: '4.7%', unit: sampleUnit('batch') },
  ]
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

interface CostSummaryRow {
  amount: number
  category: string
  note: string
  ratio: string
}

/** 示例成本汇总（单一数据源：汇总表示例行与数据源 sampleData 共用） */
function costSummaryRows(): CostSummaryRow[] {
  return [
    {
      amount: 76786.0,
      category: sampleCostCategory('material'),
      note: trans('designer.templateLibrary.costSheetSummaryNoteMaterial'),
      ratio: '42.4%',
    },
    {
      amount: 47040.0,
      category: sampleCostCategory('labor'),
      note: trans('designer.templateLibrary.costSheetSummaryNoteLabor'),
      ratio: '26.0%',
    },
    {
      amount: 34400.0,
      category: sampleCostCategory('overhead'),
      note: trans('designer.templateLibrary.costSheetSummaryNoteMerged'),
      ratio: '31.6%',
    },
    { amount: 22900.0, category: sampleCostCategory('other'), note: '', ratio: '' },
  ]
}

function summarySampleRows(): string[][] {
  return costSummaryRows().map((row) => {
    return [
      row.category,
      row.amount.toFixed(2),
      row.ratio,
      row.note,
    ]
  })
}

/** 成本汇总表：固定行高 + 两处纵向合并（占比与备注跨「制造费用 / 其他费用」两行） */
function createSummaryTable(elements: ElementRegistry, y: number) {
  return createElement(
    'table',
    {
      bindings: { rows: 'costSummary' },
      height: 38,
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
        summary: { columns: {}, enabled: false, position: 'bottom', scope: 'lastPage' },
      },
      width: CONTENT_WIDTH,
      x: CONTENT_X,
      y,
    },
    elements,
  )
}

/** 成本核算单：两级表头 + 按成本项目动态合并 + 静态汇总表单元格合并 */
export function createCostSheetDocument(
  elements: ElementRegistry,
): PrintDocument {
  const page = createPage(
    A4_PORTRAIT.width,
    A4_PORTRAIT.height,
    trans('designer.templateLibrary.costSheetPageName'),
    { margins: PAGE_MARGINS },
  )
  page.elements = [
    buildText({
      align: 'center',
      bold: true,
      elements,
      fontSize: 16,
      height: 10,
      lineHeight: 1.3,
      name: trans('designer.templateLibrary.costSheetTitleName'),
      text: trans('designer.templateLibrary.costSheetName'),
      width: CONTENT_WIDTH,
      x: CONTENT_X,
      y: 12,
    }),
    buildText({
      elements,
      fontSize: 9,
      height: 5,
      name: trans('designer.templateLibrary.costSheetCompanyInfoName'),
      text: trans('designer.templateLibrary.costSheetCompanyInfoText', {
        name: '{{ company.name }}',
      }),
      width: 100,
      x: CONTENT_X,
      y: 25,
    }),
    buildText({
      align: 'right',
      elements,
      fontSize: 9,
      height: 5,
      name: trans('designer.templateLibrary.costSheetPeriodInfoName'),
      text: trans('designer.templateLibrary.costSheetPeriodInfoText', {
        period: '{{ cost.period }}',
      }),
      width: 86,
      x: CONTENT_X + CONTENT_WIDTH - 86,
      y: 25,
    }),
    buildText({
      elements,
      fontSize: 9,
      height: 5,
      name: trans('designer.templateLibrary.costSheetDeptInfoName'),
      text: trans('designer.templateLibrary.costSheetDeptInfoText', {
        department: '{{ cost.department }}',
      }),
      width: 100,
      x: CONTENT_X,
      y: 31,
    }),
    buildText({
      align: 'right',
      elements,
      fontSize: 9,
      height: 5,
      name: trans('designer.templateLibrary.costSheetSheetNoName'),
      text: trans('designer.templateLibrary.costSheetSheetNoText', {
        date: dateNowVariable(trans('designer.templateLibrary.sampleDatePatternCn')),
        sheetNo: '{{ cost.sheetNo }}',
      }),
      width: 130,
      x: CONTENT_X + CONTENT_WIDTH - 130,
      y: 31,
    }),
    createElement(
      'table',
      {
        bindings: { rows: 'costItems' },
        height: 85,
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
            crossPage: false,
            fillEmptyRows: false,
            positionMode: 'fixed',
            repeatHeader: false,
            rowsPerPage: 0,
          },
          rows: detailSampleRows(),
          stripe: true,
          stripeColor: '#f7f7f7',
          summary: detailSummary(),
        },
        width: CONTENT_WIDTH,
        x: CONTENT_X,
        y: 38,
      },
      elements,
    ),
    buildText({
      bold: true,
      elements,
      fontSize: 9.5,
      height: 5,
      name: trans('designer.templateLibrary.costSheetSummaryLabelName'),
      text: trans('designer.templateLibrary.costSheetSummarySectionLabel'),
      width: 60,
      x: CONTENT_X,
      y: 123,
    }),
    createSummaryTable(elements, 129),
    buildText({
      color: '#555555',
      elements,
      fontSize: 8.5,
      height: 14,
      lineHeight: 1.7,
      name: trans('designer.templateLibrary.costSheetNotesName'),
      text: trans('designer.templateLibrary.costSheetNotesText', {
        notes: '{{ cost.notes }}',
      }),
      vAlign: 'top',
      width: CONTENT_WIDTH,
      x: CONTENT_X,
      y: 172,
    }),
    buildText({
      elements,
      fontSize: 9,
      height: 5,
      name: trans('designer.templateLibrary.costSheetSignatureName'),
      text: trans('designer.templateLibrary.costSheetSignatureText', {
        approver: '{{ cost.approver }}',
        preparer: '{{ cost.preparer }}',
        reviewer: '{{ cost.reviewer }}',
      }),
      width: CONTENT_WIDTH,
      x: CONTENT_X,
      y: 192,
    }),
  ]
  return {
    dataSources: createCostSheetDataSources(),
    name: trans('designer.templateLibrary.costSheetName'),
    pages: [page],
    repeatGroups: [],
    version: DOCUMENT_VERSION,
  }
}

function createCostSheetDataSources(): DataSource[] {
  return [
    {
      description: trans('designer.templateLibrary.costSheetCompanyDescription'),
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
      schema: [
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
      ],
    },
    {
      description: trans('designer.templateLibrary.costSheetSummaryDescription'),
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
          children: [
            {
              label: trans('designer.templateLibrary.costSheetColumnCategory'),
              name: 'category',
              type: 'string',
            },
            {
              label: trans('designer.templateLibrary.costSheetColumnDetail'),
              name: 'detail',
              type: 'string',
            },
            {
              label: trans('designer.templateLibrary.costSheetColumnUnit'),
              name: 'unit',
              type: 'string',
            },
            {
              label: trans('designer.templateLibrary.costSheetColumnQuantity'),
              name: 'quantity',
              type: 'number',
            },
            {
              label: trans('designer.templateLibrary.costSheetColumnPrice'),
              name: 'price',
              type: 'number',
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
          ],
          label: trans('designer.templateLibrary.costSheetItemsField'),
          name: 'item',
          type: 'array',
        },
      ],
    },
  ]
}
