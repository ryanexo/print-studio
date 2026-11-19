# 6. 动态数据绑定

前置：第 2 课创建的 `Designer` 实例与页面句柄 `page`。

模板写占位表达式，打印时注入 `input` 求值。数据**不写回模板**。

<PlaygroundEmbed example="data-binding" title="第 6 课：数据源与表达式绑定" :height="720" />

## 表达式绑定

::: v-pre

字符串属性内嵌 `{{ 路径 | 格式化:参数 }}`，一段字符串可含多个表达式：

```ts
page.elements.add({
  type: 'text',
  x: 15,
  y: 30,
  width: 180,
  height: 20,
  props: {
    text: '尊敬的 {{ customer.name }}，订单 {{ order.number }} 已发货。',
  },
})
```

- 路径支持多级与索引：`order.customer.name`、`items[0].name`。
- 循环区块成员内可直接使用行字段（如 `{{ name }}`），并可用 `$index` 取当前序号（0 起）；循环区块见[第 11 课](./batch)。

:::

## 格式化器

::: v-pre

| 表达式                             | 结果示例     |
| ---------------------------------- | ------------ |
| `{{ amount \| number:2 }}`         | `1280.00`    |
| `{{ amount \| thousand:2 }}`       | `1,280.00`   |
| `{{ amount \| currency:¥:2 }}`     | `¥1,280.00`  |
| `{{ date \| date:yyyy-MM-dd }}`    | `2026-01-18` |
| `{{ code \| upper }}` / `\| lower` | 大小写转换   |

:::

## 文档变量

::: v-pre

`{{ $document.pageNumber }}` / `pageCount` / `documentName` / `pageName` / `now`——页码页脚最常用：

```ts
// studio：第 2 课创建的实例；页面模板用法见第 5 课
const stationery = studio.template.create({ name: '页脚' })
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
studio.template.apply(stationery, studio.page.list)
```

:::

## 结构化绑定（表格）

表格的行数据来自数组绑定，列的 `bind` 相对每行对象：

```ts
page.elements.add({
  type: 'table',
  x: 10,
  y: 42,
  width: 190,
  bindings: { rows: 'items' }, // 数组路径，不加花括号
  props: {
    columns: [
      { title: '商品', bind: 'name', width: 3 },
      {
        title: '数量',
        bind: 'quantity',
        width: 1,
        align: 'right',
        bodyStyle: { align: 'right' },
      },
    ],
    rows: [],
  },
})
```

## 数据源声明

在设计器的「数据源管理」中，新建的数据源会在列表标记为「草稿」，名称、键名与类型随编辑更新。点击「创建」后，数据源才写入文档并可用于绑定。

`type` 声明数据源本身的类型。对象的 `schema` 描述对象字段；顶层数组的 `schema` 直接描述每一项的字段，不需要额外的数组节点。

```ts
studio.dataSource.upsert({
  key: 'order',
  type: 'object',
  label: '销售订单',
  sampleData: { number: 'SO-2026-001', amount: 1280 },
  schema: [
    { name: 'number', type: 'string', label: '单号' },
    { name: 'amount', type: 'number', label: '金额' },
  ],
})
studio.dataSource.upsert({
  key: 'items',
  type: 'array',
  label: '订单明细',
  sampleData: [{ name: '热敏收银纸', quantity: 2 }],
  schema: [
    { name: 'name', type: 'string', label: '商品' },
    { name: 'quantity', type: 'number', label: '数量' },
  ],
})
```

作用：设计器字段面板按 schema 树展示、省略 `input` 时用 `sampleData` 合成示例输入。

## 注入数据

```ts
const { html, warnings } = await studio.toHTML({
  customer: { name: '张女士' },
  order: { number: 'SO-2026-001', amount: 1280 },
  items: [{ name: '热敏收银纸', quantity: 2 }],
})
console.log(warnings) // 取值失败产生告警，不中断输出
```

::: warning

显式传入的 `input` 是**本次完整输入**，不与 `sampleData` 自动合并；`{}` 表示空输入。整串单表达式（如 <span v-pre>`image.src: '{{ product.image }}'`</span>）保留原生类型。

:::

下一课：[模板保存与加载](./save-load)。
