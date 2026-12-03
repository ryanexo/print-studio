# 完整接入流程

本页通过一条完整的业务主线，演示如何仅用 TypeScript 代码走通「**创建实例 → 创建模板 → 绘制元素 → 绑定数据 → 模板预览 → 执行打印 → 导出文件**」7 个环节，全程不依赖可视化设计器界面。

<WorkflowSteps
  :steps="[
    { title: '1 实例', link: '#第一步-创建实例' },
    { title: '2 模板', link: '#第二步-创建模板与数据源' },
    { title: '3 元素', link: '#第三步-绘制页面模板与业务元素' },
    { title: '4 数据', link: '#第四步-准备业务打印数据' },
    { title: '5 预览', link: '#第五步-模板预览' },
    { title: '6 打印', link: '#第六步-执行打印' },
    { title: '7 导出', link: '#第七步-导出文件与资源释放' },
  ]"
  :current="1"
/>

## 场景目标

构建一份完整的「销售订单 + 商品标签」双页模板，包含：

- 共用页眉与页码的页面模板（跨页自动显示）
- 45 行商品明细跨页表格（延续页重复表头 + 末页全量合计）
- 始终紧跟明细表末尾的签字区（跟随块）
- 3 列网格平铺的商品标签页（循环区块，超页自动分页）

## 第一步：创建实例

纯代码构建模板时关闭自动草稿（`storage: false`），由业务代码统一管理模板持久化与释放：

```ts
import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })
```

## 第二步：创建模板与数据源

调用 `studio.document.create()` 重置为空白文档，配置 A4 页面尺寸并声明业务数据源（供字段绑定校验与示例数据回退）：

```ts
studio.document.create()
studio.document.rename('销售订单')

const page = studio.page.active
page.update({
  name: '订单页',
  width: 210,
  height: 297,
  margins: { top: 25, right: 10, bottom: 20, left: 10 },
})

studio.dataSource.upsert({
  key: 'order',
  type: 'object',
  label: '订单信息',
  sampleData: { number: 'SO-2026-001', customer: '示例客户' },
  schema: [
    { name: 'number', type: 'string', label: '订单号' },
    { name: 'customer', type: 'string', label: '客户' },
  ],
})

studio.dataSource.upsert({
  key: 'items',
  type: 'array',
  label: '商品明细',
  sampleData: [{ name: '商品 1', quantity: 2, amount: 10 }],
  schema: [
    { name: 'name', type: 'string', label: '商品名称' },
    { name: 'quantity', type: 'number', label: '数量' },
    { name: 'amount', type: 'number', label: '金额' },
  ],
})
```

## 第三步：绘制页面模板与业务元素

依次创建共用页面模板、订单页明细表与跟随签字区，以及第二页的商品标签网格循环区块：

```ts
// 1. 创建页面模板：公司抬头 + 页码
const stationery = studio.template.create({ name: '公司抬头与页码' })
stationery.page.update({
  width: 210,
  height: 297,
  margins: { top: 25, right: 10, bottom: 20, left: 10 },
})
stationery.page.elements.add({
  type: 'text',
  x: 10,
  y: 8,
  width: 190,
  height: 10,
  props: { text: '示例公司 · {{ $document.documentName }}', fontSize: 16 },
})
stationery.page.elements.add({
  type: 'text',
  x: 10,
  y: 283,
  width: 190,
  height: 8,
  props: {
    text: '第 {{ $document.pageNumber }} / {{ $document.pageCount }} 页',
    textAlign: 'center',
    fontSize: 9,
  },
})
studio.template.apply(stationery, [page])

// 2. 订单页：订单头、跨页明细表与跟随签字区
page.elements.add({
  type: 'text',
  x: 10,
  y: 27,
  width: 190,
  height: 10,
  props: { text: '订单：{{ order.number }}    客户：{{ order.customer }}' },
})

const table = page.elements.add({
  type: 'table',
  x: 10,
  y: 42,
  width: 190,
  bindings: { rows: 'items' },
  props: {
    columns: [
      { title: '商品', bind: 'name', width: 3, align: 'left' },
      {
        title: '数量',
        bind: 'quantity',
        width: 1,
        align: 'right',
        bodyStyle: { align: 'right' },
      },
      {
        title: '金额',
        bind: 'amount',
        width: 2,
        align: 'right',
        bodyStyle: { align: 'right' },
        format: { type: 'number', digits: 2 },
      },
    ],
    rows: [],
    heightMode: 'auto',
    pagination: {
      crossPage: true,
      repeatHeader: true,
      fixedRows: true,
      rowsPerPage: 20,
      fillEmptyRows: false,
      positionMode: 'flow',
    },
    summary: {
      enabled: true,
      position: 'bottom',
      scope: 'lastPage',
      columns: { '0': { type: 'text', text: '合计' }, '2': { type: 'sum' } },
    },
  },
})

const signature = page.elements.add({
  type: 'text',
  x: 10,
  y: 70,
  width: 120,
  height: 12,
  props: { text: '收货人签字：____________' },
})

studio.followBlock.create({
  pageId: page.id,
  elementIds: [signature.id],
  target: { kind: 'element', id: table.id },
  gap: 5,
  name: '签收区域',
})

// 3. 标签页：3 列网格循环平铺
const labelPage = studio.page.create({
  name: '商品标签',
  width: 210,
  height: 297,
})
studio.template.apply(stationery, [labelPage])

const label = labelPage.elements.add({
  type: 'text',
  x: 10,
  y: 30,
  width: 55,
  height: 20,
  props: {
    text: '商品：{{ name }}\n数量：{{ quantity | number:0 }}',
    fontSize: 10,
  },
})

studio.repeatGroup.create({
  pageId: labelPage.id,
  elementIds: [label.id],
  name: '商品标签网格',
  collection: 'items',
  direction: 'grid',
  columns: 3,
  gapX: 5,
  gapY: 3,
  positionMode: 'flow',
})
```

