# 文档模型与数据绑定

::: v-pre

## PrintDocument

主入口和 `core` 都导出 `PrintDocument` 类型，完整字段参考 [API](../api/)。

| 字段           | 必填 | 含义                                     |
| -------------- | ---- | ---------------------------------------- |
| `version`      | 是   | 文档格式版本，使用 `DOCUMENT_VERSION`    |
| `name`         | 是   | 文档名称                                 |
| `pages`        | 是   | 页面数组，输出需要至少一页               |
| `templates`    | 否   | 页面模板集合，用于复用页眉、页脚、背景等 |
| `dataSources`  | 否   | 数据源字段树与示例数据                   |
| `repeatGroups` | 否   | 绑定数组后重复排布的循环区块             |
| `followBlocks` | 否   | 跟随元素或区块最终位置排布的跟随区块     |

页面的 `width` / `height`、页边距以及元素 `x` / `y` / `width` / `height` 单位为 **mm**；`rotation` 单位为度；`opacity` 为 `0–1`。元素数组顺序即叠放顺序，索引 0 位于最底层。

点驱动元素以页面坐标 `points` 为几何来源，其包围盒为派生值，`rotation` 恒为 0。不要把线条等点驱动元素当作普通矩形框直接修改旋转值。

## 工厂与反序列化

从 `print-studio/core` 导入：

| API | 说明 |
| --- | --- |
| `createPage(width = 210, height = 297, name?, overrides?)` | 新建页面；`overrides` 可设置背景、页边距、名称与尺寸 |
| `createTemplate(name?, reference?)` | 新建页面模板，可参考页面尺寸与页边距 |
| `createElement(type, overrides?, elements?)` | 按注册定义创建元素，未注册类型抛错 |
| `deserializeDocument(raw, elements?)` | 校验、补全、迁移外部文档，返回 `{ document, skippedTypes }` |
| `DOCUMENT_VERSION` | 当前文档版本字符串 |

`createTemplate` 创建的是页面模板，不是完整 `PrintDocument`。`createElement` 的 `overrides.props` 覆盖默认属性对象，随后由元素自己的归一化逻辑处理；它不是通用的属性深合并器。

完整工厂签名如下，关联模型类型均从 `print-studio/core` 导入：

```ts
declare function createPage(
  width?: number,
  height?: number,
  name?: string,
  overrides?: Partial<
    Pick<PageNode, 'background' | 'height' | 'margins' | 'name' | 'width'>
  >,
): PageNode
declare function createTemplate(
  name?: string,
  reference?: Pick<PageNode, 'width' | 'height' | 'margins'>,
): PageTemplate
declare function createElement(
  type: string,
  overrides?: Partial<ElementNode>,
  elements?: ElementRegistry,
): ElementNode
declare function deserializeDocument(
  raw: unknown,
  elements?: ElementRegistry,
): { document: PrintDocument; skippedTypes: string[] }
```

工厂产生独立普通数据，不自动加入设计器 store 或提交历史。独立构建时可修改其字段与数组；如果要编辑已挂载设计器，使用[领域 action](./design-api)。

```ts
import { createPrintStudio } from 'print-studio'
import { deserializeDocument } from 'print-studio/core'

const studio = createPrintStudio()
const raw: unknown = JSON.parse(savedJson)
const result = deserializeDocument(raw, studio.elements)
console.log(result.skippedTypes)
const output = await studio.toHTML(result.document, input)
console.log(output.html)
studio.dispose()
```

其中 `savedJson` 是外部保存的 JSON 字符串，`input` 是业务打印数据。无效根结构或缺少页面会抛出 `DesignerException`；未知元素类型会被移除并列入 `skippedTypes`。自定义类型必须在反序列化前注册。

## 数据源与打印输入

数据源声明字段结构，业务数据由每次输出传入。数据源 `key` 必须对应打印输入顶层键。

