# 输出与渲染

<ApiDoc name="studio.preview / print / toHTML / toPDF" kind="object">
  所有输出入口共用同一条渲染管线（归一化 → 字体准备 → 数据绑定与展开 → HTML / PDF 解析），均只读取输入快照，不修改模板文档。PDF 采用 1.7 版本，支持元素不透明度、颜色 alpha 与 PNG 透明通道。
</ApiDoc>

## 输出方法一览

| 方法 | 返回类型 | 说明 |
| --- | --- | --- |
| `studio.preview(input?, options?)` | `Promise<PreviewHandle>` | 打开浏览器内成品预览（轻量 iframe 或独立完整打印预览） |
| `studio.print(input?, options?)` | 依目标类型决定（省略目标时静默类型为 `unknown`） | 路由到已注册打印目标，或回退调起浏览器打印对话框返回 `{ warnings }` |
| `studio.toHTML(input?, options?, execution?)` | `Promise<HtmlResult>` | 生成完整独立 HTML 文档字符串（不触发下载） |
| `studio.toPDF(input?, options?, execution?)` | `Promise<PdfResult>` | 生成 PDF `Blob`（不触发下载） |
| `studio.export.json()` | `string` | 序列化当前模板为 JSON 字符串 |
| `studio.export.html(input?)` | `Promise<HtmlResult>` | 与 `studio.toHTML(input)` 相同实现 |
| `studio.export.pdf(input?)` | `Promise<PdfResult>` | 与 `studio.toPDF(input)` 相同实现 |

`input` 类型为 `Record<string, unknown>`；设计器实例省略 `input` 时使用数据源 `sampleData`，显式传 `{}` 表示空输入。

## preview() 预览选项

<ApiParams
  label="PreviewOptions"
  :rows="[
    { name: 'container', type: 'HTMLElement', description: '预览挂载容器（需明确高度）；省略时挂载至 body 全屏展示' },
    { name: 'mode', type: &quot;'iframe' | 'designer'&quot;, default: &quot;'iframe'&quot;, description: '预览模式；designer 独立挂载带页码导航、缩放与打印按钮的完整预览窗口，无需先 studio.mount()' },
    { name: 'designer', type: 'DesignerPreviewOptions', description: '仅 mode 为 designer 时生效，含 dialog / showPrintData / themeMode' },
    { name: 'signal', type: 'AbortSignal', description: '取消渲染与资源就绪等待' },
    { name: 'timeoutMs', type: 'number', default: '60000', description: '字体准备、渲染与 iframe 就绪总超时上限（ms）' },
  ]"
/>

<ApiParams
  label="designer 子选项"
  :rows="[
    { name: 'dialog', type: 'PreviewDialogOptions', description: '弹窗尺寸、拖动与关闭行为，详见下表' },
    { name: 'showPrintData', type: 'boolean', default: 'false', description: '设为 true 时显示「打印数据」面板，可查看与编辑本次输入 JSON' },
    { name: 'themeMode', type: &quot;'light' | 'dark' | 'system'&quot;, description: '预览窗口主题；省略时沿用设计器主题偏好，不影响打印纸张与内容颜色' },
  ]"
/>

### PreviewDialogOptions

| 选项                  | 类型               | 默认值  | 说明               |
| --------------------- | ------------------ | ------- | ------------------ |
| `draggable`           | `boolean`          | `true`  | 是否允许拖动弹窗   |
| `width`               | `number \| string` | `'94%'` | 弹窗宽度           |
| `height`              | `number \| string` | `'92%'` | 弹窗高度           |
| `closeOnEscKeydown`   | `boolean`          | `true`  | 按 `Esc` 关闭弹窗  |
| `closeOnOverlayClick` | `boolean`          | `false` | 点击遮罩层关闭弹窗 |

### PreviewHandle 返回值

```ts
interface PreviewHandle {
  element: HTMLIFrameElement // sandbox 限制脚本
  warnings: string[]
  close(): void // 可重复调用，关闭并释放预览会话
}
```

## attachPrintPreview() 预览已有 HTML

从 `@printstack/print-studio` 导入 `attachPrintPreview(options)`，可将业务侧已排版的完整 HTML 挂载到只读打印预览窗口：

