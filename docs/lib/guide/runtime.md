# 打印运行时

```ts
import { createPrintStudio } from 'print-studio'

const studio = createPrintStudio({
  rendering: { worker: false, workerTimeoutMs: 60000 },
})
```

## PrintStudioOptions

| 选项 | 类型与默认值 | 含义 |
| --- | --- | --- |
| `elements` | `ElementDefinition[]`，默认内置八种元素 | 添加自定义元素，同类型覆盖实例内的内置定义 |
| `parsers` | `DocumentParser<unknown, unknown>[]`，默认内置 `html` / `pdf` | 添加解析器，同 ID 覆盖实例内的解析器 |
| `rendering.worker` | `boolean`，`false` | 是否启用 Worker / hybrid 调度 |
| `rendering.workerTimeoutMs` | 有限正数，`60000` | Worker 请求超时，单位 ms |
| `errors` | `ErrorRuntime`，默认新建 | 注入统一异常处理运行时 |

不同实例各有元素、解析器注册表与输出资源。修改一个实例的注册表不会同步到其他实例。

## 方法与返回值

以下 `template` 为 `PrintDocument`，`data` 为 `Record<string, unknown>`，没有业务数据时显式传入 `{}`。

| 方法 | Promise 结果 | 用途 |
| --- | --- | --- |
| `toHTML(template, data, options?, execution?)` | `{ html, warnings, execution }` | 展开绑定、循环区块和分页，生成完整 HTML |
| `toPDF(template, data, options?, execution?)` | `{ blob, warnings, execution }` | 展开文档后生成 PDF Blob |
| `preview(template, data, options?)` | `{ element, close, warnings }` | 创建 iframe 预览并等待字体、图片就绪 |
| `print(template, data, options?)` | `{ warnings }` | 创建隐藏 iframe 并调用浏览器打印 |
| `dispose()` | `void`，同步方法 | 销毁 Worker、预览、待处理输出资源和清理定时器 |

`toHTML` / `toPDF` 在调用时克隆模板与数据，不将展开结果写回原模板。结果的 `warnings` 为字符串数组，应在宿主界面中展示或记录；局部元素输出降级的控制台告警不一定包含在此数组中。

`print()` 成功返回表示已调用浏览器打印，不代表用户确认了打印，也不提供打印机是否完成的状态。iframe 在 `afterprint` 后清理，事件缺失时有 60 秒兜底清理。

### TypeScript 调用契约

```ts
import type {
  BrowserOutputOptions,
  HtmlParseOptions,
  PdfParseOptions,
  PrintDocument,
  PrintStudio,
  RenderExecutionOptions,
} from 'print-studio'

type HtmlResult = Awaited<ReturnType<PrintStudio['toHTML']>>
type PdfResult = Awaited<ReturnType<PrintStudio['toPDF']>>
type PreviewResult = Awaited<ReturnType<PrintStudio['preview']>>
type PrintResult = Awaited<ReturnType<PrintStudio['print']>>
type RenderExecution = HtmlResult['execution']

type OutputAPI = {
  toHTML(
    template: PrintDocument,
    data: Record<string, unknown>,
    options?: HtmlParseOptions,
    execution?: RenderExecutionOptions,
  ): Promise<HtmlResult>
  toPDF(
    template: PrintDocument,
    data: Record<string, unknown>,
    options?: PdfParseOptions,
    execution?: RenderExecutionOptions,
  ): Promise<PdfResult>
  preview(
    template: PrintDocument,
    data: Record<string, unknown>,
    options?: BrowserOutputOptions,
  ): Promise<PreviewResult>
  print(
    template: PrintDocument,
    data: Record<string, unknown>,
    options?: BrowserOutputOptions,
  ): Promise<PrintResult>
  dispose(): void
}
```

这些结果别名由公开签名推导，不需要从内部路径导入；`HtmlResult` 为 `{ html: string; warnings: string[]; execution: RenderExecution }`，`PdfResult` 把 `html` 替换为 `blob: Blob`；`PreviewResult` 为 `{ element: HTMLIFrameElement; close(): void; warnings: string[] }`，`PrintResult` 为 `{ warnings: string[] }`。

