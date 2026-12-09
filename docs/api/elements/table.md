# 表格元素

<ApiDoc name="table" kind="element">
  类型标识 <code>table</code>，默认尺寸 120 × 40 mm。唯一支持跨页切块的内置元素，支持动态数组行绑定、跨页重复表头、固定行数补空行、动态纵向合并、每页/全量合计与表尾溢出延续。
</ApiDoc>

属性类型 `TableProps` 从 `@printstack/print-studio` 导入。

## 基本用法

模板中的类型专属配置见下方 `props`。在应用中引入此文件并使用 `studio.document.loadJson(JSON.stringify(template))` 加载。

<<< @/playground/examples/reference/table/template.json

## 核心属性

样式优先级遵循：**单元格覆盖（`cellOverrides`） > 列独立样式（`columns[].headerStyle` / `bodyStyle`） > 表格全局表头/表体样式**。共用边框存在多侧覆盖时，优先取较宽可见线（等宽取先出现的边）。

使用静态数据时，在「表格结构 → 行与列」的网格中点击数据单元格，或拖动、按住 Shift 点击选中一片数据单元格，再在「单元格样式」中修改样式。每次修改只更新选区内对应的属性，其他属性保留原有覆盖或继续继承；合并单元格按一格处理。「跟随列样式」会清除选区内所有单元格的覆盖。网格即时显示生效的样式；双击编辑数据单元格时，编辑框在单元格内垂直居中，输入行在编辑框内垂直居中；单元格原有的显示对齐方式不变。

通过表头行或静态数据行旁的「⋮」菜单，可以在上方或下方插入空行、上下移动或删除。静态数据行也可以拖动行号旁的手柄排序，单元格样式随行移动。若插入或移动会破坏已有的合并范围，请先拆分相关单元格。

网格的内容单元格以白色为底，设有背景色时显示生效颜色；行号、列标题等操作区跟随设计器主题。

在元素设置中，表体直接显示生效的对齐方向，未设置时为左对齐、垂直居中。表头水平对齐可单独选择「跟随列」；各列方向不同时，方向组不选中任何按钮。汇总行和溢出提示可分别在水平、垂直方向上选择「跟随表体」。点击方向按钮会设为独立对齐，即使该方向与继承结果相同。

