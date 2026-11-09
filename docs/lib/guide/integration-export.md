# 导出文件

需要把输出结果落成文件（下载、上传、归档）时使用导出能力：`export.html()` / `export.pdf()` 返回内容，`toHTML()` / `toPDF()` 额外接收输出选项与取消信号，`export.json()` 序列化可编辑模板。文件下载由宿主完成，库只产出内容。选项类型细节见[输出与渲染选项](./output-options)。

<ExampleFrame example="output" title="导出与数据场景练习" />

## 基本用法

```ts
// 与 toHTML/toPDF 默认行为一致
const html = await studio.export.html(input)
const pdf = await studio.export.pdf(input)

// 需要输出选项或取消信号时
const titled = await studio.toHTML(input, { title: '客户订单' })
const highQuality = await studio.toPDF(input, undefined, {
  rasterPxPerMm: 300 / 25.4,
})

// 序列化可编辑模板（不是输出结果）
const json = studio.export.json()
```

返回结构：

| 结果 | 成员 | 说明 |
| --- | --- | --- |
| `HtmlResult` | `html` / `warnings` / `execution` | 完整独立 HTML；`execution` 提供耗时、执行后端等诊断信息 |
| `PdfResult` | `blob` / `warnings` / `execution` | PDF Blob，可直接下载或上传 |
| 模板 JSON | `string` | 保留数据源、循环与跟随配置，可用 `loadJson` 恢复 |

JSON 是可编辑模板，HTML / PDF 是本次注入数据后的输出，不能通过 `loadJson` 恢复成可编辑模板。业务逻辑以输出内容和告警为准，`execution` 用于诊断。

宿主下载的常见实现：

```ts
function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

downloadBlob(
  new Blob([html.html], { type: 'text/html;charset=utf-8' }),
  'order.html',
)
downloadBlob(pdf.blob, 'order.pdf')
```

## 输出选项

`toHTML(input, htmlOptions?, execution?)` 与 `toPDF(input, pdfOptions?, execution?)`：

| 选项集 | 字段 | 说明 |
| --- | --- | --- |
| `HtmlParseOptions` | `title` | 输出 HTML 的 `<title>`，缺省为文档名 |
| | `fontCss` | 追加注入的 `@font-face` CSS，覆盖自动收集结果 |
| | `signal` | 取消输出 |
| `PdfParseOptions` | `rasterPxPerMm` | 旋转元素光栅化密度，默认约 300dpi |
| | `fontCss` / `signal` | 同上 |
| `RenderExecutionOptions` | `signal` / `timeoutMs` | 控制整次输出任务（默认超时 60000ms） |

## 字体与资源准备

输出会从可见元素及实际使用的页面模板收集字体，按绑定后的文本请求字形，在布局测量与分页前完成加载。宿主声明过的可读取 `@font-face` 会被自动复用；无法读取（跨域样式表、仅 `FontFace` 动态添加）时显式配置：

```ts
import { createPrintStudio } from 'print-studio'
import type { PrintFont } from 'print-studio'

const fonts: PrintFont[] = [
  { family: 'Receipt', url: '/fonts/receipt-regular.woff2', weight: '400' },
  { family: 'Receipt', url: '/fonts/receipt-bold.woff2', weight: '700' },
]
const studio = createPrintStudio({ storage: false, rendering: { fonts } })
```

`PrintFont` 的 `family/url` 必填，`style/weight` 可选（默认 `normal`）；元素的字族、字重应与定义匹配。相对 URL 以宿主页面的 `document.baseURI` 解析；远程字体须允许跨域读取并符合宿主 CSP。HTML 会嵌入本次实际使用且可读取的 Web 字体；PDF 中使用 Web 字体的文本走光栅化路径，不保证可选中。编辑画布也要显示业务字体时，在宿主 CSS 中声明相应 `@font-face`。

## 取消、超时与批量

```ts
import type { PdfResult } from 'print-studio'

// 取消与超时
const controller = new AbortController()
const task = studio.toPDF(input, undefined, {
  signal: controller.signal,
  timeoutMs: 30000,
})
controller.abort()
try {
  await task
} catch (error) {
  if (!controller.signal.aborted) {
    throw error
  }
}

// 同一模板批量输出：按顺序生成独立 PDF，不合并
const inputs = [orderA, orderB, orderC]
const files: PdfResult[] = []
for (const input of inputs) {
  files.push(await studio.export.pdf(input))
}
```

浏览器可能拦截连续下载；批量业务建议生成后提供明确的下载操作。输出开始时会保留文档与输入快照，等待期间继续编辑不影响本次输出。

## 输出前检查

- 将 `warnings` 展示给业务用户，尤其关注缺失字段、数组绑定和资源加载告警。
- 空数组、长字符串、大量明细、跨页签字区与不同纸张必须用真实数据预览验证。
- 中文字体、远程图片、浏览器打印设置都会影响最终效果；确认字体许可允许嵌入。

## 预期结果

- `toHTML` 返回带 `@page` 页面尺寸的完整 HTML，独立打开即可打印预览。
- `toPDF` 返回与页面尺寸一致的 PDF；多页文档自动分页。
- 超时或取消时 Promise 拒绝；`signal.aborted` 为 `true` 表示是主动取消而非失败。
- `export.json()` 不会清除 `dirty`，也不触发 `onSave`。

至此接入主线完成。深入的编辑能力从[文档操作](./document)与[页面与元素](./design-api)继续。
