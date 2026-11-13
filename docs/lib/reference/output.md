# 预览 / 打印 / 导出

DesignStudio 的四个输出入口共用同一条渲染管线：解析绑定 → 展开循环 → 物化页面模板 → 生成 HTML / PDF。所有输出都以「输入数据快照」渲染，不修改模板。

## 输出 API 一览

| 调用 | 返回 | 用途 |
| --- | --- | --- |
| `studio.preview(input?, options?)` | `Promise<PreviewHandle>` | 浏览器内预览（全屏遮罩或指定容器） |
| `studio.print(input?, options?)` | `Promise<{ warnings: string[] }>` | 打开浏览器打印对话框 |
| `studio.toHTML(input?, options?, execution?)` | `Promise<HtmlResult>` | 生成独立 HTML 字符串 |
| `studio.toPDF(input?, options?, execution?)` | `Promise<PdfResult>` | 生成 PDF Blob |
| `studio.export.json()` | `string` | 模板 JSON |
| `studio.export.html(input?)` | `Promise<HtmlResult>` | 生成并**下载** .html 文件 |
| `studio.export.pdf(input?)` | `Promise<PdfResult>` | 生成并**下载** .pdf 文件 |

`input` 为 `Record<string, unknown>`，省略时取数据源示例数据。

## preview()

```ts
// 全屏遮罩预览（带关闭按钮）
const handle = await studio.preview(input)
handle.close() // 关闭并中止加载

// 嵌入指定容器
const embedded = await studio.preview(input, { container: document.getElementById('pv')! })
console.log(embedded.element, embedded.warnings)
```

<ApiTable
  label="BrowserOutputOptions"
  :defaults="true"
  :rows="[
    { name: 'container', type: 'HTMLElement', summary: '预览 iframe 宿主容器', description: '需明确高度；缺省为全屏遮罩' },
    { name: 'signal', type: 'AbortSignal', summary: '取消渲染与帧就绪等待' },
    { name: 'timeoutMs', type: 'number', summary: '等待上限', default: '60000', description: '覆盖字体准备、渲染与 iframe 资源就绪' },
  ]"
/>

`PreviewHandle`：`element: HTMLIFrameElement`（sandbox 限制脚本）、`warnings: string[]`、`close()`。

## print()

```ts
const { warnings } = await studio.print(input, { timeoutMs: 30000 })
```

内部经隐藏 iframe 调用浏览器打印（`afterprint` 后自动清理，60s 兜底）。**返回成功只代表打印任务已提交**，不代表用户确认或设备出纸；打印对话框与出纸由浏览器和用户控制。

## toHTML() / toPDF()

```ts
const { html, warnings, execution } = await studio.toHTML(input, { title: '销售订单' })
const { blob } = await studio.toPDF(input, undefined, { timeoutMs: 30000 })
```

- `HtmlParseOptions`：`title?`（输出 `<title>`，默认文档名）、`fontCss?`（补充字体 CSS）、`signal?`。
- `PdfParseOptions`：`rasterPxPerMm?`（旋转元素光栅化密度，默认 `300/25.4`）、`fontCss?`、`signal?`。
- `execution`（`RenderExecutionOptions`）：`signal?` + `timeoutMs?`（默认 60000，必须为有限正数）；同步计算阶段无法被立即中断。

结果类型：

```ts
interface HtmlResult { html: string; warnings: string[]; execution: RenderExecution }
interface PdfResult { blob: Blob; warnings: string[]; execution: RenderExecution }

interface RenderExecution {
  backend: 'hybrid' | 'main' | 'worker'
  durationMs: number
  reason?: 'disabled' | 'unavailable' | 'custom-parser' | 'element-capability'
}
```

`execution` 用于诊断耗时与执行路径；业务逻辑以输出内容和 `warnings` 为准。

## 五种「预览」形态辨析

| 形态 | 调用 | 说明 |
| --- | --- | --- |
| 模板编辑视图 | `studio.mount({ el })` | 设计器画布，编辑态（示例数据或空白） |
| 带数据画布预览 | `settings.previewWithData` | 画布按 `sampleData` 渲染 |
| 带数据输出预览 | `studio.preview(input)` | 渲染真实数据的成品视图（iframe 隔离） |
| 打印预览 | `studio.print(input)` | 浏览器打印对话框内的预览 |
| 静态结果 | `studio.toHTML(input)` | 自行嵌入页面/弹窗展示 |

## 字体与资源

自定义字体经 `rendering.fonts` 配置（`PrintFont { family, url, style?, weight? }`），运行时在布局测量前加载本次使用的字体。跨域字体需允许嵌入（CORS）。字体、图片等资源失败产生告警，不中断输出。

## 批量输出

```ts
for (const customer of customers) {
  const { blob } = await studio.toPDF({ customer })
  // 逐份下载或收集后统一处理
}
```

批量渲染共用同一实例即可；PDF 导出过程中设计器内会显示可暂停 / 取消 / 恢复的进度对话框（`pauseExport / resumeExport / cancelExport`）。
