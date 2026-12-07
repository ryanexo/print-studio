# 数据源与动态绑定

Print Studio 通过「数据源声明 + 元素数据绑定」将静态模板与动态业务数据解耦：模板只维护字段路径与格式化规则，每次预览、打印或导出时通过 `input` 注入真实数据，且业务数据不会写回模板。

## 声明数据源

数据源（`DataSource`）用于声明模板期望接收的根字段类型、嵌套字段结构与示例数据：

- `key`：对应打印数据 `input` 的顶层属性名，也是绑定表达式的首段。
- `type`：根值类型，支持 `'string' | 'number' | 'boolean' | 'date' | 'object' | 'array'`。
- `schema`：当 `type` 为 `'object'` 时描述对象字段；为 `'array'` 时直接描述数组每一项的对象字段（无需外包一层数组字段）。
- `sampleData`：用于设计器画布数据预览（`settings.previewWithData`）及调用设计器输出省略 `input` 时的默认数据。

在示例的 `template.json` 中查看 `dataSources` 声明。在同一文件中，文字属性包含字段表达式，表格的 `bindings.rows` 指向明细数组。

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

在设计器的「表格 → 表格结构」中设置数据来源。静态模式下，表头和数据行在同一张网格中编辑，共用列操作和合并工具；合并不能跨越表头与表体。动态模式下，表体只显示两行只读示例，仍可编辑表头和列绑定。确认从静态数据切换为动态绑定会清除静态行及其表体合并和单元格覆盖，可用撤销恢复。更换已有动态绑定时保留表格配置。

## 内置格式化器与文档变量

在变量的格式设置中，小数位数接受 0 到 20 的整数。非法输入失焦后会显示提示并恢复上次有效值。

数值变量可选择「自定义（Excel）」并输入格式码，例如 `00000`（前导零）、`#,##0.00;(#,##0.00);"—"`（正数、负数、零分段）或 `[h]:mm`（按 Excel 数值序列显示累计时长）。自定义格式只生成显示文本，不应用颜色、对齐或填充样式；格式码不能包含花括号。无效格式码不会覆盖面板中的上次有效值；模板中已有无效格式码时，输出原值并记录警告。

编辑文本时，点击变量可查看字段路径和来源标签。循环区块中的相对字段显示所属数据源，内置变量显示为「文档变量」。画布缩放时，格式设置弹窗随变量重新定位，保留当前编辑状态。

::: v-pre

| 表达式示例 | 用途 |
| --- | --- |
| `{{ order.amount \| number:2 }}` | 固定保留 2 位小数 |
| `{{ order.amount \| thousand:2 }}` | 千分位分组并保留 2 位小数 |
| `{{ order.amount \| currency:¥:2 }}` | 货币符号 + 千分位 + 固定小数位 |
| `{{ order.amount \| accounting:¥:2 }}` | 会计专用：负值使用括号，零显示短横线 |
| `{{ order.rate \| percentage:1 }}` | 百分比：`0.125` 显示为 `12.5%` |
| `{{ order.weight \| fraction:2 }}` | 带分数，分母最多 2 位；用 `/8` 可固定为八分位 |
| `{{ order.weight \| scientific:2 }}` | 科学记数，如 `1.23E+04` |
| `{{ order.weight \| chineseNumber:lower }}` | 中文数字，如 `12.5` → `十二点五`；用 `upper` 可显示财务大写 |
| `{{ order.amount \| rmbUppercase }}` | 人民币大写，先按分舍入，如 `12.05` → `壹拾贰元零伍分` |
| `{{ order.code \| excel:00000 }}` | Excel 自定义数值格式，如 `42` → `00042` |
| `{{ order.date \| date:yyyy-MM-dd }}` | 日期格式化（如 `yyyy-MM-dd HH:mm`） |
| `{{ order.code \| upper }}` / `{{ order.code \| lower }}` | 英文字母转大写 / 小写 |
| `{{ $document.pageNumber }}` / `{{ $document.pageCount }}` | 最终输出页码 / 总页数 |
| `{{ $document.documentName }}` / `{{ $document.pageName }}` | 文档名 / 页面名 |
| `{{ $document.now }}` | 输出时的当前时间 |

:::

## 注入真实打印数据

从同目录引入 `template.json`，再将每次打印所需的数据传给 `toHTML()`。以下示例分别在 `template.json` 与 `data.ts` 中保存绑定规则和业务数据。

<CodeDemo id="data-binding" />

## 限制与注意事项

- **显式输入不自动合并示例数据**：设计器输出省略 `input` 时使用数据源 `sampleData`；一旦显式传入对象（例如 `{}`），该对象即本次完整输入，缺失字段会输出空串并记入 `warnings`。使用 `createPrinter()` 时 `input` 始终必填。
- **取值失败不中断输出**：路径不存在或表格绑定路径非数组时，渲染继续完成并在 `warnings` 中报告告警，业务方应检查 `warnings`。
- **重命名数据源同步更新**：修改或删除数据源 `key` 后，需同步更新引用它的表达式、表格 `bindings.rows` 与循环区块 `collection`。
- **旧版 `rootValue` 已废弃**：旧模板需迁移为使用 `type` 声明根值类型，并将顶层数组项字段移入 `schema`。
- 完整 API 成员见 [数据与布局 API](/api/data-and-layout)。
