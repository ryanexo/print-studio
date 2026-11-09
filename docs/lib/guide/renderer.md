<script setup>
import ExampleFrame from '../.vitepress/components/example-frame.vue'
</script>

# 纯输出渲染

已有模板 JSON，只需注入数据生成 HTML、PDF、预览或打印时，使用 `createPrintRenderer` 创建纯输出实例；它不创建编辑工作区，也不持有可编辑文档，适合输出服务、批量打印等场景。

<ExampleFrame example="renderer" title="纯输出渲染练习" />

业务已有 `PrintDocument`，只需注入数据生成 HTML、PDF、预览或打印时，从 `print-studio/runtime` 导入 `createPrintRenderer`。它创建输出运行时、元素与解析器注册表、浏览器输出资源，不创建编辑工作区，也不持有可编辑文档。


## Demo：已有模板生成 HTML 与 PDF

<<< ../examples/renderer.ts

将文件保存为 `renderer.ts`，由业务代码提供模板与输入：

```ts
import { renderTemplate } from './renderer'

const response = await fetch('/api/print-templates/invoice')
if (!response.ok) {
  throw new Error(`模板读取失败：${response.status}`)
}
const json = await response.text()
const template: unknown = JSON.parse(json)
const result = await renderTemplate(template, {
  order: { number: 'SO-001' },
  items: [],
})
console.log(result.html.html, result.pdf.blob, result.pdf.warnings)
console.log('导入时跳过的未注册类型：', result.skippedTypes)
```

示例先用当前实例的 `renderer.elements` 反序列化外部对象，再把得到的 `PrintDocument` 传给输出 API。`deserializeDocument` 接收对象而非 JSON 字符串，返回 `{ document, skippedTypes }`；它会剔除未注册类型，宿主应检查并提示 `skippedTypes`。反序列化和网络读取属于输出 API 之外的操作，失败由调用方捕获并按需上报。

每次输出显式传入模板与数据，实例对输入创建快照后渲染；没有业务数据时也应显式传入 `{}`，不会自动用数据源示例替代该对象。输出失败进入 `renderer.errors` 后继续拒绝 Promise，示例中的 `finally` 负责释放资源，调用方仍需接住失败并恢复业务界面。

## createPrintRenderer()

```ts
import { createPrintRenderer } from 'print-studio/runtime'
import type { PrintRenderer, PrintRendererOptions } from 'print-studio/runtime'
```

| 创建选项 | 用途 |
| --- | --- |
| `errors` | 可选 `ErrorRuntime`；默认创建独立错误运行时，业务提示通过规则接入 |
| `elements` | 可选 `ElementDefinition[]`，补充或覆盖同类型内置元素 |
| `parsers` | 可选 `DocumentParser<unknown, unknown>[]`，补充或覆盖同 ID 解析器 |
| `rendering` | 可选 `{ fonts?: PrintFont[]; worker?: boolean; workerTimeoutMs?: number }`；字体默认不配置，Worker 默认 `false` / `60000` |

| 调用 / 属性 | 参数与结果 |
| --- | --- |
| `toHTML(template, input, options?, execution?)` | `Promise<HtmlResult>`；options 为 `{ title?: string }` |
| `toPDF(template, input, options?, execution?)` | `Promise<PdfResult>`；options 为 `{ rasterPxPerMm?: number }` |
| `preview(template, input, options?)` | `Promise<PreviewHandle>` |
| `print(template, input, options?)` | `Promise<{ warnings: string[] }>` |
| `errors` | 统一错误运行时 |
| `elements` / `parsers` | 当前实例的元素 / 解析器注册表 |
| `dispose()` | 释放渲染与浏览器输出资源，可重复调用 |

`template` 为 `PrintDocument`，`input` 为 `Record<string, unknown>`，两者必填。输出结果、`execution` 取消信号、浏览器选项与[导出文件](./integration-export)相同。纯输出实例不提供 `document/page/export/events` 等编辑 API，也不能传给 `PrintDesigner`。

`execution` 支持 `{ signal?: AbortSignal; timeoutMs?: number }`，例如 `renderer.toPDF(template, input, undefined, { timeoutMs: 30000 })`。超时默认 60000ms，覆盖字体准备与渲染；预览、打印的 `options.timeoutMs` 还覆盖 iframe 资源就绪等待。销毁实例会取消待完成的输出任务。

### 自定义字体

上面的 `renderTemplate` 示例接受可选的第三个参数 `fonts`：

```ts
import type { PrintFont } from 'print-studio'
import { renderTemplate } from './renderer'

const fonts: PrintFont[] = [
  { family: 'Receipt', url: '/fonts/receipt-regular.woff2', weight: '400' },
  { family: 'Receipt', url: '/fonts/receipt-bold.woff2', weight: '700' },
]
const result = await renderTemplate(template, input, fonts)
```

将字体文件放到宿主可访问的地址，并将模板中文本或表格的 `fontFamily` 设为 `Receipt`；相应的粗体需有匹配字重。直接创建实例时使用 `createPrintRenderer({ rendering: { fonts } })`。运行时在布局测量前加载本次使用的字体，无需先挂载设计器或手动等待 `document.fonts.ready`。跨域与嵌入限制见[字体与资源准备](./integration-export#字体与资源准备)。

## 预览、打印与清理

```ts
const preview = await renderer.preview(template, input, { container })
console.log(preview.warnings)
preview.close()

const result = await renderer.print(template, input, { timeoutMs: 30000 })
console.log(result.warnings)
```

这里的 `renderer` 由 `createPrintRenderer()` 创建，`container` 是有明确高度的宿主元素。不传容器时显示全屏预览。预览关闭或打印任务结束后，由持有方调用 `renderer.dispose()`；不要在 `print()` 刚返回时立即释放实例。打印成功返回不代表用户确认或设备出纸。浏览器 DOM / Canvas、字体及图片资源的要求与设计实例相同。

## 从旧 runtime 入口迁移

最近的入口调整只重命名 `print-studio/runtime` 的纯输出 API：

| 原导出               | 当前导出               |
| -------------------- | ---------------------- |
| `createPrintStudio`  | `createPrintRenderer`  |
| `PrintStudioOptions` | `PrintRendererOptions` |
| `PrintStudio`        | `PrintRenderer`        |

更新导入与工厂调用名称后，继续按 `renderer.toHTML(template, input)` 等签名调用。根入口 `print-studio` 的 `createPrintStudio`、`PrintStudioOptions` 和 `PrintStudio` 保持设计实例语义，其输出签名为 `studio.toHTML(input)`，不能互换参数。
