import { createDesigner } from '@printstack/print-studio'
import type { DesignStudio } from '@printstack/print-studio'

export type WarehouseOrderInput = {
  order: { number: string; date: string; operator: string }
  items: Array<{
    name: string
    spec: string
    quantity: number
    operator: string
  }>
}

export const warehouseOrderInput: WarehouseOrderInput = {
  order: { number: 'CK-2026-0118', date: '2026-01-18', operator: '李明' },
  items: [
    { name: '热敏纸 80mm', spec: '80×60', quantity: 20, operator: '李明' },
    { name: '碳带', spec: '110×300', quantity: 5, operator: '李明' },
    { name: '扫描枪', spec: 'HD-6621', quantity: 2, operator: '王强' },
  ],
}

/** 出库单：固定 12 行 + 不足补空行，保证单据版式稳定（手写签字场景） */
export function buildWarehouseOrder(studio: DesignStudio): void {
  studio.document.create() // 从空白文档开始搭建（默认打开的欢迎模板仅用于设计器试用）
  studio.document.rename('出库单')
  const page = studio.page.active
  page.update({
    name: '出库单',
    width: 210,
    height: 297,
    margins: { top: 20, right: 10, bottom: 15, left: 10 },
  })

  page.elements.add({
    type: 'text',
    x: 10,
    y: 22,
    width: 190,
    height: 10,
    props: {
      content: { format: 'plain', value: '出 库 单' },
      fontSize: 16,
      fontWeight: '700',
      textAlign: 'center',
    },
  })
  page.elements.add({
    type: 'text',
    x: 10,
    y: 36,
    width: 190,
    height: 8,
    props: {
      content: {
        format: 'plain',
        value:
          '单号：{{ order.number }}    日期：{{ order.date }}    操作员：{{ order.operator }}',
      },
      fontSize: 10,
    },
  })
  page.elements.add({
    type: 'line',
    x: 10,
    y: 46,
    width: 190,
    height: 0,
    points: [
      { x: 10, y: 46 },
      { x: 200, y: 46 },
    ],
    props: { color: '#333333', strokeWidth: 0.4 },
  })

  page.elements.add({
    type: 'table',
    x: 10,
    y: 50,
    width: 190,
    bindings: { rows: 'items' },
    props: {
      columns: [
        {
          title: '序号',
          bind: '$index',
          width: 1,
          align: 'center',
          format: { type: 'number', digits: 0 },
        },
        { title: '品名', bind: 'name', width: 4, align: 'left' },
        { title: '规格', bind: 'spec', width: 2, align: 'left' },
        {
          title: '数量',
          bind: 'quantity',
          width: 1,
          align: 'right',
          format: { type: 'number', digits: 0 },
        },
        { title: '出库人', bind: 'operator', width: 2, align: 'left' },
      ],
      rows: [],
      fontSize: 10,
      minRowHeightMm: 7,
      heightMode: 'auto',
      headerVisible: true,
      headerBackground: '#edf3fa',
      pagination: {
        crossPage: false,
        rowsPerPage: 12,
        fillEmptyRows: true, // 不足 12 行自动补空白行
        positionMode: 'fixed',
      },
    },
  })

  page.elements.add({
    type: 'text',
    x: 10,
    y: 262,
    width: 190,
    height: 10,
    props: {
      content: {
        format: 'plain',
        value: '主管签字：____________          客户签字：____________',
      },
      fontSize: 10,
    },
  })
}

export async function renderWarehouseOrder(): Promise<string> {
  const studio = createDesigner({ storage: false })
  try {
    buildWarehouseOrder(studio)
    const { html } = await studio.toHTML(warehouseOrderInput)
    return html
  } finally {
    studio.dispose()
  }
}
