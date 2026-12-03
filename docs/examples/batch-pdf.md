# PDF 批量导出

物流发运场景：复用同一份 100 × 150 mm 快递面单模板，针对多位收件人数据逐份生成独立的 PDF Blob 文件并下载归档。

## 在线演示

<CodeDemo source-preview id="batch-pdf" title="多收件人快递面单 PDF 批量导出" :height="720" />

## 示例输入数据

```ts
interface RecipientRecord {
  name: string
  phone: string
  address: string
  trackingNo: string
}

const recipients: RecipientRecord[] = [
  {
    name: '张女士',
    phone: '13800000000',
    address: '上海市浦东新区世纪大道 100 号',
    trackingNo: 'SF102600118',
  },
  {
    name: '李先生',
    phone: '13900000000',
    address: '杭州市西湖区文一西路 96 号',
    trackingNo: 'SF102600119',
  },
]
```

## 关键实现讲解

| API / 配置 | 用途 |
| --- | --- |
| `printer.toPDF(template, input)` | 逐条数据产出独立 `PdfResult { blob, warnings, execution }` |
| `URL.createObjectURL(blob)` | 业务侧触发浏览器下载，下载后立即调用 `URL.revokeObjectURL()` 释放 |

## 逐份导出与逐份打印示例

```ts
import { createPrinter } from '@printstack/print-studio/printer'
import type { PrintDocument } from '@printstack/print-studio/core'

function downloadPdf(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

export async function exportShippingPdfs(
  template: PrintDocument,
  list: RecipientRecord[],
): Promise<void> {
  const printer = createPrinter()

  try {
    for (const recipient of list) {
      const { blob, warnings } = await printer.toPDF(template, {
        order: { trackingNo: recipient.trackingNo },
        customer: recipient,
        items: [{ name: '热敏纸 80mm', quantity: 2 }],
      })
      if (warnings.length > 0) {
        console.warn(`${recipient.trackingNo} 导出告警：`, warnings)
      }
      downloadPdf(blob, `${recipient.trackingNo}.pdf`)
    }
  } finally {
    printer.dispose()
  }
}
```

## 注意事项

- **单实例复用**：整个批次只需创建一个 `printer`（或 `studio`）实例，最后在 `finally` 中 `dispose()`。
- **合并多页 PDF vs 独立单份 PDF**：本案例为每条数据生成一份独立 PDF；如果希望合成**一份多页 PDF**（每位收件人占一页），请在模板中使用循环区块 `direction: 'page'` 并单次调用 `toPDF()`。
- 单条数据的图片或字段缺失不会中断后续批次，但应逐份收集并检查 `warnings`。
