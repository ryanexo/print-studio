<script setup>
import ExampleFrame from '../.vitepress/components/example-frame.vue'
</script>

# 数据源与数据绑定

数据源声明模板的数据结构与示例数据，绑定把元素属性关联到打印数据的字段。渲染时注入的 `input` 按 `key` 对应数据源，输出只使用本次数据，不写回模板。文档的保存与加载见[文档操作](./document)。

<ExampleFrame example="document" title="数据源与绑定练习" />

<<< ../examples/data-binding.ts

## Demo：数据源的创建、配置、查询、重命名与删除

<<< ../examples/lifecycle.ts

调用 `createWorkspace('tenant-a:shipping-template')` 获得实例，再使用 `configureDataSources` 后：

```ts
const studio = createWorkspace('tenant-a:shipping-template')
configureDataSources(studio)
const source = studio.dataSource.get('order')
if (source) {
  studio.dataSource.upsert({ ...source, label: '销售订单' })
}
console.log(studio.dataSource.list)
```

`upsert` 同 key 更新，否则新增。字段类型为 `string/number/boolean/date/object/array`，`children` 描述对象字段或数组项字段；数组根数据的结构声明可参考[订单示例](./recipe)。

```ts
const source = studio.dataSource.get({ key: 'order' })
if (source) {
  studio.dataSource.upsert({ ...source, key: 'salesOrder' }, 'order')
}
studio.dataSource.remove('salesOrder')
```

重命名 key 或删除数据源后，检查并更新引用它的元素表达式、表格绑定与循环 `collection`，否则输出时按缺失字段产生告警。

## Demo：字符串绑定与结构化绑定

```ts
const { text, table } = addBoundElements(studio)
```

`addBoundElements`（见本页顶部源码）演示两种绑定形态：

::: v-pre
- **字符串绑定**：表达式写在字符串属性里，如 `订单：{{ order.number }}`；路径支持 `order.customer.name`、`items[0].name`。
- **结构化绑定**：表格通过 `bindings: { rows: 'items' }` 绑定数组，路径不加双花括号；列 `bind` 相对于每行对象。
:::

循环区块成员内可直接使用 `name`、`quantity` 等行字段，`$index` 是从 0 开始的当前循环序号。

## Demo：解绑

```ts
const { page, text, table } = addBoundElements(studio)
unbindBoundElements(page, text, table)
```

解绑后文本回到固定文案，表格回退为静态 `rows` 数组。修改数组属性时整体提交新数组。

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
const { sample, real } = await renderSampleAndReal(studio)
console.log(sample.warnings, real.warnings)
```

省略 `input` 时使用数据源 `sampleData`；显式传入的对象是本次完整输入，不与示例数据自动合并，`{}` 表示空输入。`renderSampleAndReal` 同时输出两种数据便于对比，见本页顶部源码。

## 预期结果

- 配置数据源后，设计器属性面板可按字段树选择绑定；画布把绑定变量渲染为标签，不含花括号。
- 使用 `sampleData` 并开启 `settings.previewWithData` 后，画布按示例数据渲染（见[挂载设计器](./integration-mount#界面配置)）。
- `preview(input)` / `toHTML(input)` 注入真实数据；取值失败产生 `warnings`，不中断输出。
