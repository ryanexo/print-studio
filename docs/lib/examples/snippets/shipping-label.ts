import { createDesigner } from '@printstack/print-studio'
import type { DesignStudio, PrintDocument } from '@printstack/print-studio'

export type ShippingLabelInput = {
  order: { trackingNo: string }
  customer: { name: string; phone: string; address: string }
  items: Array<{ name: string; quantity: number }>
}

export const shippingLabelInput: ShippingLabelInput = {
  order: { trackingNo: 'SF102600118' },
  customer: {
    name: '张女士',
    phone: '13800000000',
    address: '上海市浦东新区世纪大道 100 号',
  },
  items: [{ name: '热敏纸 80mm', quantity: 2 }],
}

/** 快递面单：100×150 热敏纸，宽>高不存在——竖版面单 */
export function buildShippingLabel(studio: DesignStudio): void {
  studio.document.create() // 从空白文档开始搭建（默认打开的欢迎模板仅用于设计器试用）
  studio.document.rename('快递面单')
  const page = studio.page.active
  page.update({ name: '面单', width: 100, height: 150 })

  // 收寄件区
  page.elements.add({
    type: 'rect',
    x: 6,
    y: 6,
    width: 88,
    height: 60,
    props: { fill: '#ffffff', stroke: '#333333', strokeWidth: 0.4 },
  })
  page.elements.add({
    type: 'text',
    x: 10,
    y: 10,
    width: 80,
    height: 8,
    props: {
      content: {
        format: 'plain',
        value: '收件人：{{ customer.name }}  {{ customer.phone }}',
      },
      fontSize: 10,
      fontWeight: '700',
    },
  })
  page.elements.add({
    type: 'text',
    x: 10,
    y: 20,
    width: 80,
    height: 16,
    props: {
      content: { format: 'plain', value: '地址：{{ customer.address }}' },
      fontSize: 9,
      autoHeight: true,
    },
  })
  page.elements.add({
    type: 'line',
    x: 10,
    y: 38,
    width: 80,
    height: 0,
    points: [
      { x: 10, y: 38 },
      { x: 90, y: 38 },
    ],
    props: { color: '#333333', strokeWidth: 0.3, dash: 'dashed' },
  })
  page.elements.add({
    type: 'text',
    x: 10,
    y: 42,
    width: 80,
    height: 8,
    props: {
      content: {
        format: 'plain',
        value: '内件：{{ items[0].name }} × {{ items[0].quantity }}',
      },
      fontSize: 9,
    },
  })

  // 运单条码与二维码
  page.elements.add({
    type: 'barcode',
    x: 12,
    y: 76,
    width: 76,
    height: 18,
    props: {
      value: '{{ order.trackingNo }}',
      format: 'CODE128',
      displayValue: true,
      fontSize: 9,
    },
  })
  page.elements.add({
    type: 'qrcode',
    x: 8,
    y: 104,
    width: 26,
    height: 26,
    props: { value: '{{ order.trackingNo }}', level: 'M' },
  })
  page.elements.add({
    type: 'text',
    x: 40,
    y: 112,
    width: 52,
    height: 10,
    props: {
      content: { format: 'plain', value: '运单号：{{ order.trackingNo }}' },
      fontSize: 9,
    },
  })
}

export function createShippingLabelDocument(): PrintDocument {
  const studio = createDesigner({ storage: false })
  try {
    buildShippingLabel(studio)
    return studio.document.data
  } finally {
    studio.dispose()
  }
}

export async function renderShippingLabel(): Promise<string> {
  const studio = createDesigner({
    initialDocument: createShippingLabelDocument(),
    storage: false,
  })
  try {
    const { html } = await studio.toHTML(shippingLabelInput)
    return html
  } finally {
    studio.dispose()
  }
}
