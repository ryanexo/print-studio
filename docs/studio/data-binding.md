# 数据源与动态绑定

Print Studio 通过「数据源声明 + 元素数据绑定」将静态模板与动态业务数据解耦：模板只维护字段路径与格式化规则，每次预览、打印或导出时通过 `input` 注入真实数据，且业务数据不会写回模板。

## 声明数据源

数据源（`DataSource`）用于声明模板期望接收的根字段类型、嵌套字段结构与示例数据：

- `key`：对应打印数据 `input` 的顶层属性名，也是绑定表达式的首段。
- `type`：根值类型，支持 `'string' | 'number' | 'boolean' | 'date' | 'object' | 'array'`。
- `schema`：当 `type` 为 `'object'` 时描述对象字段；为 `'array'` 时直接描述数组每一项的对象字段（无需外包一层数组字段）。
- `sampleData`：用于设计器画布数据预览（`settings.previewWithData`）及调用设计器输出省略 `input` 时的默认数据。

```ts
import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })

try {
  studio.document.create()

  studio.dataSource.upsert({
    key: 'order',
    type: 'object',
    label: '销售订单',
    sampleData: {
      number: 'SO-2026-001',
      date: '2026-06-15',
      amount: 1280.5,
      customer: { name: '张女士' },
    },
    schema: [
      { name: 'number', type: 'string', label: '订单号' },
      { name: 'date', type: 'date', label: '下单日期' },
      { name: 'amount', type: 'number', label: '金额' },
      {
        name: 'customer',
        type: 'object',
        label: '客户',
        children: [{ name: 'name', type: 'string', label: '姓名' }],
      },
    ],
  })

  studio.dataSource.upsert({
    key: 'items',
    type: 'array',
    label: '商品明细',
    sampleData: [
      { name: '热敏打印机 80mm', quantity: 2, amount: 660 },
      { name: '标签纸 50×30mm', quantity: 5, amount: 125 },
    ],
    schema: [
      { name: 'name', type: 'string', label: '品名' },
      { name: 'quantity', type: 'number', label: '数量' },
      { name: 'amount', type: 'number', label: '金额' },
    ],
  })
} finally {
  studio.dispose()
}
```

## 两种绑定形态

### 1. 字符串表达式绑定

在文本、图片地址、条形码、二维码等字符串属性中使用双花括号内嵌表达式，支持多级路径、数组索引与多段拼接：

::: v-pre

```text
订单号：{{ order.number }}    客户：{{ order.customer.name }}
首件商品：{{ items[0].name }}
应付金额：{{ order.amount | currency:¥:2 }}
```

:::

### 2. 结构化绑定（数组绑定）

用于表格行或循环区块，填写**不带花括号**的裸数组路径：

- **表格行**：在元素选项中声明 `bindings: { rows: 'items' }`，各列通过 `bind: 'name'` 读取行对象字段；序号列配置 `rowNumber: true` 自动从 1 跨页连续编号。
- **循环区块**：配置 `collection: 'items'`，区块内成员元素直接使用当前项字段（如 <span v-pre>`{{ name }}`</span>）、`$index`（从 0 开始）或 `$rowNumber`（从 1 开始）。

## 内置格式化器与文档变量

::: v-pre

| 表达式示例 | 用途 |
| --- | --- |
| `{{ order.amount \| number:2 }}` | 固定保留 2 位小数 |
| `{{ order.amount \| thousand:2 }}` | 千分位分组并保留 2 位小数 |
| `{{ order.amount \| currency:¥:2 }}` | 货币符号 + 千分位 + 固定小数位 |
| `{{ order.date \| date:yyyy-MM-dd }}` | 日期格式化（如 `yyyy-MM-dd HH:mm`） |
| `{{ order.code \| upper }}` / `{{ order.code \| lower }}` | 英文字母转大写 / 小写 |
| `{{ $document.pageNumber }}` / `{{ $document.pageCount }}` | 最终输出页码 / 总页数 |
| `{{ $document.documentName }}` / `{{ $document.pageName }}` | 文档名 / 页面名 |
| `{{ $document.now }}` | 输出时的当前时间 |

:::

## 注入真实打印数据

```ts
import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })

try {
  studio.document.create()
  const page = studio.page.active

  page.elements.add({
    type: 'text',
    x: 15,
    y: 15,
    width: 180,
    height: 12,
    props: {
      text: '订单：{{ order.number }} · 金额：{{ order.amount | currency:¥:2 }}',
    },
  })

  const { html, warnings } = await studio.toHTML({
    order: { number: 'SO-2026-088', amount: 3560 },
  })
  if (warnings.length > 0) {
    console.warn('数据绑定告警：', warnings)
  }
  console.log('渲染成功，HTML 长度：', html.length)
} finally {
  studio.dispose()
}
```

## 在线演示

<CodeDemo id="data-binding" title="数据源声明、表达式绑定与格式化演示" :height="540" />

## 限制与注意事项

- **显式输入不自动合并示例数据**：设计器输出省略 `input` 时使用数据源 `sampleData`；一旦显式传入对象（例如 `{}`），该对象即本次完整输入，缺失字段会输出空串并记入 `warnings`。使用 `createPrinter()` 时 `input` 始终必填。
- **取值失败不中断输出**：路径不存在或表格绑定路径非数组时，渲染继续完成并在 `warnings` 中报告告警，业务方应检查 `warnings`。
- **重命名数据源同步更新**：修改或删除数据源 `key` 后，需同步更新引用它的表达式、表格 `bindings.rows` 与循环区块 `collection`。
- **旧版 `rootValue` 已废弃**：旧模板需迁移为使用 `type` 声明根值类型，并将顶层数组项字段移入 `schema`。
- 完整 API 成员见 [数据与布局 API](/api/data-and-layout)。
