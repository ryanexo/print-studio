# 输出与渲染选项

本页汇总控制输出行为的全部选项类型：执行配置、HTML / PDF 解析选项、执行任务控制与浏览器输出。调用位置见[导出文件](./integration-export)与[预览与打印](./integration-print)；类型从 `print-studio` 导入。

## RuntimeConfig（`rendering`）

工作区与纯输出实例共用的执行配置，在初始化时传入：

```ts
interface RuntimeConfig {
  rendering: {
    fonts?: PrintFont[]
    worker: boolean // 默认 false
    workerTimeoutMs: number // 默认 60000
  }
}
```

| 字段 | 说明 |
| --- | --- |
| `fonts` | 自定义字体列表，见下文 `PrintFont` |
| `worker` | 是否启用 Worker 后端执行输出任务；具体执行方式由运行环境决定 |
| `workerTimeoutMs` | Worker 请求等待上限；与单次输出的 `timeoutMs` 分别生效 |

配置非法（非布尔 `worker`、非有限正数 `workerTimeoutMs`、空 `family/url`）时初始化抛错。

### PrintFont

```ts
interface PrintFont {
  family: string // 必填，与元素 fontFamily 匹配
  url: string // 必填，字体文件地址
  style?: string // 默认 'normal'
  weight?: string // 默认 'normal'
}
```

字体收集与加载策略见[导出文件](./integration-export#字体与资源准备)。

## HtmlParseOptions

`studio.toHTML(input, htmlOptions?, execution?)` 的第二参数：

| 字段 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `title` | `string` | 文档名 | 输出 HTML 的 `<title>` |
| `fontCss` | `string` | 无 | 注入 `<style>` 的字体 CSS，补充自动收集结果 |
| `signal` | `AbortSignal` | 无 | 取消输出 |

## PdfParseOptions

`studio.toPDF(input, pdfOptions?, execution?)` 的第二参数：

| 字段 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `rasterPxPerMm` | `number` | `300 / 25.4` | 旋转元素光栅化密度 |
| `fontCss` | `string` | 无 | 同 HTML |
| `signal` | `AbortSignal` | 无 | 取消输出 |

## RenderExecutionOptions

`toHTML` / `toPDF` 的第三参数，控制整次输出任务：

| 字段 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `signal` | `AbortSignal` | 无 | 协作式取消；同步计算阶段无法立即中断 |
| `timeoutMs` | `number` | `60000` | 必须为有限正数，覆盖资源准备与渲染 |

## RenderExecution

`HtmlResult` / `PdfResult` 中的诊断信息：

```ts
interface RenderExecution {
  backend: 'hybrid' | 'main' | 'worker'
  durationMs: number
  reason?: 'custom-parser' | 'disabled' | 'element-capability' | 'unavailable'
}
```

| backend / reason 组合 | 含义 |
| --- | --- |
| `main` + `disabled` | 配置 `worker: false`，主线程执行 |
| `main` + `unavailable` | 运行环境不支持 Worker |
| `main` + `custom-parser` | 存在自定义解析器，回退主线程 |
| `main` + `element-capability` | 元素能力不支持 Worker，回退主线程 |
| `worker` | HTML 渲染在 Worker 完成 |
| `hybrid` | HTML 在 Worker、PDF 与资源准备在主线程协作 |

业务逻辑应以输出内容和告警为准，`execution` 用于诊断耗时与执行路径。

## BrowserOutputOptions

`studio.preview(input, options?)` / `studio.print(input, options?)` 的第二参数：

| 字段 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `container` | `HTMLElement` | 无（全屏遮罩） | 预览 iframe 宿主容器，需明确高度 |
| `signal` | `AbortSignal` | 无 | 取消渲染与帧就绪等待 |
| `timeoutMs` | `number` | `60000` | 同上等待上限 |

## PreviewHandle

`preview` 返回的句柄：

| 成员 | 说明 |
| --- | --- |
| `element` | 预览 `HTMLIFrameElement`（sandbox 限制脚本） |
| `warnings` | 展开与帧加载告警 |
| `close()` | 关闭预览并中止加载 |

## 结果类型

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
```

`preview` 返回 `PreviewHandle` 及其 `warnings`（合并展开告警与帧加载告警）；`print` 返回 `{ warnings }`。
