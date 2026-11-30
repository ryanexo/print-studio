# 预览 / 打印 / 导出

Designer 的输出入口共用同一条渲染流程：解析绑定 → 展开循环 → 应用页面模板 → 生成 HTML / PDF。所有输出都以「输入数据快照」渲染，不修改模板。输出形态仅 HTML / PDF / JSON 三类，无图片导出。

PDF 输出使用 1.7 版本，支持元素不透明度、颜色 alpha 和 PNG 透明通道。

## 输出 API 一览

| 调用 | 返回 | 用途 |
| --- | --- | --- |
| `studio.preview(input?, options?)` | `Promise<PreviewHandle>` | 浏览器内预览（iframe 输出或独立 Designer 打印预览） |
| `studio.print(input?, options?)` | 由目标决定 | 调用打印目标 |
| `studio.toHTML(input?, options?, execution?)` | `Promise<HtmlResult>` | 生成独立 HTML 字符串 |
| `studio.toPDF(input?, options?, execution?)` | `Promise<PdfResult>` | 生成 PDF Blob |
| `studio.export.json()` | `string` | 模板 JSON |
| `studio.export.html(input?)` | `Promise<HtmlResult>` | 生成 HTML（与 `toHTML` 同一实现） |
| `studio.export.pdf(input?)` | `Promise<PdfResult>` | 生成 PDF（与 `toPDF` 同一实现） |

`input` 为 `Record<string, unknown>`，省略时取数据源示例数据。`export.html / export.pdf` 与 `toHTML / toPDF` 都只生成并返回结果，**不触发下载**；下载由宿主处理，见下文示例。

渲染配置中的 `rendering.imageLoadTimeoutMs`（默认 `15000`）控制单张图片从开始加载到完成解码的最长等待时间。超时后保留图片框并显示失败占位，同时继续输出；该配置由 `createDesigner()`、`createPrinter()` 及设计器预览、打印共用。

## preview()

```ts
// 全屏遮罩预览（带关闭按钮）
const handle = await studio.preview(input)
handle.close() // 关闭并中止加载

// 使用 Designer 的打印预览对话框
await studio.preview(input, { mode: 'designer' })

// 无需 studio.mount()，在指定容器内展示完整打印预览
await studio.preview(input, {
  mode: 'designer',
  designer: { themeMode: 'light' },
  container: document.getElementById('pv')!,
})

// 嵌入指定容器
const embedded = await studio.preview(input, {
  container: document.getElementById('pv')!,
})
console.log(embedded.element, embedded.warnings)
```

<ApiParams
  label="PreviewOptions"
  :rows="[
    { name: 'container', type: 'HTMLElement', description: '预览宿主容器；需明确高度；缺省挂载到 body 并全屏展示' },
    { name: 'mode', type: 'iframe | designer', default: 'iframe', description: '预览方式；designer 独立挂载完整打印预览，无需挂载设计器' },
    { name: 'signal', type: 'AbortSignal', description: '取消渲染与帧就绪等待' },
    { name: 'timeoutMs', type: 'number', default: '60000', description: '等待上限；覆盖字体准备、渲染与 iframe 资源就绪' },
  ]"
/>

仅 `mode: 'designer'` 可传入 `designer` 对象：

<ApiParams
  label="designer"
  :rows="[
    { name: 'dialog', type: 'PreviewDialogOptions', description: '弹窗尺寸、拖动和关闭方式' },
    { name: 'showPrintData', type: 'boolean', default: 'false', description: '设为 true 显示「打印数据」入口，可查看和编辑本次输入 JSON' },
    { name: 'themeMode', type: 'light | dark | system', description: '本次预览窗口主题，system 跟随系统。省略时沿用设计器主题偏好，不影响打印内容' },
  ]"
/>

`PreviewHandle`：`element: HTMLIFrameElement`（sandbox 限制脚本）、`warnings: string[]`、`close()`。

`mode: 'iframe'` 与 `createPrinter().preview()` 的 iframe 画布背景跟随宿主文档根元素的 `theme-mode` 属性（`light` 为浅色，其余为深色）；主题切换不改变打印页面颜色。

`mode: 'designer'` 独立挂载 Designer 的打印预览，提供页面导航、缩放与打印功能。省略 `input` 时使用示例数据：

- 设计器内从菜单打开预览时，默认可查看和编辑「打印数据」；`studio.preview()` 默认隐藏该功能。传入 `designer: { showPrintData: true }` 可显式开启。隐藏面板不影响模板使用 `input` 渲染。
- 无需调用 `studio.mount()`；指定 `container` 时在容器内展示，缺省挂载到 `body`。界面样式由独立 iframe 隔离。
- 每次调用使用调用时的文档与输入数据快照，不占用已挂载设计器的弹窗状态。
- 元素与解析器沿用当前工作区的注册表；预览中的打印操作通过当前工作区的 `preview.print` 命令执行，支持命令替换及 `command:*` 事件订阅。
- `signal` 与 `timeoutMs` 控制首轮渲染和资源就绪等待；Promise 在首轮预览就绪后 resolve，`element` 指向显示打印内容的 iframe，`warnings` 包含渲染和资源告警。
- 关闭窗口、调用 `close()` 或 `studio.dispose()` 会释放预览界面与预览渲染会话。`close()` 可以重复调用。

`mode` 和 `designer` 仅用于 `studio.preview()`；`renderer.preview()` 和浏览器目标的 `BrowserOutputOptions` 只包含 `container`、`signal`、`timeoutMs`。

### 预览弹窗选项

`studio.preview()` 的 `designer.dialog` 与 `attachPrintPreview()` 的 `dialog` 使用同一套 `PreviewDialogOptions`。

