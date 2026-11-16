import { createDesigner } from '@printstack/print-studio'
import type { PdfResult, PrintDocument } from '@printstack/print-studio'

/** 示例输入：面单内件清单（全部收件人共用） */
const labelItems = [{ name: '热敏纸 80mm', quantity: 2 }]

/** 快递面单文档（100×150 热敏纸）；构建后立即销毁构建用实例 */
function createShippingLabelDocument(): PrintDocument {
  const studio = createDesigner({ storage: false })
  try {
    studio.document.create() // 从空白文档开始搭建（默认打开的欢迎模板仅用于设计器试用）
    studio.document.rename('快递面单')
    const page = studio.page.active
    page.update({ name: '面单', width: 100, height: 150 })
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
    return studio.document.data
  } finally {
    studio.dispose()
  }
}

/** 批量导出：同一模板对多条数据逐份生成 PDF Blob */
export async function exportShippingLabelsBatch(
  recipients: Array<{
    name: string
    phone: string
    address: string
    trackingNo: string
  }>,
): Promise<Array<{ file: string; result: PdfResult }>> {
  const studio = createDesigner({
    initialDocument: createShippingLabelDocument(),
    storage: false,
  })
  const results: Array<{ file: string; result: PdfResult }> = []
  try {
    for (const [index, recipient] of recipients.entries()) {
      const input = {
        order: { trackingNo: recipient.trackingNo },
        customer: {
          name: recipient.name,
          phone: recipient.phone,
          address: recipient.address,
        },
        items: labelItems,
      }
      const result = await studio.toPDF(input)
      results.push({ file: `label-${recipient.trackingNo}.pdf`, result })
      console.log(
        `第 ${index + 1} 份完成：${result.blob.size} 字节，告警 ${result.warnings.length} 条`,
      )
    }
    return results
  } finally {
    studio.dispose()
  }
}

export function downloadBlobs(
  results: Array<{ file: string; result: PdfResult }>,
): void {
  for (const { file, result } of results) {
    const url = URL.createObjectURL(result.blob)
    const link = document.createElement('a')
    link.href = url
    link.download = file
    link.click()
    URL.revokeObjectURL(url)
  }
}
