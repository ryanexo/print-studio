import type {
  Designer,
  ElementNode,
  ElementPatch,
  EntityHandle,
  PageHandle,
} from '@printstack/print-studio'

type ShowcaseElement = EntityHandle<ElementNode, ElementPatch>

export const showcaseInput = {
  order: {
    customer: '张女士',
    number: 'SO-2026-001',
    amount: 1280,
    url: 'https://example.com/order/SO-2026-001',
  },
  items: [
    { category: '耗材', name: '纸张', quantity: 2, amount: 100 },
    { category: '耗材', name: '墨盒', quantity: 1, amount: 80 },
  ],
}

export function createShowcasePage(studio: Designer): PageHandle {
  studio.document.rename('内置元素演示')
  studio.document.create() // 从空白文档开始搭建（默认打开的欢迎模板仅用于设计器试用）
  const page = studio.page.active
  page.update({ name: '元素一览', width: 210, height: 297 })
  return page
}

export function addTextDemo(page: PageHandle): ShowcaseElement {
  const text = page.elements.add({
    type: 'text',
    x: 10,
    y: 10,
    width: 190,
    height: 20,
    props: {
      text: '客户：{{ order.customer }}\n金额：{{ order.amount | currency:¥:2 }}',
      fontFamily: 'Microsoft YaHei',
      fontSize: 12,
      fontWeight: '700',
      lineHeight: 1.4,
      textAlign: 'left',
      color: '#111111',
      padding: 1,
      autoHeight: true,
    },
  })
  page.elements.updateProps(text, { textAlign: 'center' })
  return text
}

export function addShapeDemo(page: PageHandle) {
  const frame = page.elements.add({
    type: 'rect',
    x: 10,
    y: 42,
    width: 80,
    height: 30,
    props: {
      fill: '#f0f7ff',
      stroke: '#164b85',
      strokeWidth: 0.4,
      dash: 'solid',
      radius: 2,
    },
  })
  const ellipse = page.elements.add({
    type: 'ellipse',
    x: 100,
    y: 42,
    width: 40,
    height: 30,
    props: {
      fill: 'transparent',
      stroke: '#333333',
      strokeWidth: 0.5,
      dash: 'dotted',
    },
  })
  frame.update({ rotation: 10, opacity: 0.7 })
  ellipse.update({ width: 30, height: 30 })
  return { ellipse, frame }
}

export function addLineDemo(studio: Designer, page: PageHandle) {
  const line = page.elements.add({
    type: 'line',
    x: 10,
    y: 82,
    width: 190,
    height: 0,
    rotation: 0,
    points: [
      { x: 10, y: 82 },
      { x: 200, y: 82 },
    ],
    props: { color: '#333333', strokeWidth: 0.4, dash: 'dashed' },
  })
  studio.selection.set([line])
  studio.edit.nudge(0, 4)
  studio.selection.clear()
  return line
}

export function addImageDemo(page: PageHandle): ShowcaseElement {
  const image = page.elements.add({
    type: 'image',
    x: 10,
    y: 96,
    width: 40,
    height: 30,
    props: { src: '{{ order.logo }}', fit: 'contain' },
  })
  page.elements.updateProps(image, { fit: 'cover' })
  return image
}

export function addBarcodeDemo(page: PageHandle) {
  const barcode = page.elements.add({
    type: 'barcode',
    x: 60,
    y: 100,
    width: 70,
    height: 20,
    props: {
      value: '{{ order.number }}',
      format: 'CODE128',
      displayValue: true,
      fontSize: 9,
      margin: 0.5,
      color: '#111111',
      background: '#ffffff',
    },
  })
  const qrcode = page.elements.add({
    type: 'qrcode',
    x: 145,
    y: 96,
    width: 30,
    height: 30,
    props: {
      value: '{{ order.url }}',
      level: 'H',
      version: 0,
      margin: 1,
      color: '#111111',
      background: '#ffffff',
      logo: '',
      logoSize: 20,
      borderColor: '#dddddd',
      borderWidth: 0.2,
    },
  })
  page.elements.updateProps(barcode, { displayValue: false })
  return { barcode, qrcode }
}

