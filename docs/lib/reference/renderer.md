# createPrintRenderer()

`print-studio/runtime` 的 `createPrintRenderer()` 创建**纯输出运行时**：不创建编辑工作区、不持有可编辑文档、不提供事件接口。适合「已有模板 JSON、只需注入数据输出」的场景：输出服务、后台批量打印、定时任务。

```ts
import { createPrintRenderer } from 'print-studio/runtime'
import type { PrintRenderer, PrintRendererOptions } from 'print-studio/runtime'
```

## 创建选项

<ApiTable
  label="选项"
  :defaults="false"
  :rows="[
    { name: 'errors', type: 'ErrorRuntime', summary: '错误运行时', description: '默认创建独立实例；业务提示经规则接入' },
    { name: 'elements', type: 'ElementDefinition[]', summary: '自定义元素', description: '补充或覆盖同类型内置元素' },
    { name: 'parsers', type: 'DocumentParser[]', summary: '自定义解析器', description: '补充或覆盖同 ID 解析器' },
    { name: 'rendering', type: '{ fonts?; worker?; workerTimeoutMs? }', summary: '渲染配置', description: 'worker 默认 false / 60000；fonts 同 DesignStudio' },
  ]"
/>

## 成员

<ApiTable
  label="成员"
  :defaults="false"
  :rows="[
    { name: 'toHTML(template, input, options?, execution?)', type: 'Promise<HtmlResult>', summary: '生成 HTML', description: 'options 为 { title? }' },
    { name: 'toPDF(template, input, options?, execution?)', type: 'Promise<PdfResult>', summary: '生成 PDF', description: 'options 为 { rasterPxPerMm? }' },
    { name: 'preview(template, input, options?)', type: 'Promise<PreviewHandle>', summary: '浏览器预览' },
    { name: 'print(template, input, options?)', type: 'Promise<{ warnings }>', summary: '浏览器打印' },
    { name: 'errors', type: 'ErrorRuntime', summary: '统一错误运行时' },
    { name: 'elements / parsers', type: 'ElementRegistry / ParserRegistry', summary: '实例注册表', description: 'elements 也用于 deserializeDocument 反序列化' },
    { name: 'dispose()', type: '() => void', summary: '释放资源', description: '取消待完成任务，可重复调用' },
  ]"
/>

`template` 必填（`PrintDocument`），`input` 必填（`Record<string, unknown>`；无数据时显式传 `{}`，不会自动用示例数据替代）。

## 完整示例

```ts
import { createErrorRuntime } from 'print-studio'
import { deserializeDocument } from 'print-studio/core'
import { createPrintRenderer } from 'print-studio/runtime'

const renderer = createPrintRenderer({
  errors: createErrorRuntime({
    report(event) {
      console.error('输出失败', event.context.source, event.error)
    },
  }),
  rendering: { worker: false, workerTimeoutMs: 60000 },
})

try {
  // 模板可来自服务端；deserializeDocument 宽容补全并剔除未注册类型
  const raw = JSON.parse(await fetch('/api/templates/invoice').then((r) => r.text()))
  const { document, skippedTypes } = deserializeDocument(raw, renderer.elements)
  if (skippedTypes.length > 0) {
    console.warn('跳过的未注册类型：', skippedTypes)
  }

  const { html } = await renderer.toHTML(document, input, { title: '订单打印' })
  const { blob } = await renderer.toPDF(document, input, { rasterPxPerMm: 300 / 25.4 })
} finally {
  renderer.dispose()
}
```

## 与 DesignStudio 输出的差异

| 对比项 | `createPrintStudio()` | `createPrintRenderer()` |
| --- | --- | --- |
| 调用签名 | `studio.toHTML(input?, …)`（模板在实例内） | `renderer.toHTML(template, input, …)`（每次显式传入） |
| 编辑能力 | document / page / elements / events 全量 | 无 |
| 输入缺省 | 回退数据源 `sampleData` | 必须显式传入 `{}` 或数据 |
| Vue 组件 | 可传给 `<PrintDesigner>` | 不可 |

::: warning 参数方向不能互换
`studio.toHTML(input)` 只接收数据；`renderer.toHTML(template, input)` 模板在前。从旧 runtime 入口迁移时注意：`createPrintStudio → createPrintRenderer`、`PrintStudioOptions → PrintRendererOptions`、`PrintStudio → PrintRenderer` 仅重命名，签名不变。
:::

## 预览与打印

```ts
const preview = await renderer.preview(template, input, { container })
preview.close()

const { warnings } = await renderer.print(template, input, { timeoutMs: 30000 })
```

不要在 `print()` 刚返回时立即 `dispose()`；打印成功返回不代表设备出纸。