```ts
import type { DataSource } from 'print-studio'

const orderSource: DataSource = {
  key: 'order',
  label: '订单',
  schema: [
    { name: 'number', type: 'string', label: '订单号' },
    { name: 'amount', type: 'number', label: '金额' },
  ],
  sampleData: { number: 'SO-DEMO', amount: 128 },
}

template.dataSources = [orderSource]
const result = await studio.toHTML(template, {
  order: { number: 'SO-2026-001', amount: 256 },
})
```

`DataSourceField.type` 支持 `string`、`number`、`boolean`、`date`、`object`、`array`；对象与数组用 `children` 描述子字段。示例数据用于设计时预览，输出时建议显式传入真实业务输入。

## 绑定表达式与结构化绑定

文本等字符串属性可包含绑定表达式，例如：

```json
{
  "text": "订单号：{{ order.number }}"
}
```

格式化表达式采用 `{{ 路径 | 格式化器 }}` 形式，未找到的路径和未知格式化器会产生展开告警。宿主应检查返回的 `warnings`。

数组等无法通过字符串表示的数据使用 `ElementNode.bindings`：

```json
{
  "bindings": { "rows": "items" }
}
```

这里是节点片段；表格还需要配置自身列定义等属性。绑定值 `items` 是路径，不加表达式花括号。元素可通过 `resolveBindings` 声明专属解析逻辑。

## 数据源的创建、替换与移除

正在运行的设计器使用 `ctx.store().dataSource`，独立文档构建时设置 `PrintDocument.dataSources`。`DataSource`、`DataSourceField`、`SchemaFieldType` 从 `print-studio/core` 导入：

```ts
type SchemaFieldType =
  'string' | 'number' | 'boolean' | 'date' | 'object' | 'array'
type DataSourceField = {
  name: string
  type: SchemaFieldType
  label?: string
  children?: DataSourceField[]
}
type DataSource = {
  key: string
  label: string
  description?: string
  schema: DataSourceField[]
  sampleData?: unknown
}
```

| API 定义 | 行为 |
| --- | --- |
| `dataSource.upsert(source: DataSource, originalKey?: string): void` | 按根键新增或完整替换；重命名时传旧键，默认 `source.key` |
| `dataSource.remove(key: string): void` | 删除声明，提交历史 |
| `dataSource.get(key: string): DataSource \| undefined` | 查询当前声明引用 |
| `dataSource.has(key: string): boolean` | 是否存在 |
| `dataSource.list: DataSource[]` | 当前声明列表 |

```ts
const store = ctx.store()
store.dataSource.upsert({
  key: 'items',
  label: '商品明细',
  schema: [
    {
      name: 'item',
      type: 'array',
      children: [
        { name: 'name', type: 'string' },
        { name: 'amount', type: 'number' },
      ],
    },
  ],
  sampleData: [{ name: '纸张', amount: 100 }],
})
const items = store.dataSource.get('items')
if (items) {
  store.dataSource.upsert({ ...items, label: '订单商品' })
}
```

根数组的数据源使用单个 `array` 字段描述数组项结构，打印输入仍为 `{ items: [...] }`，不额外嵌套 `item`。对象字段 `children` 描述对象内部字段；嵌套数组示例为 `order.items`。

数据源键应唯一，并匹配 `/^[A-Za-z_][A-Za-z0-9_]*$/`。`upsert` 重命名为已存在的键会抛领域异常，旧键不存在时抛编程错误；它不负责完整校验 schema。重命名或删除数据源不会自动重写元素表达式、表格绑定和区块集合路径，宿主必须同步调整引用。schema 描述结构，不是运行时业务数据校验器。

`studio.toHTML` / `toPDF` 始终使用显式传入的业务输入，不会自动把 `sampleData` 合并到输入。要以示例数据输出，可由宿主组装：

```ts
const sampleInput: Record<string, unknown> = {}
for (const source of template.dataSources ?? []) {
  if (source.sampleData !== undefined) {
    sampleInput[source.key] = source.sampleData
  }
}
const output = await studio.toHTML(template, sampleInput)
```