<ApiParams
  label="属性"
  :rows="[
    { name: 'columns', type: 'TableColumn[]', required: true, default: '预置 3 列（名称 / 数量 / 备注）', description: '列定义数组，见下文 TableColumn' },
    { name: 'rows', type: 'string[][]', default: &quot;[['示例数据 1', '2', ''], ['示例数据 2', '1', '']]&quot;, description: '静态行二维文本数组；动态数组数据通过 bindings.rows 绑定（不以静态 rows 作为回退）' },
    { name: 'heightMode', type: 'string', default: &quot;'auto'&quot;, description: &quot;行高模式；'auto' 按内容自然行高（支持跨页）/ 'fixed' 压缩行高填满定界框&quot; },
    { name: 'fontFamily', type: 'string', default: &quot;'Microsoft YaHei'&quot;, description: '默认字体' },
    { name: 'fontSize', type: 'number', default: '9', description: '默认字号（pt）' },
    { name: 'padding', type: 'number', default: '1.5', description: '默认单元格内边距（mm）' },
    { name: 'minRowHeightMm', type: 'number', default: '0', description: '最小行高（mm），仅 auto 模式参与计算' },
    { name: 'background', type: 'string', default: &quot;'#ffffff'&quot;, description: '表格实际区域背景色；定界框内表格外保持透明' },
    { name: 'color', type: 'string', default: &quot;'#222222'&quot;, description: '默认表体文字颜色' },
    { name: 'bodyAlign', type: 'string', default: &quot;''&quot;, description: &quot;表体统一水平对齐；'' 默认左对齐，可选 'left' | 'center' | 'right'&quot; },
    { name: 'bodyVAlign', type: 'string', default: &quot;''&quot;, description: &quot;表体统一垂直对齐；'' 默认居中，可选 'top' | 'middle' | 'bottom'&quot; },
    { name: 'bodyBold', type: 'boolean', description: '表体统一加粗，省略时不加粗' },
    { name: 'bodyWrap', type: 'boolean', description: '表体统一自动换行，省略时开启' },
    { name: 'headerVisible', type: 'boolean', default: 'true', description: '是否显示表头' },
    { name: 'headerBackground', type: 'string', default: &quot;'#f0f0f0'&quot;, description: '表头背景色' },
    { name: 'headerColor', type: 'string', default: &quot;'#111111'&quot;, description: '表头文字色' },
    { name: 'headerAlign', type: 'string', default: &quot;''&quot;, description: &quot;表头整体水平对齐；'' 跟随各列 align，可选 'left' | 'center' | 'right'&quot; },
    { name: 'stripe', type: 'boolean', default: 'false', description: '是否启用斑马纹' },
    { name: 'stripeColor', type: 'string', default: &quot;'#f7f7f7'&quot;, description: '斑马纹隔行背景色' },
    { name: 'nullText', type: 'string', default: &quot;''&quot;, description: '表级空值占位文本（列级 nullText 优先）' },
    { name: 'borders', type: 'TableBorders', default: &quot;mode 'all', solid / #999999 / 0.2mm&quot;, description: '外框、内线与表头底线样式配置' },
    { name: 'cellOverrides', type: 'Record<string, TableCellOverride>', description: &quot;静态单元格样式覆盖，键为 '行:列'（如 '1:0'）&quot; },
    { name: 'merges', type: 'TableCellMerge[]', default: '[]', description: '静态手动合并：{ row, col, rowspan, colspan }' },
    { name: 'mergeRules', type: 'TableMergeRule[]', default: '[]', description: &quot;按值纵向动态合并规则：{ type: 'fields', columns: number[], fields?: string[] }&quot; },
  ]"
/>

## 列与边框类型

```ts
interface TableColumn {
  title: string
  bind?: string // 绑定行对象字段；启用 rowNumber 时忽略
  rowNumber?: boolean // 从 1 开始跨页连续生成明细序号
  width: number // 权重 / 百分比 / 毫米（非正数归一化为 1）
  widthMode?: 'weight' | 'percent' | 'fixed' // 默认 'weight'
  align?: 'left' | 'center' | 'right'
  bold?: boolean
  bodyStyle?: TableColumnStyle
  headerStyle?: TableColumnStyle
  format?: TableCellFormat
  mergeSame?: boolean // 相邻行取值相同时按列纵向合并
  nullText?: string
  minWidthMm?: number
  maxWidthMm?: number
}

interface TableColumnStyle extends TableCellOverride {
  borders?: TableBorders
}

interface TableCellFormat {
  type:
    | 'accounting'
    | 'currency'
    | 'date'
    | 'lower'
    | 'none'
    | 'number'
    | 'percentage'
    | 'thousand'
    | 'upper'
  digits?: number
  maxFractionDigits?: number | null
  minFractionDigits?: number
  useGrouping?: boolean
  pattern?: string
}

interface TableBorders {
  mode: 'all' | 'horizontal' | 'none' | 'outer' | 'vertical'
  outer: TableBorderStyle
  inner: TableBorderStyle
  top?: TableBorderStyle
  right?: TableBorderStyle
  bottom?: TableBorderStyle
  left?: TableBorderStyle
  headerBottom?: TableBorderStyle
}

interface TableBorderStyle {
  color: string
  style: 'solid' | 'dashed' | 'dotted'
  width: number // mm
}
```

数字、千分位、货币、会计与百分比支持相同的小数显示设置。`maxFractionDigits` 和 `minFractionDigits` 接受 `0–20`；`maxFractionDigits: null` 表示不限制。旧的 `digits` 可设置固定位数；若同时设置 `maxFractionDigits`，以 `maxFractionDigits` 为准。省略最少位数时默认固定到最多位数（不限制时为 `0`）。`useGrouping` 独立控制千分位；默认在千分位、货币和会计格式下开启。

## 分页配置 pagination