| 选项                  | 类型               | 默认值  | 用途         |
| --------------------- | ------------------ | ------- | ------------ |
| `draggable`           | `boolean`          | `true`  | 允许拖动弹窗 |
| `width`               | `number \| string` | `'94%'` | 弹窗宽度     |
| `height`              | `number \| string` | `'92%'` | 弹窗高度     |
| `closeOnEscKeydown`   | `boolean`          | `true`  | 按 Esc 关闭  |
| `closeOnOverlayClick` | `boolean`          | `false` | 点击遮罩关闭 |

### 预览已排版的 HTML

从 `@printstack/print-studio` 导入 `attachPrintPreview({ container, name, load, onClose, onError, themeMode, dialog })`，可在指定容器挂载只读打印预览。`load(signal)` 返回完整 HTML，宿主负责限制 HTML 加载的外部资源。

分页和缩放根据 `data-print-sheet` 标记的纸张或 `data-print-page` 标记的页面计算。两者同时存在时优先使用纸张。各页元素都须有正数毫米值的内联 `width` 和 `height`，否则只展示 HTML。

`onClose` 通知宿主关闭，宿主调用返回的卸载函数可取消挂载或释放已挂载的视图并取消加载。`onError(error, phase)` 接收挂载失败（`mount`）及加载、渲染和预览窗口的运行时错误（`preview`）。`themeMode` 缺省为 `dark`。

## print()

显式的 `target` 优先于插件配置的默认目标。两者均未指定时使用内置浏览器目标。省略 `target` 时，返回值类型为 `unknown`，实际由选中的目标决定。浏览器目标返回 `{ warnings }`。桌面集成请参阅[桌面打印连接](./client)。

```ts
const { warnings } = await studio.print(input, {
  target: 'browser',
  timeoutMs: 30000,
})
```

浏览器目标每次调用独立创建隐藏 iframe 并调起浏览器打印对话框，返回时对话框已调起；不做排队或合并。清理由 iframe 内 `afterprint` 事件触发，60 秒兜底。**返回成功只代表打印任务已提交**，不代表用户确认或设备出纸；打印对话框与出纸由浏览器和用户控制。

## toHTML() / toPDF()

```ts
const { html, warnings, execution } = await studio.toHTML(input, {
  title: '销售订单',
})
const { blob } = await studio.toPDF(input, undefined, { timeoutMs: 30000 })
```

- `HtmlParseOptions`：`title?`（输出 `<title>`，默认文档名）、`fontCss?`（补充字体 CSS）、`imageLoadTimeoutMs?`、`onProgress?`、`onWarning?`、`waitIfPaused?`、`signal?`。
- `PdfParseOptions`：`rasterPxPerMm?`（旋转元素光栅化密度，默认 `300/25.4`）、`fontCss?`、`imageLoadTimeoutMs?`、`onProgress?`、`onWarning?`、`waitIfPaused?`、`signal?`。
- `execution`（`RenderExecutionOptions`）：`signal?` + `timeoutMs?`（默认 60000，必须为有限正数）；同步计算阶段无法被立即中断。

结果类型：

```ts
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

interface RenderExecution {
  backend: 'hybrid' | 'main' | 'worker'
  durationMs: number
  reason?: 'disabled' | 'unavailable' | 'custom-parser' | 'element-capability'
}
```

`execution` 用于诊断耗时与执行路径；业务逻辑以输出内容和 `warnings` 为准。

### 宿主下载 PDF

```ts
const { blob } = await studio.toPDF(input)
const url = URL.createObjectURL(blob)
const a = window.document.createElement('a')
a.href = url
a.download = '订单.pdf'
a.click()
URL.revokeObjectURL(url)
```

### 嵌入 HTML 输出

`toHTML` 返回完整 HTML 文档（含 `html / body` 样式与 `@media screen` 背景），须写入 iframe 的 `srcdoc`，不能直接塞入宿主页面的 `innerHTML`：

```ts
const { html } = await studio.toHTML(input)
const iframe = window.document.createElement('iframe')
iframe.srcdoc = html
container.appendChild(iframe)
```

## 输出形态辨析

「预览 / 打印 / 导出」三类动作的区别：

| 形态 | 调用 | 分类 | 说明 |
| --- | --- | --- | --- |
| 模板编辑视图 | `studio.mount({ el })` | 编辑 | 设计器画布，编辑态（示例数据或空白） |
| 数据预览 | `settings.previewWithData` | 预览 | 画布按数据源 `sampleData` 解析绑定 |
| 打印预览 | `studio.preview(input)` / `studio.preview(input, { mode: 'designer' })` | 预览 | iframe 模式查看注入数据后的输出效果；Designer 模式提供分页导航、缩放与打印操作，可选开启数据编辑 |
| 浏览器打印 | `studio.print(input, { target: 'browser' })` | 打印 | 调起浏览器打印对话框，不是预览 |
| 自定义展示 | `studio.toHTML(input)` | 导出 | 生成 HTML，自行嵌入页面或弹窗展示 |
| PDF 导出 | `studio.toPDF(input)` | 导出 | 生成 PDF Blob，由宿主下载或上传 |

## 字体与资源

自定义字体经 `rendering.fonts` 配置（`PrintFont { family, url, style?, weight? }`），运行时在布局测量前加载本次使用的字体。跨域字体需允许嵌入（CORS）。字体、图片等资源失败产生告警，不中断输出。

## 批量输出

```ts
for (const customer of customers) {
  const { blob } = await studio.toPDF({ customer })
  // 逐份下载或收集后统一处理
}
```

批量渲染共用同一实例即可；PDF 导出过程中设计器内会显示可暂停 / 取消 / 恢复的进度对话框。
