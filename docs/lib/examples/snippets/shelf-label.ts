import { createDesigner } from '@printstack/print-studio'
import type { DesignStudio } from '@printstack/print-studio'

export type ShelfLabelInput = {
  zone: string
  shelf: string
  items: Array<{ name: string; location: string; code: string }>
}

export const shelfLabelInput: ShelfLabelInput = {
  zone: 'A',
  shelf: '03-2',
  items: [
    { name: '热敏纸 80mm', location: 'A-03-2-01', code: 'A03202600118' },
    { name: '碳带', location: 'A-03-2-02', code: 'A03202600119' },
    { name: '标签纸', location: 'A-03-2-03', code: 'A03202600120' },
  ],
}

/** 货架标签：区位标题 + 库位 + 一维码，vertical 逐条排布 */
export function buildShelfLabels(studio: DesignStudio): void {
  studio.document.create() // 从空白文档开始搭建（默认打开的欢迎模板仅用于设计器试用）
  studio.document.rename('货架标签')
  const page = studio.page.active
  page.update({ name: '货架标签', width: 100, height: 150 })

  page.elements.add({
    type: 'text',
    x: 8,
    y: 8,
    width: 84,
    height: 12,
    props: {
      content: { format: 'plain', value: '{{ zone }} 区 · 货架 {{ shelf }}' },
      fontSize: 14,
      fontWeight: '700',
    },
  })
  page.elements.add({
    type: 'line',
    x: 8,
    y: 24,
    width: 84,
    height: 0,
    points: [
      { x: 8, y: 24 },
      { x: 92, y: 24 },
    ],
    props: { color: '#333333', strokeWidth: 0.4 },
  })

  const name = page.elements.add({
    type: 'text',
    x: 10,
    y: 32,
    width: 60,
    height: 8,
    props: {
      content: { format: 'plain', value: '{{ name }}' },
      fontSize: 9,
      fontWeight: '600',
    },
  })
  const location = page.elements.add({
    type: 'text',
    x: 10,
    y: 40,
    width: 60,
    height: 6,
    props: {
      content: { format: 'plain', value: '库位：{{ location }}' },
      fontSize: 8,
      color: '#555555',
    },
  })
  const code = page.elements.add({
    type: 'barcode',
    x: 14,
    y: 48,
    width: 56,
    height: 14,
    props: {
      value: '{{ code }}',
      format: 'CODE128',
      displayValue: true,
      fontSize: 7,
    },
  })

  const group = studio.repeatGroup.create({
    pageId: page.id,
    elementIds: [name.id, location.id, code.id],
    name: '库位列表',
    collection: 'items',
    direction: 'vertical',
    positionMode: 'flow',
  })
  if (!group) {
    throw new Error('循环区块创建失败')
  }
}

export async function renderShelfLabels(): Promise<string> {
  const studio = createDesigner({ storage: false })
  try {
    buildShelfLabels(studio)
    const { html } = await studio.toHTML(shelfLabelInput)
    return html
  } finally {
    studio.dispose()
  }
}
