# 完整示例：订单、明细、签收与标签

此示例只使用公开包入口，在浏览器应用中从空文档构建设计，生成 HTML 和 PDF。安装方式见[快速开始](./getting-started)。代码可直接复制为 `order.ts`；嵌入 Vue 设计器时额外导入 `print-studio/style.css`。

## 调用与产物

```ts
import { renderOrder } from './order'

const result = await renderOrder()
console.log(result.template, result.html.warnings, result.pdf.warnings)
const htmlText: string = result.html.html
const pdfBlob: Blob = result.pdf.blob
const json: string = JSON.stringify(result.template, null, 2)

const url = URL.createObjectURL(pdfBlob)
const link = document.createElement('a')
link.href = url
link.download = '订单.pdf'
link.click()
setTimeout(() => URL.revokeObjectURL(url), 1000)
```

原始设计包含两页：订单与标签。45 条明细按每页 20 行分页，表头重复，末页计算总金额 `10350.00`，签收区只跟随表格最后一块。标签以三列网格排布，空间不足时续页。公司抬头与最终总页码通过页面模板应用于所有输出页。`result.template` 保留两页设计及绑定配置，输出不会写回它。

此配置实际生成 5 页 HTML / PDF：3 页订单和 2 页标签，共 45 张商品标签，签收区出现一次，绑定告警为空。

## 完整代码

<<< ../examples/order.ts

## 改为嵌入设计器继续编辑

```vue
<script setup lang="ts">
import { PrintDesigner } from 'print-studio/vue'
import 'print-studio/style.css'
import { createOrderDocument } from './order'

const initialDocument = createOrderDocument()
</script>

<template>
  <div style="height: 80vh">
    <PrintDesigner :initial-document="initialDocument" />
  </div>
</template>
```

设计器从完整原始文档继续编辑。运行中通过 `@ready` 获取该组件的上下文并调用[设计操作 API](./design-api)，不要另建上下文来修改组件文档。实际打印时重新传入当次业务数据；示例数据只是设计预览输入。

## 验证结果时检查什么

- `warnings` 应为空；检查明细字段路径、集合路径、模板元素绑定是否都匹配输入。
- 修改 `orderInput.items` 的数量验证跨页；空数组不会产生标签副本。
- 修改模板页眉后再次输出，确认所有引用页统一更新；修改 `gap` 验证签收区域跟随位置。
- 将 JSON 重新导入设计器，确认模板、表格绑定、区块引用仍可编辑。
- 替换真实字体、远程图片或码图后，分别验证 HTML、PDF 和实际打印效果，相关边界见[异常与输出限制](./errors)。
