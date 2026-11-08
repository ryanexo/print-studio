# 安装与快速开始

## 安装

在可获取 `print-studio` 包的项目中安装库与 Vue 3.5：

```bash
pnpm add print-studio vue
```

仓库内可执行 `pnpm build:lib`，然后在业务项目通过 `pnpm add /绝对路径/dist/lib` 安装本地产物。库提供 ESM，示例面向浏览器环境。

## Demo：第一份客户通知单

```ts
import { createPrintStudio } from 'print-studio'

const studio = createPrintStudio({ storage: false })
studio.document.rename('客户通知单')
const page = studio.page.active ?? studio.page.create()
page.update({ width: 210, height: 297, name: '通知单' })
const message = page.elements.add({
  type: 'text',
  x: 20,
  y: 30,
  width: 170,
  height: 20,
  props: { text: '尊敬的 {{ customer.name }}，您的订单已发货。', fontSize: 14 },
})
page.elements.updateProps(message, { autoHeight: true })
const result = await studio.export.html({ customer: { name: '张女士' } })
console.log(result.html, result.warnings)
const json = studio.export.json()
studio.dispose()
```

创建实例后已有默认页面和内置空白页面模板。`page.create()` 会新增页面；希望从现有空白页开始时使用 `page.active`。每个独立任务持有自己的实例，完成后 `dispose()`。

## Demo：加载已有打印模板再打印

```ts
import { createPrintStudio } from 'print-studio'

const response = await fetch('/api/print-templates/invoice')
if (!response.ok) {
  throw new Error(`模板读取失败：${response.status}`)
}
const json = await response.text()
const studio = createPrintStudio({ storage: false })
studio.document.loadJson(json)
const result = await studio.print({ order: { number: 'SO-001' }, items: [] })
console.log(result.warnings)
```

打印通常从用户点击按钮触发。打印实例应保留到打印交互结束或宿主页面卸载时再销毁；调用结果不能证明纸张实际打印成功。

## 选择入口

| 入口 | 使用方式 |
| --- | --- |
| `print-studio` | `createPrintStudio(options)` 创建编辑运行时并返回完整 facade；`DesignStudio`（别名 `PrintStudio`）、`PrintStudioOptions` 从这里导入 |
| `print-studio/runtime` | `createPrintRenderer(options)` 创建纯输出实例；类型为 `PrintRenderer`、`PrintRendererOptions`，见[纯输出指南](./renderer) |
| `print-studio/vue` | `usePrintStudio(options)` 优先复用上下文，否则创建实例；在当前 Vue 作用域自动清理 facade；`PrintDesigner` 接入可视化编辑 |
| `print-studio/style.css` | 挂载可视化设计器时导入一次 |

`createPrintStudio()` 总是创建独立编辑运行时，由返回实例的 `dispose()` 释放。`usePrintStudio()` 的上下文选择与所有权见 [Vue 设计器](./designer#上下文复用与资源所有权)。

继续阅读[文档与业务数据](./document)，或直接运行[完整订单 demo](./recipe)。
