# 导出 HTML / PDF 与批量输出

当业务需要归档 PDF 文件、将排版结果嵌入自定义容器展示，或针对多条订单/客户数据批量导出文件时，使用 `toHTML()` 与 `toPDF()`。所有导出方法均只返回内存结果，**不自动触发浏览器下载**。

## 导出 HTML 与 PDF

```ts
import { createDesigner } from '@printstack/print-studio'

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

export async function exportOrderFiles(
  templateJson: string,
  input: Record<string, unknown>,
  previewContainer: HTMLElement | null,
): Promise<void> {
  const studio = createDesigner({ storage: false })

  try {
    studio.document.loadJson(templateJson)

    // 1. 导出独立 HTML 文档（必须通过 iframe.srcdoc 隔离嵌入，勿塞入 innerHTML）
    const htmlResult = await studio.toHTML(input, { title: '销售订单' })
    if (htmlResult.warnings.length > 0) {
      console.warn('HTML 导出告警：', htmlResult.warnings)
    }
    if (previewContainer) {
      const iframe = document.createElement('iframe')
      iframe.srcdoc = htmlResult.html
      iframe.style.width = '100%'
      iframe.style.height = '100%'
      previewContainer.replaceChildren(iframe)
    }

    // 2. 导出 PDF Blob 并由宿主触发下载
    const pdfResult = await studio.toPDF(
      input,
      { rasterPxPerMm: 300 / 25.4 },
      { timeoutMs: 30000 },
    )
    if (pdfResult.warnings.length > 0) {
      console.warn('PDF 导出告警：', pdfResult.warnings)
    }
    downloadBlob(pdfResult.blob, 'sales-order.pdf')
  } finally {
    studio.dispose()
  }
}
```

- `HtmlResult` 与 `PdfResult` 均包含 `warnings: string[]` 与 `execution: { durationMs: number }`（记录数据展开与解析耗时）。
- `toHTML()` 返回含 `<html>` / `<head>` / `@media screen` 的完整文档，嵌入页面时必须使用 `iframe.srcdoc`，避免样式污染宿主页面。
- 导出可支持中止与超时：通过第三个参数 `execution: { signal, timeoutMs }` 控制（默认 `60000ms`）；注意同步计算阶段无法被立刻中断。

<CodeDemo id="output" title="HTML / PDF 导出、分页与告警验证演示" :height="540" />

## 自定义字体与图片资源

在 `createDesigner({ rendering })` 或 `createPrinter({ rendering })` 中配置字体与图片超时：

```ts
import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({
  storage: false,
  rendering: {
    imageLoadTimeoutMs: 15000,
    fonts: [
      {
        family: 'Noto Sans SC',
        url: '/fonts/NotoSansSC-Regular.woff2',
        weight: '400',
      },
      {
        family: 'Noto Sans SC',
        url: '/fonts/NotoSansSC-Bold.woff2',
        weight: '700',
      },
    ],
  },
})
```

- **字体匹配**：元素的 `fontFamily` 必须与 `rendering.fonts[].family` 精确一致；粗体需提供对应 `weight` 的字体文件。跨域字体与远程图片必须允许 CORS 读取。
- **超时与降级**：单张图片解码超过 `imageLoadTimeoutMs`（默认 `15000ms`）会绘制失败占位并记录告警，不中断输出；字体加载失败会以 `render.font-load-failed` 拒绝输出，总资源准备超时抛出 `render.resource-timeout`。

## 批量输出策略

按业务产出形态选择两种批量方式：

| 业务产出需求 | 实现方式 | 适用案例 |
| --- | --- | --- |
| 多条数据合为**一份**多页 PDF / 一次打印 | 使用模板内 `repeatGroup`（`direction: 'grid' \| 'vertical' \| 'page'`），单次调用 `toPDF({ items })` | [商品标签](/examples/product-label)、[二维码与条码批量打印](/examples/batch-codes) |
| 每条数据各自生成**一份独立 PDF** | 复用同一个 `studio` 或 `printer` 实例，循环调用 `await printer.toPDF(template, item)` | [PDF 批量导出](/examples/batch-pdf) |

```ts
import { createPrinter } from '@printstack/print-studio/printer'
import type { PrintDocument } from '@printstack/print-studio/core'

interface RecipientInput {
  trackingNo: string
  customer: { name: string; phone: string; address: string }
}

export async function exportBatchPdfs(
  template: PrintDocument,
  recipients: RecipientInput[],
): Promise<Array<{ filename: string; blob: Blob; warnings: string[] }>> {
  const printer = createPrinter()
  const results: Array<{ filename: string; blob: Blob; warnings: string[] }> =
    []

  try {
    for (const recipient of recipients) {
      const { blob, warnings } = await printer.toPDF(template, {
        order: { trackingNo: recipient.trackingNo },
        customer: recipient.customer,
      })
      results.push({
        filename: `${recipient.trackingNo}.pdf`,
        blob,
        warnings,
      })
    }
    return results
  } finally {
    printer.dispose()
  }
}
```

<CodeDemo id="batch-export" title="批量生成与导出多份 PDF 演示" :height="540" />

## 限制与注意事项

- 输出格式仅包含 HTML、PDF 与模板 JSON，不提供 PNG / JPG 位图导出。
- 旋转元素导出 PDF 时通过 SVG `foreignObject` 光栅化，可通过 `PdfParseOptions.rasterPxPerMm`（默认 `300 / 25.4`）调整清晰度。
- 完整选项与返回类型见 [输出与渲染 API](/api/output)。