export function addStaticTableDemo(page: PageHandle): ShowcaseElement {
  const border = { color: '#999999', width: 0.2, style: 'solid' }
  const table = page.elements.add({
    type: 'table',
    x: 10,
    y: 140,
    width: 190,
    props: {
      columns: [
        { title: '项目', width: 2, align: 'left' },
        {
          title: '数量',
          width: 1,
          align: 'right',
          bodyStyle: { align: 'right' },
        },
        {
          title: '金额',
          width: 1,
          align: 'right',
          bodyStyle: { align: 'right' },
        },
      ],
      rows: [
        ['纸张', '2', '100'],
        ['耗材', '', ''],
        ['墨盒', '1', '80'],
      ],
      heightMode: 'auto',
      fontSize: 10,
      padding: 1.5,
      headerVisible: true,
      headerBackground: '#edf3fa',
      headerBold: true,
      stripe: true,
      stripeColor: '#fafafa',
      borders: { mode: 'all', outer: border, inner: border },
      merges: [{ row: 1, col: 0, rowspan: 1, colspan: 3 }],
      cellOverrides: { '1:0': { bold: true, background: '#fff4cc' } },
    },
  })
  return table
}

export function configureDynamicTable(
  page: PageHandle,
  table: ShowcaseElement,
): void {
  table.update({ bindings: { rows: 'items' } })
  page.elements.updateProps(table, {
    columns: [
      {
        title: '分类',
        bind: 'category',
        width: 25,
        widthMode: 'fixed',
        align: 'left',
        mergeSame: true,
      },
      {
        title: '商品',
        bind: 'name',
        width: 3,
        widthMode: 'weight',
        align: 'left',
        bodyStyle: { wrap: true },
      },
      {
        title: '数量',
        bind: 'quantity',
        width: 1,
        align: 'right',
        bodyStyle: { align: 'right' },
        format: { type: 'number', digits: 0 },
      },
      {
        title: '金额',
        bind: 'amount',
        width: 25,
        widthMode: 'percent',
        align: 'right',
        bodyStyle: { align: 'right' },
        format: { type: 'currency', digits: 2 },
        nullText: '-',
      },
    ],
    rows: [],
    merges: [],
    cellOverrides: {},
    heightMode: 'auto',
    minRowHeightMm: 7,
    pagination: {
      crossPage: true,
      repeatHeader: true,
      rowsPerPage: 20,
      fillEmptyRows: false,
      positionMode: 'flow',
    },
    summary: {
      enabled: true,
      position: 'bottom',
      scope: 'lastPage',
      columns: {
        '0': { type: 'text', text: '合计' },
        '2': { type: 'sum' },
        '3': { type: 'sum' },
      },
      style: { bold: true, background: '#edf3fa' },
    },
  })
}

export function configureMergedHeader(
  page: PageHandle,
  table: ShowcaseElement,
): void {
  const border = { color: '#999999', width: 0.2, style: 'solid' }
  page.elements.updateProps(table, {
    headerRows: [
      ['商品信息', '', '交易信息', ''],
      ['分类', '商品', '数量', '金额'],
    ],
    headerMerges: [
      { row: 0, col: 0, rowspan: 1, colspan: 2 },
      { row: 0, col: 2, rowspan: 1, colspan: 2 },
    ],
    headerHeightMode: 'fixed',
    headerHeightMm: 8,
    headerPaddingMm: 1,
    headerAlign: 'center',
    headerVAlign: 'middle',
    headerWrap: true,
    mergeRules: [{ type: 'fields', fields: ['category'], columns: [0] }],
    borders: {
      mode: 'horizontal',
      outer: border,
      inner: border,
      headerBottom: { ...border, width: 0.4 },
    },
  })
}

export function buildElementShowcase(studio: Designer) {
  const page = createShowcasePage(studio)
  const text = addTextDemo(page)
  const shapes = addShapeDemo(page)
  const line = addLineDemo(studio, page)
  const image = addImageDemo(page)
  const codes = addBarcodeDemo(page)
  const table = addStaticTableDemo(page)
  configureDynamicTable(page, table)
  configureMergedHeader(page, table)
  return { page, text, shapes, line, image, codes, table }
}

export function renderShowcase(
  studio: Designer,
  input: Record<string, unknown> = showcaseInput,
) {
  return studio.toHTML(input)
}

export function readImageAsDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('图片读取失败'))
    reader.onabort = () => reject(new Error('图片读取已取消'))
    reader.readAsDataURL(file)
  })
}
