# 文档与业务数据

## Demo：新建、保存、恢复打印模板

<<< ../examples/lifecycle.ts

调用 `createWorkspace('tenant-a:shipping-template')` 获得实例后：

```ts
const studio = createWorkspace('tenant-a:shipping-template')
studio.document.rename('发货模板')
const snapshot = studio.document.data
const json = studio.export.json()
await studio.document.save()
console.log(studio.document.dirty)
studio.document.create()
studio.document.load(snapshot)
studio.document.loadJson(json)
```

`save()` 调用创建实例时传入的 `onSave`，成功后更新已保存基准。没有配置 `onSave` 时不能调用保存。导出 JSON 只生成字符串，不等同于业务保存，也不会清除 `dirty`。

`storage` 用于本地草稿自动恢复和保存，`get()` 同步返回 JSON 或 `null`，`set()` 同步写入 JSON；草稿写入有约 600ms 延迟。它不能替代服务器保存。`storage: false` 关闭草稿；按租户和模板划分 key，避免业务文档互相覆盖。

`load/loadJson` 替换当前文档并重置历史和保存基准；`create` 新建文档，可通过历史撤销。`initialDocument` 提供首次文档；`createDocument` 提供文档工厂，应每次返回新的有效文档。当前 `create` 会清空工厂返回值中首个页面的元素并重置该页名称；恢复完整预制模板应使用 `load`。初始化优先级与工厂边界见 [createPrintStudio](./create-print-studio#选项)。

## Demo：数据源的创建、配置、查询、重命名与删除

```ts
studio.dataSource.upsert({
  key: 'order',
  label: '订单',
  description: '打印输入中的 order 对象',
  schema: [
    { name: 'number', type: 'string' },
    { name: 'amount', type: 'number' },
    {
      name: 'customer',
      type: 'object',
      children: [{ name: 'name', type: 'string' }],
    },
  ],
  sampleData: { number: 'SO-001', amount: 1280, customer: { name: '张女士' } },
})
const source = studio.dataSource.get('order')
if (source) {
  studio.dataSource.upsert({ ...source, label: '销售订单' })
}
console.log(studio.dataSource.list)
```

`upsert` 同 key 更新，否则新增。数组根数据的结构声明可参考[订单 demo](./recipe)。字段类型为 `string/number/boolean/date/object/array`，`children` 描述对象字段或数组项字段。

```ts
const source = studio.dataSource.get({ key: 'order' })
if (source) {
  studio.dataSource.upsert({ ...source, key: 'salesOrder' }, 'order')
}
studio.dataSource.remove('salesOrder')
```

重命名 key 或删除数据源后，检查并更新引用它的元素表达式、表格绑定与循环 `collection`。数据源描述数据结构与示例，不会主动请求业务接口。

## Demo：字符串绑定、结构化绑定与解绑

```ts
const page = studio.page.active ?? studio.page.create()
const text = page.elements.add({
  type: 'text',
  x: 10,
  y: 20,
  width: 180,
  height: 30,
  props: {
    text: '订单：{{ order.number }}\n客户：{{ order.customer.name }}\n金额：{{ order.amount | currency:¥:2 }}',
    autoHeight: true,
  },
})
const table = page.elements.add({
  type: 'table',
  x: 10,
  y: 60,
  width: 180,
  bindings: { rows: 'items' },
  props: {
    columns: [{ title: '商品', bind: 'name', width: 1, align: 'left' }],
    rows: [],
  },
})
page.elements.updateProps(text, { text: '固定说明，不使用业务绑定' })
page.elements.update(table, { bindings: {} })
page.elements.updateProps(table, { rows: [['纸张'], ['墨盒']] })
```

表达式写在字符串属性里，路径可用 `order.customer.name`、`items[0].name`。结构化数组绑定使用裸路径 `items`，不加双花括号。表格列 `bind` 相对于每行对象；循环成员内可直接使用 `name`、`quantity`，`$index` 是从 0 开始的当前循环序号。

## 格式化与文档变量

::: v-pre

| 表达式                                     | 用途                  |
| ------------------------------------------ | --------------------- |
| `{{ order.amount \| number:2 }}`           | 固定两位小数          |
| `{{ order.amount \| thousand:2 }}`         | 千分位与两位小数      |
| `{{ order.amount \| currency:¥:2 }}`       | 货币                  |
| `{{ order.date \| date:yyyy-MM-dd }}`      | 日期                  |
| `{{ order.code \| upper }}` / `lower`      | 大小写                |
| `{{ $document.documentName }}`             | 文档名                |
| `{{ $document.pageNumber }}` / `pageCount` | 最终输出页码 / 总页数 |

:::

## 示例数据和真实数据

```ts
const sample = await studio.export.html()
const real = await studio.export.html({
  order: { number: 'SO-002', amount: 98, customer: { name: '李先生' } },
  items: [{ name: '纸张' }],
})
console.log(sample.warnings, real.warnings)
```

省略 `input` 时使用数据源示例数据。显式传入的对象是本次完整输入，不与示例数据自动合并；`{}` 表示空输入。输出只注入本次业务数据，不将展开后的明细写回模板。
