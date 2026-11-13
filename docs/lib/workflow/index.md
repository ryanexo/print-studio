# 从零到打印：完整工作流

一条主线完成「**创建实例 → 创建模板 → 绘制元素 → 绑定数据 → 模板预览 → 打印预览 → 执行打印 → 导出文件**」，全程只用代码，不依赖设计器界面。

<WorkflowSteps
  :steps="[
    { title: '1 实例', link: '#第一步创建实例' },
    { title: '2 模板', link: '#第二步创建模板' },
    { title: '3 元素', link: '#第三步绘制元素' },
    { title: '4 绑定', link: '#第四步绑定数据' },
    { title: '5 预览', link: '#第五步模板预览' },
    { title: '6 打印', link: '#第六步打印预览与执行打印' },
    { title: '7 导出', link: '#第七步导出文件' },
    { title: '完整代码', link: '#完整代码' },
  ]"
  :current="1"
/>

## 第一步：创建实例

```ts
import { createPrintStudio } from 'print-studio'

const studio = createPrintStudio({ storage: false })
```

`storage: false` 关闭自动草稿——纯代码场景由业务全权管理保存。实例必须 `dispose()`（放 `finally`）。

## 第二步：创建模板

文档 → 页面 → 数据源：

```ts
studio.document.rename('销售订单')

const page = studio.page.active ?? studio.page.create()
page.update({
  name: '订单页',
  width: 210, // mm，A4 纵向
  height: 297,
  margins: { top: 25, right: 10, bottom: 20, left: 10 },
})

// 数据源声明（可选，为设计器面板与示例数据服务）
studio.dataSource.upsert({
  key: 'order',
  label: '订单',
  schema: [
    { name: 'number', type: 'string' },
    { name: 'customer', type: 'string' },
  ],
})
studio.dataSource.upsert({
  key: 'items',
  label: '商品明细',
  schema: [{
    name: 'item', type: 'array',
    children: [
      { name: 'name', type: 'string' },
      { name: 'quantity', type: 'number' },
      { name: 'amount', type: 'number' },
    ],
  }],
})
```

## 第三步：绘制元素

页眉（放页面模板，跨页共用）+ 明细表（跨页）+ 标签页（循环区块）：

```ts
// 页面模板：公司抬头 + 页码
const stationery = studio.template.create({ name: '公司抬头与页码' })
stationery.page.update({
  width: 210, height: 297,
  margins: { top: 25, right: 10, bottom: 20, left: 10 },
})
stationery.page.elements.add({
  type: 'text', x: 10, y: 8, width: 190, height: 10,
  props: { text: '示例公司 · {{ $document.documentName }}', fontSize: 16 },
})
stationery.page.elements.add({
  type: 'text', x: 10, y: 283, width: 190, height: 8,
  props: { text: '第 {{ $document.pageNumber }} / {{ $document.pageCount }} 页',
    textAlign: 'center', fontSize: 9 },
})
studio.template.apply(stationery, [page])

// 订单页：表头 + 明细表 + 签字区（跟随表格末尾）
page.elements.add({
  type: 'text', x: 10, y: 27, width: 190, height: 10,
  props: { text: '订单：{{ order.number }}    客户：{{ order.customer }}' },
})
const table = page.elements.add({
  type: 'table', x: 10, y: 42, width: 190,
  bindings: { rows: 'items' },
  props: {
    columns: [
      { title: '商品', bind: 'name', width: 3, align: 'left' },
      { title: '数量', bind: 'quantity', width: 1, align: 'right' },
      { title: '金额', bind: 'amount', width: 2, align: 'right',
        format: { type: 'number', digits: 2 } },
    ],
    rows: [],
    heightMode: 'auto',
    pagination: { crossPage: true, repeatHeader: true, rowsPerPage: 20,
      fillEmptyRows: false, positionMode: 'flow' },
    summary: { enabled: true, position: 'bottom', scope: 'lastPage',
      columns: { '0': { type: 'text', text: '合计' }, '2': { type: 'sum' } } },
  },
})
const signature = page.elements.add({
  type: 'text', x: 10, y: 70, width: 120, height: 12,
  props: { text: '收货人签字：____________' },
})
studio.followBlock.create({
  pageId: page.id,
  elementIds: [signature.id],
  target: { kind: 'element', id: table.id },
  gap: 5,
  name: '签收区域',
})

// 标签页：3 列循环平铺
const labelPage = studio.page.create({ name: '商品标签', width: 210, height: 297 })
studio.template.apply(stationery, [labelPage])
const label = labelPage.elements.add({
  type: 'text', x: 10, y: 30, width: 55, height: 20,
  props: { text: '商品：{{ name }}\n数量：{{ quantity | number:0 }}', fontSize: 10 },
})
studio.repeatGroup.create({
  pageId: labelPage.id,
  elementIds: [label.id],
  name: '商品标签网格',
  collection: 'items',
  direction: 'grid',
  columns: 3, gapX: 5, gapY: 3,
  positionMode: 'flow',
})
```

