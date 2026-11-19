import { createDesigner } from '@printstack/print-studio'
import type { Designer } from '@printstack/print-studio'

export type MultiPageReportInput = {
  report: { title: string; period: string }
  rows: Array<{ date: string; channel: string; orders: number; amount: number }>
}

export const multiPageReportInput: MultiPageReportInput = {
  report: { title: '月度销售报表', period: '2026-01' },
  rows: Array.from({ length: 80 }, (_, i) => {
    return {
      date: `2026-01-${String((i % 31) + 1).padStart(2, '0')}`,
      channel: ['门店', '线上', '分销'][i % 3]!,
      orders: (i % 17) + 4,
      amount: ((i % 23) + 3) * 100,
    }
  }),
}

/** 多页报表：跨页表格 + 每页小计 + 页码 */
export function buildMultiPageReport(studio: Designer): void {
  studio.document.create() // 从空白文档开始搭建（默认打开的欢迎模板仅用于设计器试用）
  studio.document.rename('销售报表')
  const page = studio.page.active
  page.update({
    name: '报表',
    width: 210,
    height: 297,
    margins: { top: 24, right: 12, bottom: 18, left: 12 },
  })

  // 页面模板：标题 + 页码
  const header = studio.template.create({ name: '报表页眉页脚' })
  header.page.update({
    width: 210,
    height: 297,
    margins: { top: 24, right: 12, bottom: 18, left: 12 },
  })
  header.page.elements.add({
    type: 'text',
    x: 12,
    y: 8,
    width: 186,
    height: 10,
    props: {
      text: '{{ report.title }}（{{ report.period }}）',
      fontSize: 15,
      fontWeight: '700',
    },
  })
  header.page.elements.add({
    type: 'text',
    x: 12,
    y: 284,
    width: 186,
    height: 7,
    props: {
      text: '第 {{ $document.pageNumber }} / {{ $document.pageCount }} 页',
      textAlign: 'center',
      fontSize: 9,
    },
  })
  studio.template.apply(header, [page])

  page.elements.add({
    type: 'table',
    x: 12,
    y: 34,
    width: 186,
    height: 245,
    bindings: { rows: 'rows' },
    props: {
      columns: [
        { title: '日期', bind: 'date', width: 3, align: 'left' },
        { title: '渠道', bind: 'channel', width: 2, align: 'left' },
        {
          title: '订单数',
          bind: 'orders',
          width: 2,
          align: 'right',
          bodyStyle: { align: 'right' },
          format: { type: 'number', digits: 0 },
        },
        {
          title: '金额',
          bind: 'amount',
          width: 3,
          align: 'right',
          bodyStyle: { align: 'right' },
          format: { type: 'thousand', digits: 2 },
        },
      ],
      rows: [],
      fontSize: 9,
      heightMode: 'auto',
      stripe: true,
      stripeColor: '#fafafa',
      borders: {
        mode: 'horizontal',
        outer: { color: '#999999', width: 0.2, style: 'solid' },
        inner: { color: '#dddddd', width: 0.15, style: 'solid' },
        headerBottom: { color: '#333333', width: 0.35, style: 'solid' },
      },
      pagination: {
        crossPage: true, // 跨页续排
        repeatHeader: true, // 延续页重复表头
        fixedRows: true,
        rowsPerPage: 24,
        fillEmptyRows: false,
        positionMode: 'flow',
      },
      summary: {
        enabled: true,
        position: 'bottom',
        scope: 'eachPage', // 每页小计
        columns: {
          '0': { type: 'text', text: '本页小计' },
          '2': { type: 'sum' },
          '3': { type: 'sum' },
        },
        style: { bold: true, background: '#f2f7ff' },
      },
    },
  })
}

export async function renderMultiPageReport(): Promise<string> {
  const studio = createDesigner({ storage: false })
  try {
    buildMultiPageReport(studio)
    const { html } = await studio.toHTML(multiPageReportInput)
    return html
  } finally {
    studio.dispose()
  }
}
