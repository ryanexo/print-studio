# 数据源与数据绑定

数据源声明模板的数据结构与示例数据；绑定把元素属性关联到打印数据字段。渲染时注入的 `input` 按 `key` 对应数据源，输出只使用本次数据，不写回模板。

## 数据源 API

<ApiParams
  label="成员"
  :rows="[
    { name: 'dataSource.list', type: 'DataSource[]', description: '全部数据源快照' },
    { name: 'dataSource.get(keyOrObject)', type: '(key: string | { key: string }) => DataSource | undefined', description: '查询数据源' },
    { name: 'dataSource.upsert(source, originalKey?)', type: '(source: DataSource, originalKey?: string) => void', description: '创建 / 更新 / 重命名；同 key 更新，否则新增；传 originalKey 实现重命名' },
    { name: 'dataSource.remove(keyOrObject)', type: '(key: string | { key: string }) => void', description: '按 key 删除' },
  ]"
/>

```ts
studio.dataSource.upsert({
  key: 'order', // 绑定表达式首段 = input 顶层键
  label: '销售订单',
  sampleData: { number: 'SO-2026-001', amount: 1280 },
  schema: [
    { name: 'number', type: 'string', label: '单号' },
    { name: 'amount', type: 'number', label: '金额' },
    {
      name: 'items',
      type: 'array',
      label: '明细',
      children: [
        { name: 'name', type: 'string' },
        { name: 'quantity', type: 'number' },
      ],
    },
  ],
})
```

字段类型：`string / number / boolean / date / object / array`；`children` 描述对象字段或数组项字段。未手写 schema 时，设计器的数据源对话框可从 `sampleData` 自动推断字段结构。

顶层数据本身是字符串等单个值时，可设置 `rootValue: true`，并用 `schema` 的唯一字段描述该值；绑定路径直接使用数据源 `key`。顶层数组仍可使用唯一的数组字段声明；当根对象恰好只有一个数组字段时，设置 `rootValue: false` 以区分根数组。

## 两种绑定形态

::: v-pre

**字符串绑定**——表达式内嵌在字符串属性里，一段字符串可含多个表达式：

```
订单：{{ order.number }}    客户：{{ order.customer }}
```

路径支持多级与索引：`order.customer.name`、`items[0].name`。

**结构化绑定**——表格通过 `bindings: { rows: 'items' }` 绑定数组（路径不加花括号），列的 `bind` 相对于每行对象。循环区块成员内可直接使用 `name`、`quantity` 等行字段，`$index` 是从 0 开始的当前循环序号。

:::

## 格式化器与文档变量

::: v-pre

| 表达式                                     | 用途                  |
| ------------------------------------------ | --------------------- |
| `{{ order.amount \| number:2 }}`           | 固定两位小数          |
| `{{ order.amount \| thousand:2 }}`         | 千分位与两位小数      |
| `{{ order.amount \| currency:¥:2 }}`       | 货币符号 + 千分位     |
| `{{ order.date \| date:yyyy-MM-dd }}`      | 日期格式化            |
| `{{ order.code \| upper }}` / `\| lower`   | 大小写                |
| `{{ $document.documentName }}`             | 文档名                |
| `{{ $document.pageNumber }}` / `pageCount` | 最终输出页码 / 总页数 |
| `{{ $document.now }}` / `pageName`         | 当前时间 / 页面名     |

:::

以上格式化器为内置实现，集中注册在 `bindingFormatterRegistry`。

## 示例数据与真实数据

- 省略 `input` 时，设计器使用各数据源的 `sampleData` 合成示例输入；未设置示例数据时按 `schema` 及 `rootValue` 生成。
- 显式传入的对象是本次完整输入，**不与示例数据自动合并**；`{}` 表示空输入。

```ts
const { html, warnings } = await studio.toHTML({ order: { number: 'SO-001' } })
console.log(warnings) // 取值失败产生告警，不中断输出
```

## 注意事项

- 重命名数据源 key 或删除后，检查并更新引用它的表达式、表格绑定与循环 `collection`，否则输出按缺失字段告警。
- 循环/表格内的整串单表达式保留原生类型（数字不求值为字符串），用于 `image.src`、`barcode.value` 等场景。
- 设计器画布把绑定变量渲染为标签（不含花括号）；按示例数据预览需开启 `settings.previewWithData`。