<PlaygroundEmbed example="order-full" title="完整工作流：订单 + 明细 + 标签（可改代码）" :height="760" />

## 第四步：绑定数据

模板中的 <span v-pre>`{{ … }}`</span> 表达式与 `bindings` 在输出时求值。注入的 `input` 是**本次完整输入**：

```ts
const input = {
  order: { number: 'SO-2026-001', customer: '示例客户' },
  items: Array.from({ length: 45 }, (_, i) => ({
    name: `商品 ${i + 1}`,
    quantity: 2,
    amount: (i + 1) * 10,
  })),
}
```

## 第五步：模板预览

三种预览语义，别混淆：

```ts
// 1. 带数据成品预览（iframe 遮罩，可关闭）
const handle = await studio.preview(input)
handle.close()

// 2. 自定义容器预览
await studio.preview(input, { container: document.getElementById('pv')! })

// 3. 静态 HTML 自行展示
const { html } = await studio.toHTML(input)
box.innerHTML = html
```

**模板编辑预览**（画布）只有挂载设计器后才存在：`studio.mount({ el })`；开启 `settings.previewWithData` 后画布按示例数据渲染。

## 第六步：打印预览与执行打印

```ts
const { warnings } = await studio.print(input, { timeoutMs: 30000 })
```

- 浏览器打开打印对话框——对话框内的分页预览即「打印预览」，由浏览器提供。
- `print()` resolve 只表示任务已提交；**不代表用户确认或设备出纸**。
- 打印 CSS（`@page size`、分页边界）由管线自动生成，无需业务提供。

## 第七步：导出文件

```ts
// PDF
const { blob } = await studio.toPDF(input)
downloadBlob(blob, 'order.pdf')   // 或 await studio.export.pdf(input) 直接下载

// HTML
const { html } = await studio.toHTML(input) // 或 await studio.export.html(input)

// 模板 JSON
const json = studio.export.json() // 存服务端，下次 document.loadJson 恢复
```

没有内置 PNG/JPG 导出；位图可在 PDF 基础上由宿主侧转换。

## 完整代码

上面各步的组合即 Playground 中的「完整订单」示例（订单 + 45 行明细 + 合计 + 签字区 + 标签页）。关键决策回顾：

| 决策 | 理由 |
| --- | --- |
| 页眉页码放页面模板 | 多页共用，渲染在内容层之下 |
| 表格 `crossPage + repeatHeader` | 45 行明细自动分页且延续页带表头 |
| 签字区用 followBlock | 始终跟随表格末尾，不写死坐标 |
| 标签用 repeatGroup grid | 数据驱动平铺，超页自动分页 |
| 汇总 `scope: lastPage` | 末页全量合计 |

## 分形态速查

| 你的宿主 | 改动点 |
| --- | --- |
| Vue 项目 | `createPrintStudio` → `usePrintStudio()`；视图用 `<PrintDesigner>` |
| 已有模板 JSON | 跳过第二、三步；`createPrintRenderer()` + `toHTML(template, input)` |
| 只输出不编辑 | 全程不需要 `mount()` |
