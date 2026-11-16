import { createDesigner } from '@printstack/print-studio'
import type { DesignStudio } from '@printstack/print-studio'

export type ProductLabelInput = {
  items: Array<{
    name: string
    spec: string
    price: number
    barcode: string
  }>
}

export const productLabelInput: ProductLabelInput = {
  items: [
    {
      name: '热敏纸 80mm',
      spec: '80×60mm',
      price: 12.5,
      barcode: '6901234500001',
    },
    { name: '碳带', spec: '110×300m', price: 28, barcode: '6901234500002' },
    { name: '扫描枪', spec: 'HD-6621', price: 199, barcode: '6901234500003' },
    { name: '标签纸', spec: '60×40mm', price: 9.9, barcode: '6901234500004' },
    { name: '打印头', spec: '203dpi', price: 320, barcode: '6901234500005' },
    { name: '清洁卡', spec: 'ISO', price: 15, barcode: '6901234500006' },
  ],
}

/** 单枚标签：底框 + 品名规格 + 价格 + 条码，由循环区块 grid 平铺 */
export function buildLabelElements(
  studio: DesignStudio,
  pageId: string,
): string[] {
  const page = studio.page.get(pageId)
  if (!page) {
    throw new Error('页面不存在')
  }
  const card = page.elements.add({
    type: 'rect',
    x: 10,
    y: 10,
    width: 60,
    height: 42,
    props: { fill: '#ffffff', stroke: '#cccccc', strokeWidth: 0.3, radius: 2 },
  })
  const name = page.elements.add({
    type: 'text',
    x: 12.5,
    y: 13,
    width: 55,
    height: 8,
    props: {
      content: { format: 'plain', value: '{{ name }}' },
      fontSize: 9,
      fontWeight: '700',
    },
  })
  const spec = page.elements.add({
    type: 'text',
    x: 12.5,
    y: 21,
    width: 55,
    height: 6,
    props: {
      content: { format: 'plain', value: '规格：{{ spec }}' },
      fontSize: 7,
      color: '#666666',
    },
  })
  const price = page.elements.add({
    type: 'text',
    x: 12.5,
    y: 27,
    width: 55,
    height: 8,
    props: {
      content: { format: 'plain', value: '¥{{ price | number:2 }}' },
      fontSize: 11,
      fontWeight: '700',
    },
  })
  const code = page.elements.add({
    type: 'barcode',
    x: 15,
    y: 36,
    width: 50,
    height: 12,
    props: { value: '{{ barcode }}', format: 'CODE128', displayValue: false },
  })
  return [card.id, name.id, spec.id, price.id, code.id]
}

export function buildProductLabels(studio: DesignStudio): void {
  studio.document.create() // 从空白文档开始搭建（默认打开的欢迎模板仅用于设计器试用）
  studio.document.rename('商品标签')
  const page = studio.page.active
  page.update({ name: '标签阵列', width: 210, height: 297 })

  const elementIds = buildLabelElements(studio, page.id)
  const group = studio.repeatGroup.create({
    pageId: page.id,
    elementIds,
    name: '商品标签阵列',
    collection: 'items',
    direction: 'grid',
    columns: 3,
    gapX: 2.5,
    gapY: 3,
    positionMode: 'flow',
  })
  if (!group) {
    throw new Error('循环区块创建失败')
  }
}

export async function renderProductLabels(): Promise<string> {
  const studio = createDesigner({ storage: false })
  try {
    buildProductLabels(studio)
    const { html, warnings } = await studio.toHTML(productLabelInput)
    console.log('商品标签告警：', warnings)
    return html
  } finally {
    studio.dispose()
  }
}