```ts
import { attachPrintPreview } from '@printstack/print-studio'

const container = document.getElementById('readonly-preview')
if (container instanceof HTMLElement) {
  const unmount = attachPrintPreview({
    container,
    name: '已归档发货单',
    themeMode: 'dark',
    load: async (signal) => {
      const response = await fetch('/api/archived-orders/1001.html', { signal })
      if (!response.ok) {
        throw new Error(`加载 HTML 失败：HTTP ${response.status}`)
      }
      return response.text()
    },
    onClose: () => unmount(),
    onError: (error, phase) => {
      console.error(`只读预览异常（${phase}）：`, error)
    },
  })
}
```

- 分页与缩放依据 HTML 中的 `data-print-sheet`（优先）或 `data-print-page` 节点计算，节点须带有正数毫米内联 `width` / `height`。
- `onError(error, phase)` 的 `phase` 为 `'mount'`（挂载失败）或 `'preview'`（加载、渲染及运行期错误）；`themeMode` 默认 `'system'`（跟随系统）。

使用内置 HTML 解析器预览长文档时，`PreviewHandle.element` 是屏幕视口，不保证包含全部页面 DOM；`preview()` 在首屏就绪时返回。完整输出请调用 `print()` 或 `toHTML()`，不要通过预览 iframe 的 DOM 获取全部输出。

初始版本的自定义 HTML 解析器可实现 `DocumentParser.preparePreview(document, options)`，接收已分页的文档并返回按页会话。会话提供页面毫米尺寸 `pages`、`renderPage()`、`frameHtml()`、完整输出 `toHTML()` 与 `dispose()`。未实现时仍从完整 HTML 加载预览。

## print() 路由与执行规则

- `options.signal` 已中止时不会分派到浏览器或插件目标；分派后，信号交由目标处理。
- 显式传入 `options.target` 时，路由到通过插件 `designer.print.targets` 注册的对应目标；目标未注册直接抛错。
- 省略 `target` 时：若存在插件注册的默认目标则使用该目标；否则调起隔离隐藏 iframe 执行浏览器打印并返回 `{ warnings }`。
- 浏览器打印在 `afterprint` 后清理 iframe（60 秒兜底）；resolve 不代表用户点击打印或设备出纸。桌面打印集成见 [桌面桥接接口](./bridge)。

## toHTML() / toPDF() 选项与返回值

<ApiParams
  label="HtmlParseOptions / PdfParseOptions"
  :rows="[
    { name: 'title', type: 'string', description: '仅 HtmlParseOptions：输出 HTML 的 <title>，默认使用文档名称' },
    { name: 'fontCss', type: 'string', description: '仅 HtmlParseOptions：补充字体 @font-face CSS 片段' },
    { name: 'imageLoadTimeoutMs', type: 'number', default: '15000', description: '单张图片加载与解码超时上限（ms）' },
    { name: 'onProgress', type: '(progress: RenderProgress) => void', description: '渲染进度回调' },
    { name: 'onWarning', type: '(warning: string) => void', description: '逐条接收渲染与资源告警' },
    { name: 'waitIfPaused', type: '() => Promise<void>', description: '批量渲染暂停检查钩子' },
    { name: 'signal', type: 'AbortSignal', description: '取消信号（同步计算阶段无法立即中断）' },
  ]"
/>

```ts
interface RenderExecutionOptions {
  onWarning?: (message: string) => void // 解析器逐条上报，包括后续按需预览页面
  signal?: AbortSignal
  timeoutMs?: number // 有限正数，默认 60000
}

interface RenderExecution {
  durationMs: number // 数据展开与解析耗时（不含文档归一化与资源准备）
}

interface HtmlResult {
  html: string
  warnings: string[]
  execution: RenderExecution
}

interface PdfResult {
  blob: Blob
  warnings: string[]
  execution: RenderExecution
}
```

## 字体与资源异常处理

- 在 `createDesigner({ rendering: { fonts, imageLoadTimeoutMs } })` 中配置 `PrintFont { family, url, style?, weight? }`；跨域资源必须支持 CORS。
- 图片超时或加载失败时绘制占位框并写入 `warnings`，不中断输出；字体加载失败抛出 `render.font-load-failed`；总资源准备超时抛出 `render.resource-timeout`。