## 路径、格式化器与文档变量

路径支持 `order.customer.name`、`items[0].name`。循环元素先查当前项再查根输入；表格列 `bind` 也相对当前行。`$index` 为零起始数组索引。表达式不是 JavaScript，不能写加法、条件判断或任意函数；计算字段应在业务输入中提前生成。

| 格式化器 | 表达式示例 | 行为 |
| --- | --- | --- |
| `number` | `{{ order.amount \| number:2 }}` | 固定小数位，默认 2 |
| `thousand` | `{{ order.amount \| thousand:2 }}` | 千分位，可指定小数位 |
| `currency` | `{{ order.amount \| currency:¥:2 }}` | 货币符号、千分位与小数位，默认 `¥` / 2 |
| `date` | `{{ order.date \| date:yyyy-MM-dd HH:mm:ss }}` | 支持 `yyyy`、`MM`、`dd`、`HH`、`mm`、`ss` |
| `upper` / `lower` | `{{ order.number \| upper }}` | 转为大写 / 小写 |

每个表达式使用一个格式化器，参数用冒号分隔；日期模式中的冒号属于模式。纯日期和无时区日期时间按本地时区解析。缺失路径产生告警，混合字符串中的缺失值变为空串。整串仅有一个未格式化表达式时保留原生值；文本和条形码等字符串属性应传入字符串字段或使用格式化器，避免把数字直接当作字符串内容。

最终分页完成后解析 `$document` 变量：

| 路径                     | 值类型   | 含义                               |
| ------------------------ | -------- | ---------------------------------- |
| `$document.pageNumber`   | `number` | 当前最终输出页号，从 1 开始        |
| `$document.pageCount`    | `number` | 最终总页数                         |
| `$document.pageName`     | `string` | 当前输出页名称                     |
| `$document.documentName` | `string` | 文档名称                           |
| `$document.now`          | `Date`   | 本次输出时间，可配 `date` 格式化器 |

例如页脚 `第 {{ $document.pageNumber }} / {{ $document.pageCount }} 页`、日期 `{{ $document.now | date:yyyy-MM-dd }}`。`$document` 为保留命名空间，不用业务输入覆盖它。文档变量与格式化器的内部注册表未由包公开导出；自定义业务字段通过普通输入传入。

## 绑定配置的修改与解除

```ts
const table = store.element.get(tableId)
if (table) {
  store.element.update(table.id, {
    bindings: { ...table.bindings, rows: 'items' },
  })
  const bindings = { ...store.element.get(table.id)?.bindings }
  delete bindings.rows
  store.element.update(table.id, { bindings })
  store.element.updateProps(table.id, { rows: [['纸张', '2', '100']] })
}
```

`tableId` 为已创建的表格 ID。解除字符串绑定时，用 `updateProps` 把相应字符串属性替换为固定文本。通用绑定表达式解析作用于 `props` 树，坐标、尺寸和 `visible` 等节点字段不支持直接写入表达式；需要动态尺寸时用元素 `measureSize` 能力。

## 循环区块与页面模板

`RepeatGroup` 用 `pageId` 和 `elementIds` 关联同页元素，`collection` 指向数组，`direction` 可为 `vertical` 或 `grid`。`columns`、`gapX` / `gapY` 控制网格与间距，`positionMode` 为 `fixed` 或 `flow`。展开时按数组生成副本并按布局分页，原始模板不被写回。

`PageNode.templateId` 引用 `templates` 中的页面模板；页面模板也可声明继承与奇偶页内容。跟随区块用于签字区域等需要跟随最终内容位置的布局。创建、配置、组合、应用和解除方式见[布局 API](./layout)，表格行绑定、合计与跨页见[内置元素](./elements#表格属性类型)。

编辑文档时通过设计器 action 修改，统一进入历史。`toHTML` / `toPDF` 的展开属于输出处理，不应把展开后的多页结果当作下一次编辑的原始模板。

:::
