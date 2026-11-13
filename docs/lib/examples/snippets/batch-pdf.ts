import { createPrintStudio } from 'print-studio'
import type { DesignStudio } from 'print-studio'
import type { PdfResult } from 'print-studio'

import { createShippingLabelDocument, shippingLabelInput } from './shipping-label'

/** 批量导出：同一模板对多条数据逐份生成 PDF Blob */
export async function exportShippingLabelsBatch(
  recipients: Array<{ name: string; phone: string; address: string; trackingNo: string }>,
): Promise<Array<{ file: string; result: PdfResult }>> {
  const studio = createPrintStudio({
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
        items: shippingLabelInput.items,
      }
      const result = await studio.toPDF(input)
      results.push({ file: `label-${recipient.trackingNo}.pdf`, result })
      console.log(`第 ${index + 1} 份完成：${result.blob.size} 字节，告警 ${result.warnings.length} 条`)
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