## 第四步：准备业务打印数据

渲染时传入的 `input` 为本次完整输入，键名需与模板中引用的数据源 `key` 一致：

```ts
interface OrderItem {
  name: string
  quantity: number
  amount: number
}

interface OrderPrintInput extends Record<string, unknown> {
  order: { number: string; customer: string }
  items: OrderItem[]
}

const input: OrderPrintInput = {
  order: { number: 'SO-2026-001', customer: '示例客户' },
  items: Array.from({ length: 45 }, (_, index) => ({
    name: `商品 ${index + 1}`,
    quantity: 2,
    amount: (index + 1) * 10,
  })),
}
```

## 第五步：模板预览

可选择轻量 iframe 预览或独立完整打印预览（提供页码导航、缩放与打印按钮，无需预先挂载设计器）：

```ts
const previewContainer = document.getElementById('preview-container')

// 方式 A：在指定容器中展示独立完整打印预览
const previewHandle = await studio.preview(input, {
  mode: 'designer',
  container:
    previewContainer instanceof HTMLElement ? previewContainer : undefined,
})

if (previewHandle.warnings.length > 0) {
  console.warn('预览告警：', previewHandle.warnings)
}

// 不再展示时关闭预览
previewHandle.close()
```

## 第六步：执行打印

未安装桌面默认打印目标时，`studio.print()` 会自动生成 `@page` 分页样式并通过隐藏 iframe 调起浏览器打印对话框：

```ts
await studio.print(input, {
  timeoutMs: 30000,
})
```

::: warning 打印结果语义
`studio.print()` resolve 仅表示打印对话框已成功调起（或目标插件已接收任务），**不代表用户确认打印或物理设备已出纸**。如需静默直打并追踪系统打印队列状态，请使用 [桌面打印桥接](/output/desktop-bridge)。
:::

## 第七步：导出文件与资源释放

导出方法只生成结果对象，不自动触发浏览器下载；下载或上传由宿主自行决定。流程结束（包含异常分支）必须在 `finally` 中释放实例：

```ts
function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

try {
  // 1. 导出 PDF Blob
  const { blob, warnings: pdfWarnings } = await studio.toPDF(input)
  if (pdfWarnings.length > 0) {
    console.warn('PDF 告警：', pdfWarnings)
  }
  downloadBlob(blob, 'sales-order.pdf')

  // 2. 导出完整 HTML 字符串
  const { html } = await studio.toHTML(input, { title: '销售订单' })
  console.log('HTML 长度：', html.length)

  // 3. 序列化模板 JSON 供持久化保存
  const templateJson = studio.export.json()
  localStorage.setItem('sales-order-template', templateJson)
} finally {
  studio.dispose()
}
```

## 在线演示

下方交互 Demo 完整运行上述订单与商品标签构建、分页、HTML 预览及打印导出流程：

<CodeDemo id="order-full" title="完整接入流程：销售订单 + 明细分页 + 标签网格" :height="760" />

## 关键设计决策回顾

| 需求 | 采用方案 | 原因 |
| --- | --- | --- |
| 跨页抬头与页码 | 页面模板（`studio.template`） | 多页共用，渲染在页面内容之下 |
| 45 行商品明细 | 表格 `crossPage + repeatHeader` | 超出页高自动续页并重复表头 |
| 末页总金额 | 表格 `summary.scope: 'lastPage'` | 仅在明细最后一行后计算全量合计 |
| 收货人签字区 | 跟随块（`studio.followBlock`） | 自动紧跟表格末尾，不因行数变化重叠 |
| 批量商品标签 | 循环区块 `direction: 'grid'` | 按 3 列数据驱动平铺，超页自动追加页面 |

## 不同场景的最小调整

| 你的场景 | 调整方式 |
| --- | --- |
| Vue 3 项目 | 用 `useDesigner()` 替代 `createDesigner()`，视图使用 `<PrintDesigner :studio="studio" />` |
| 已有保存好的模板 JSON | 跳过第二、三步，直接使用 [纯输出运行时](/output/headless-printer)（`createPrinter()`） |
| 需要桌面端静默直打 | 安装 `@printstack/bridge` 并参考 [桌面打印桥接](/output/desktop-bridge) |
