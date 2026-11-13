# 10. 导出 PDF 与 HTML

`toPDF()` 返回 PDF Blob，`toHTML()` 返回独立 HTML 字符串；`export.pdf()` / `export.html()` 额外触发下载。

<PlaygroundEmbed example="renderer" title="第 10 课：纯输出与 PDF 下载" :height="720" />

## PDF

```ts
const { blob, warnings, execution } = await studio.toPDF(input, {
  rasterPxPerMm: 300 / 25.4, // 旋转元素光栅化密度，默认 300dpi
})
console.log(execution.backend, execution.durationMs)

// 下载
const url = URL.createObjectURL(blob)
const link = document.createElement('a')
link.href = url
link.download = 'order.pdf'
link.click()
URL.revokeObjectURL(url)

// 或直接 export.pdf（渲染 + 下载一步）
await studio.export.pdf(input)
```

PDF 管线要点：

- jsPDF 按 `unit: 'mm'` 精确排版，非旋转元素矢量输出；
- **旋转元素统一光栅化**（SVG foreignObject → Canvas → addImage），密度由 `rasterPxPerMm` 控制；
- jspdf 按需懒加载（独立 chunk），首屏不含 PDF 能力；
- 字体自动收集嵌入；自定义字体经 `rendering.fonts` 配置。

## HTML

```ts
const { html, warnings } = await studio.toHTML(input, { title: '销售订单' })
// html 是自包含文档：<style> + @page 规则 + .print-page 分节
await studio.export.html(input) // 渲染 + 下载 .html
```

## 选项与取消

```ts
// HtmlParseOptions: { title?, fontCss?, signal? }
// PdfParseOptions: { rasterPxPerMm?, fontCss?, signal? }
// execution: { signal?, timeoutMs? } —— 第三参数
const { blob } = await studio.toPDF(input, undefined, {
  timeoutMs: 30000,
  // signal: controller.signal,
})
```

`timeoutMs` 默认 60000，必须为有限正数；覆盖字体准备与渲染。同步计算阶段无法被立即中断。

## 执行诊断

```ts
interface RenderExecution {
  backend: 'hybrid' | 'main' | 'worker'
  durationMs: number
  reason?: 'disabled' | 'unavailable' | 'custom-parser' | 'element-capability'
}
```

业务以输出内容和 `warnings` 为准；`execution` 用于诊断耗时与执行路径。

## 字体准备

```ts
const fonts = [
  { family: 'Receipt', url: '/fonts/receipt-regular.woff2', weight: '400' },
  { family: 'Receipt', url: '/fonts/receipt-bold.woff2', weight: '700' },
]
const studio = createPrintStudio({ storage: false, rendering: { fonts } })
```

`fontFamily: 'Receipt'` 的元素在渲染前自动加载对应字体文件；跨域字体需 CORS 允许嵌入。

## 没有 PNG / JPG 导出

内置导出格式为 **HTML / PDF / 模板 JSON**，没有位图导出 API。需要图片时可在 PDF 基础上用宿主侧库转换，或直接使用 HTML 嵌入。

下一课：[批量打印与导出](./batch)。
