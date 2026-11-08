# 导入导出、预览与打印

本页使用 `createPrintStudio()` 返回的设计实例，所有输出使用实例当前文档。`toHTML(input)` 和 `toPDF(input)` 的第一个参数是业务数据；载入打印模板使用 `document.load/loadJson`。若不需要编辑文档，使用[纯输出实例](./renderer)，其第一个参数是模板，第二个参数才是数据。

## Demo：文件导入、JSON / HTML / PDF 下载

<<< ../examples/output.ts

将这段代码保存为 `output.ts`，在业务按钮中调用：

```ts
import { createPrintStudio } from 'print-studio'
import { exportFiles, importFile } from './output'

const studio = createPrintStudio({ storage: false })
const input = { order: { number: 'SO-001' }, items: [] }
const warnings = await exportFiles(studio, input)
console.log(warnings)

async function onFileSelected(file: File) {
  await importFile(studio, file)
}
```

JSON 保留可编辑打印模板、数据源、循环和跟随配置，适合再次加载。HTML / PDF 是本次注入数据后的输出，不能通过 `loadJson` 恢复成可编辑模板。`export.html/pdf` 返回内容，不会自动下载；文件下载由宿主完成。

## 默认输出与高级选项

```ts
const html = await studio.export.html(input)
const pdf = await studio.export.pdf(input)
const titled = await studio.toHTML(input, { title: '客户订单' })
const highQuality = await studio.toPDF(input, { rasterPxPerMm: 300 / 25.4 })
console.log(html.html, pdf.blob, titled.warnings, highQuality.warnings)
```

`export.html` 与 `toHTML` 的默认行为一致，`export.pdf` 与 `toPDF` 一致；需输出选项或取消信号时使用 `toHTML/toPDF`。HTML 返回 `{ html, warnings, execution }`，PDF 返回 `{ blob, warnings, execution }`。`execution` 提供耗时与执行结果信息，可用于诊断；业务逻辑应以输出内容和告警为准。

## Demo：取消导出

```ts
const controller = new AbortController()
const task = studio.toPDF(input, undefined, { signal: controller.signal })
controller.abort()
try {
  await task
} catch (error) {
  if (!controller.signal.aborted) {
    throw error
  }
}
```

取消是协作式的，不保证每个同步计算阶段都立即停止。实例可配置 `rendering: { worker: true, workerTimeoutMs: 60000 }`，输出 API 不变；具体执行方式由运行环境决定。

## Demo：全屏预览、嵌入预览、关闭与刷新

```ts
const fullscreen = await studio.preview(input)
console.log(fullscreen.warnings)
fullscreen.close()

const container = document.querySelector<HTMLElement>('#print-preview')
if (!container) {
  throw new Error('预览容器不存在')
}
container.style.height = '70vh'
const embedded = await studio.preview(input, { container, timeoutMs: 30000 })
console.log(embedded.element, embedded.warnings)
embedded.close()
```

不传容器时显示全屏预览，传容器时填满该容器。返回句柄含 `element`、`warnings`、`close()`；容器需要明确高度。刷新前关闭旧句柄，避免预览叠加。页眉页脚、分页、循环和跟随均以本次输入计算。

前面的 `createPreviewController` 演示快速切换订单时取消上一请求、关闭旧预览并拒绝过期结果：

```ts
const preview = createPreviewController(studio, container)
await preview.show(input)
preview.close()
```

从 `output.ts` 导入此函数。`show` 失败或被取消仍会拒绝 Promise，由按钮或页面调用方按[错误处理](./errors)接住；切换页面时先 `close()`，再销毁实例。预览的 `signal/timeoutMs` 用于浏览器页面装载阶段，不能当作整个模板计算过程的硬超时。

## Demo：用户点击打印

```ts
async function onPrintClick() {
  await document.fonts.ready
  const result = await studio.print(input, { timeoutMs: 30000 })
  console.log(result.warnings)
}
```

`print` 调起浏览器打印，纸张、边距、缩放、背景图形等由用户和打印环境控制。返回成功表示调用完成，不等于用户确认打印或设备出纸成功；不能依此更新“已打印”业务状态。实例不要在 `print()` 刚返回时立即销毁，应随宿主打印任务或页面生命周期清理。

## Demo：同一模板输出多份 PDF

```ts
import { exportBatch } from './output'

const files = await exportBatch(studio, [
  { order: { number: 'SO-001' }, items: [{ name: '纸张' }] },
  { order: { number: 'SO-002' }, items: [{ name: '墨盒' }] },
])
for (const [index, file] of files.entries()) {
  console.log(`订单 ${index + 1}`, file.blob, file.warnings)
}
```

示例按顺序生成，返回独立 PDF，不合并 PDF。需要打包或上传可使用返回的 Blob。浏览器可能拦截连续下载；批量业务优先生成后提供明确的下载操作。

## 输出前检查

将 `warnings` 展示给业务用户，尤其关注缺失字段、数组绑定和资源加载。空数组、长字符串、大量明细、跨页签字区与不同纸张需要用真实数据预览。中文字体、远程图片、浏览器打印设置会影响最终效果。浏览器 DOM / Canvas 能力是这些示例的运行前提。