<ApiParams
  label="属性"
  :rows="[
    { name: 'crossPage', type: 'boolean', default: 'true', description: '是否跨页续排；false 时超出部分裁剪不分页' },
    { name: 'repeatHeader', type: 'boolean', default: 'true', description: '延续页是否重复渲染表头' },
    { name: 'fixedRows', type: 'boolean', default: 'false', description: '固定行数模式；开启后 rowsPerPage 缺省 10，rowsPerPage 与 fillEmptyRows 仅在其开启时生效' },
    { name: 'rowsPerPage', type: 'number', default: '0', description: '每页固定数据行数，同时作为补空行目标' },
    { name: 'fillEmptyRows', type: 'boolean', default: 'false', description: '数据不足 rowsPerPage 时自动补空白行（需开启 fixedRows）' },
    { name: 'positionMode', type: 'string', default: &quot;'fixed'&quot;, description: &quot;'fixed' 固定位置 | 'flow' 后续内容上移跟随&quot; },
  ]"
/>

## 汇总行 summary

<ApiParams
  label="属性"
  :rows="[
    { name: 'enabled', type: 'boolean', default: 'false', description: '是否启用汇总行' },
    { name: 'position', type: &quot;'top' | 'bottom'&quot;, default: &quot;'bottom'&quot;, description: '汇总行位置' },
    { name: 'scope', type: &quot;'eachPage' | 'lastPage'&quot;, default: &quot;'lastPage'&quot;, description: 'eachPage 当页小计 | lastPage 末页全量合计' },
    { name: 'columns', type: &quot;Record<string, { type: 'sum' | 'text' | 'none'; text?: string; style?: TableCellOverride; precision?: TableSummaryPrecision }>&quot;, default: '{}', description: '按列索引字符串配置各列汇总行为' },
    { name: 'style', type: 'TableCellOverride', description: '汇总行默认整体样式' },
  ]"
/>

- **高精度十进制求和**：`sum` 采用十进制精确运算（支持带千分位逗号的数值文本，上限 10,000 位有效数字）；空值、非数值按 `0` 计入。
- **精度与舍入**：先对原始数值求和，再应用显示格式。省略 `precision` 时沿用列的数值格式，未设置数值格式时最多保留 4 位小数。显式设置 `precision: { digits: 0..8, rounding?: 0..8 }` 时只覆盖小数位数与舍入方式，千分位、符号和百分比显示规则仍沿用列格式。`rounding` 默认 `4` 四舍五入，`1` 为向零截断，`6` 为银行家舍入。

## 表尾溢出延续（overflow）

明细行数**超过** `threshold` 时，主表按 `scope` 输出提示行，并将明细交给 `templateId` 指向的专用附页模板中的 `elementId` 表格。

| 字段 | 作用 |
| --- | --- |
| `enabled` | 是否启用，默认 `false`。 |
| `threshold` | 正整数，默认 `8`；等于上限不触发。 |
| `scope` | `'all'`（默认）：主表只留提示行，附页输出全部明细；`'remaining'`：主表保留阈值内的明细和提示行，附页只输出超出的明细。 |
| `message` | 主表提示行文本。`messageAlign`、`messageVAlign` 可覆盖提示行对齐。 |
| `templateId` / `elementId` | 附页模板及其中承接明细的表格 ID。专用页面模板的 `owner.purpose` 为 `'overflow'`。 |

附页表列宽与模式独立于主表；列宽模式省略时按 `weight` 分配，缺少对应列时沿用主表列配置。界面操作及发票样张见[明细超限附页教程](/features/table-overflow#明细超限附页)。

## 注意事项

- 编辑动态合并规则时，列序号从 1 开始；任一序号无效，失焦后会提示并恢复整份列序号列表。
- 表格动态绑定路径未解析为数组时显示空表并记录告警，不会回退静态 `rows`。
- 输出时单个单元格若无法安全容纳在目标页内，会保留格位留空并记录告警；分页异常且恢复失败仅跳过该表格，不影响同页其他元素。
- 动态增删或修改列时，需通过 `elements.updateProps(ref, { columns: newColumns })` 整体提交新数组。
