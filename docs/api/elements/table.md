# 表格元素

<ApiDoc name="table" kind="element">
  类型标识 <code>table</code>，默认尺寸 120 × 40 mm。唯一支持跨页切块的内置元素，支持动态数组行绑定、跨页重复表头、固定行数补空行、动态纵向合并、每页/全量合计与表尾溢出延续。
</ApiDoc>

属性类型 `TableProps` 从 `@printstack/print-studio` 导入。

## 基本用法

```ts
import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })

try {
  studio.document.create()
  studio.page.active.elements.add({
    type: 'table',
    x: 10,
    y: 42,
    width: 190,
    bindings: { rows: 'items' },
    props: {
      columns: [
        {
          title: '序号',
          rowNumber: true,
          width: 0.8,
          align: 'center',
          bodyStyle: { align: 'center' },
        },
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
          format: { type: 'currency', digits: 2 },
        },
      ],
      rows: [],
      heightMode: 'auto',
      stripe: true,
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
        columns: { '0': { type: 'text', text: '合计' }, '3': { type: 'sum' } },
      },
    },
  })
} finally {
  studio.dispose()
}
```

## 核心属性

样式优先级遵循：**单元格覆盖（`cellOverrides`） > 列独立样式（`columns[].headerStyle` / `bodyStyle`） > 表格全局表头/表体样式**。共用边框存在多侧覆盖时，优先取较宽可见线（等宽取先出现的边）。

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
  type: 'currency' | 'date' | 'lower' | 'none' | 'number' | 'thousand' | 'upper'
  digits?: number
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
- **精度与舍入**：通过 `precision: { digits: 0..8, rounding?: 0..8 }` 控制保留小数与舍入模式（`rounding` 默认 `4` 四舍五入，例如 `1` 为向零截断，`6` 为银行家舍入）；省略 `precision` 时沿用列格式或最多保留 4 位小数。

## 表尾溢出延续（overflow）

配置 `overflow: { templateId }` 可把主票面放不下的长明细延续到专属 `owner: { purpose: 'overflow' }` 页面模板（例如发票主票面 + A4 明细清单页）。延续表列宽与模式独立于主表，省略 `widthMode` 按 `weight` 分配，缺少对应列时沿用主表列配置。

## 注意事项

- 表格动态绑定路径未解析为数组时显示空表并记录告警，不会回退静态 `rows`。
- 输出时单个单元格若无法安全容纳在目标页内，会保留格位留空并记录告警；分页异常且恢复失败仅跳过该表格，不影响同页其他元素。
- 动态增删或修改列时，需通过 `elements.updateProps(ref, { columns: newColumns })` 整体提交新数组。
