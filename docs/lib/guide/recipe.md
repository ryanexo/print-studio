<script setup>
import ExampleFrame from '../.vitepress/components/example-frame.vue'
</script>

# 完整示例：订单

本例把前面各章能力串成一个订单打印场景：数据源声明、页面模板页眉页脚、跨页表格汇总、签字跟随区块、标签循环网格，以及 JSON 保存与 HTML / PDF 输出。

<ExampleFrame example="order" title="完整订单练习" />

本例从 facade 创建打印模板，覆盖：A4 订单页、公共页眉页脚、业务数据源、跨页商品明细、末尾签字跟随、商品标签网格，以及 JSON 保存与 HTML / PDF 输出。

## 完整可运行源码

将以下内容保存为业务项目中的 `order.ts`，在浏览器环境调用。

<<< ../examples/order.ts

## Demo：只生成输出

```ts
import { renderOrder } from './order'

const result = await renderOrder()
console.log(result.document, result.html.html, result.pdf.blob)
console.log(result.html.warnings, result.pdf.warnings)
```

45 条商品明细触发表格分页；签字区位于表格结束后，标签页按三列排布并自动续页。输出不会修改原始设计模板。检查告警与最终页面结果后再用于生产。

## Demo：在设计器中继续编辑

```ts
import { usePrintStudio } from 'print-studio/vue'
import { buildOrder, orderInput } from './order'

const studio = usePrintStudio({ storage: false })
const order = buildOrder(studio)
order.page.elements.updateProps(order.table, { fontSize: 10 })
order.follow.update({ gap: 8 })
order.labels.update({ columns: 2, gapX: 8 })
const preview = await studio.preview(orderInput)
preview.close()
```

在 Vue `setup` 中创建该实例，并传给 `<PrintDesigner :studio="studio" />`，参见[挂载设计器](./integration-mount)。事件处理函数内打开预览更适合实际页面。

## Demo：修改模板后导出再恢复

```ts
const json = studio.export.json()
studio.document.create()
studio.document.loadJson(json)
const page = studio.page.active
console.log(page?.data, studio.template.list, studio.repeatGroup.list)
```

加载后重新从 facade 查询句柄。服务端保存使用 `onSave` 和 `document.save()`；本地下载可复用[导出文件](./integration-export)中的 `downloadBlob` 实现。
