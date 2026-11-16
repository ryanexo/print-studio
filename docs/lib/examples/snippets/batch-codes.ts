import { createDesigner } from '@printstack/print-studio'
import type { DesignStudio } from '@printstack/print-studio'

export type BatchCodesInput = {
  assets: Array<{ name: string; assetNo: string; qrPayload: string }>
}

export const batchCodesInput: BatchCodesInput = {
  assets: Array.from({ length: 12 }, (_, i) => {
    return {
      name: `资产 ${String(i + 1).padStart(3, '0')}`,
      assetNo: `ZC2026${String(i + 1).padStart(4, '0')}`,
      qrPayload: `https://ams.example.com/asset/ZC2026${String(i + 1).padStart(4, '0')}`,
    }
  }),
}

/** 资产标签：二维码 + 一维码双码同排，grid 平铺、超页自动分页 */
export function buildBatchCodes(studio: DesignStudio): void {
  studio.document.create() // 从空白文档开始搭建（默认打开的欢迎模板仅用于设计器试用）
  studio.document.rename('资产码标')
  const page = studio.page.active
  page.update({ name: '资产标签', width: 210, height: 297 })

  const card = page.elements.add({
    type: 'rect',
    x: 10,
    y: 10,
    width: 92,
    height: 34,
    props: { fill: '#ffffff', stroke: '#cccccc', strokeWidth: 0.3, radius: 2 },
  })
  const qrcode = page.elements.add({
    type: 'qrcode',
    x: 13,
    y: 14,
    width: 26,
    height: 26,
    props: { value: '{{ qrPayload }}', level: 'M', margin: 1 },
  })
  const name = page.elements.add({
    type: 'text',
    x: 44,
    y: 16,
    width: 55,
    height: 8,
    props: {
      content: { format: 'plain', value: '{{ name }}' },
      fontSize: 10,
      fontWeight: '700',
    },
  })
  const barcode = page.elements.add({
    type: 'barcode',
    x: 44,
    y: 26,
    width: 55,
    height: 13,
    props: { value: '{{ assetNo }}', format: 'CODE128', displayValue: false },
  })

  const group = studio.repeatGroup.create({
    pageId: page.id,
    elementIds: [card.id, qrcode.id, name.id, barcode.id],
    name: '资产标签阵列',
    collection: 'assets',
    direction: 'grid',
    columns: 2,
    gapX: 4,
    gapY: 4,
    positionMode: 'flow',
  })
  if (!group) {
    throw new Error('循环区块创建失败')
  }
}

export async function renderBatchCodes(): Promise<string> {
  const studio = createDesigner({ storage: false })
  try {
    buildBatchCodes(studio)
    const { html } = await studio.toHTML(batchCodesInput)
    return html
  } finally {
    studio.dispose()
  }
}