### 解析选项

| 类型 | 字段 | 默认值与范围 |
| --- | --- | --- |
| `HtmlParseOptions` | `title?: string` | HTML 标题，默认文档名称 |
| `PdfParseOptions` | `rasterPxPerMm?: number` | 旋转元素光栅密度，默认 `300 / 25.4` 像素/mm |
| `RenderExecutionOptions` | `signal?: AbortSignal` | 传入 `toHTML` / `toPDF` 的第四个参数 |

```ts
const controller = new AbortController()
const task = studio.toHTML(
  template,
  data,
  { title: '订单预览' },
  { signal: controller.signal },
)
controller.abort()
await task
```

该示例演示取消，`await task` 会拒绝，应交给宿主调用链处理。取消在异步阶段与检查点生效，不保证中断已经执行中的同步绘制。

### 浏览器输出选项

`preview` / `print` 的第三个参数为 `BrowserOutputOptions`：

| 字段 | 含义 |
| --- | --- |
| `container?: HTMLElement` | iframe 容器；预览未指定时显示全屏覆盖层及关闭按钮 |
| `signal?: AbortSignal` | 取消渲染及预览资源准备 |
| `timeoutMs?: number` | iframe 字体、图片等资源准备超时，默认 `60000` ms |

```ts
const handle = await studio.preview(template, data, {
  container: document.getElementById('preview') ?? document.body,
  timeoutMs: 30000,
})
console.log(handle.element, handle.warnings)
handle.close()
```

嵌入容器应有明确高度。`handle.close()` 关闭单个预览；页面卸载时调用 `studio.dispose()` 统一释放实例资源。`dispose()` 可重复调用，销毁后的输出调用会失败。

## execution 与 Worker

`toHTML` / `toPDF` 的 `execution` 包含：

| 字段 | 取值 |
| --- | --- |
| `backend` | `main`、`worker`、`hybrid` |
| `durationMs` | 本次渲染耗时，单位 ms |
| `reason` | 回退时可能为 `disabled`、`unavailable`、`custom-parser`、`element-capability` |

开启 Worker 不保证全部阶段在 Worker 执行。自定义解析器、元素能力以及 DOM 测量会影响调度。PDF 可能在 Worker 展开数据，然后在主线程绘制。保留库中 Worker 资源，并确认宿主部署路径和内容安全策略允许加载。

## 访问注册表与错误运行时

实例公开 `studio.elements`、`studio.parsers`、`studio.errors`。自定义解析器直接调用 `parse()` 时，不会自动经过 `toHTML` / `toPDF` 的数据展开、克隆、取消调度及错误捕获。详情见[扩展指南](./extensions)和[异常处理](./errors)。

## 使用设计器实例的注册表输出

已持有 `EditorContext` 时，可直接使用同实例的渲染服务，避免遗漏设计器注册的自定义元素或解析器：

```ts
const store = ctx.store()
const snapshot = store.document.getDocument()
const input: Record<string, unknown> = { order: { number: 'SO-2026-001' } }
const html = await store.rendering.html(snapshot, input, { title: '订单' })
const pdf = await store.rendering.pdf(snapshot, input)
console.log(html.html, pdf.blob, html.warnings, pdf.warnings)
```

签名为 `rendering.html(document: PrintDocument, input?: Record<string, unknown>, options?: HtmlParseOptions, execution?: RenderExecutionOptions): Promise<HtmlResult>`，`rendering.pdf` 对应 `PdfParseOptions` / `PdfResult`。`rendering.lastExecution: RenderExecution | null` 保存最近一次执行信息。

打印模板应显式传入业务输入（无数据时 `{}`）；省略 `input` 只解析页面模板与文档变量，不展开业务绑定、循环区块或动态分页。服务与上下文一起销毁；直接调用的异常由宿主边界汇入 `ctx.errors`。`createPrintStudio()` 的输出方法已自动捕获异常，可用于独立打印模块；自定义定义需在该实例中再次注册。
