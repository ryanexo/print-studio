# 文档模型与数据绑定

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

## 循环区块与页面模板

`RepeatGroup` 用 `pageId` 和 `elementIds` 关联同页元素，`collection` 指向数组，`direction` 可为 `vertical` 或 `grid`。`columns`、`gapX` / `gapY` 控制网格与间距，`positionMode` 为 `fixed` 或 `flow`。展开时按数组生成副本并按布局分页，原始模板不被写回。

`PageNode.templateId` 引用 `templates` 中的页面模板；页面模板也可声明继承与奇偶页内容。跟随区块用于签字区域等需要跟随最终内容位置的布局。完整字段见生成参考中的 `RepeatGroup`、`PageTemplate` 和 `FollowBlock`。

编辑文档时通过设计器 action 修改，统一进入历史。`toHTML` / `toPDF` 的展开属于输出处理，不应把展开后的多页结果当作下一次编辑的原始模板。
