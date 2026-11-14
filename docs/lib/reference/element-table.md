# table 表格元素

类型标识 `table`，默认尺寸 120×40 mm。支持数据行绑定、跨页续排、固定行数补空行、每页 / 全量合计与表尾溢出延续。

## 基本用法

```ts
page.elements.add({
  type: 'table',
  x: 10,
  y: 42,
  width: 190,
  props: {
    columns: [
      { title: '商品', width: 3, align: 'left' },
      { title: '数量', width: 1, align: 'right' },
      { title: '金额', width: 2, align: 'right',
        format: { type: 'currency', digits: 2 } },
    ],
    rows: [
      ['热敏打印机 80mm', '2', '660.00'],
      ['标签纸 φ30', '10', '120.00'],
    ],
    stripe: true,
    pagination: { crossPage: true, repeatHeader: true },
    summary: {
      enabled: true,
      position: 'bottom',
      scope: 'lastPage',
      columns: { '0': { type: 'text', text: '合计' }, '2': { type: 'sum' } },
    },
  },
})
```

## 属性

单元格样式按三级优先级合并：单元格覆盖（cellOverrides / 汇总行样式）> 列样式 > 表格默认样式。

<ApiTable
  label="属性"
  :defaults="true"
  :rows="[
    { name: 'columns', type: 'TableColumn[]', summary: '列定义', required: true, default: '预置 3 列（名称 / 数量 / 备注）', description: '见下文 TableColumn' },
    { name: 'rows', type: 'string[][]', summary: '静态行数据', default: &quot;[['示例数据 1', '2', ''], ['示例数据 2', '1', '']]&quot;, description: '求值后的单元格文本二维数组；动态数据用 bindings.rows 绑定数组' },
    { name: 'heightMode', type: 'string', summary: '行高模式', default: &quot;'auto'&quot;, description: &quot;'auto' 按内容自然行高（支持跨页）/ 'fixed' 压缩行高填满定界框&quot; },
    { name: 'fontFamily', type: 'string', summary: '字体', default: &quot;'Microsoft YaHei'&quot; },
    { name: 'fontSize', type: 'number', summary: '字号', default: '9', description: 'pt' },
    { name: 'padding', type: 'number', summary: '单元格内边距', default: '1.5', description: 'mm' },
    { name: 'minRowHeightMm', type: 'number', summary: '最小行高', default: '0', description: 'mm；仅 auto 模式参与行高计算' },
    { name: 'background', type: 'string', summary: '表格背景色', default: &quot;'#ffffff'&quot; },
    { name: 'color', type: 'string', summary: '单元格文字颜色', default: &quot;'#222222'&quot; },
    { name: 'headerVisible', type: 'boolean', summary: '显示表头', default: 'true' },
    { name: 'headerBackground', type: 'string', summary: '表头背景', default: &quot;'#f0f0f0'&quot; },
    { name: 'headerColor', type: 'string', summary: '表头文字色', default: &quot;'#111111'&quot; },
    { name: 'headerAlign', type: 'string', summary: '表头整体水平对齐', default: &quot;''&quot;, description: &quot;'' 跟随各列 align；可设 'left' / 'center' / 'right'&quot; },
    { name: 'stripe', type: 'boolean', summary: '斑马纹', default: 'false' },
    { name: 'stripeColor', type: 'string', summary: '斑马纹颜色', default: &quot;'#f7f7f7'&quot; },
    { name: 'nullText', type: 'string', summary: '空值占位', default: &quot;''&quot;, description: '表级默认占位文本；列级 nullText 优先' },
    { name: 'borders', type: 'TableBorders', summary: '边框配置', default: &quot;mode 'all'，单线 solid / #999999 / 0.2mm&quot;, description: '见下文 TableBorders' },
    { name: 'cellOverrides', type: 'Record<string, TableCellOverride>', summary: '单元格样式覆盖', description: &quot;键为静态行的 '行:列'，如 { '1:0': { bold: true } }；仅对静态数据行有意义，值可用 align / background / bold / color / fontFamily / fontSize / paddingMm / vAlign / wrap&quot; },
    { name: 'merges', type: 'TableCellMerge[]', default: '[]', summary: '静态手动合并', description: '锚点 + 跨度 { row, col, rowspan, colspan }' },
    { name: 'mergeRules', type: 'TableMergeRule[]', default: '[]', summary: '按值纵向合并规则', description: &quot;{ type: 'fields', columns: number[], fields?: string[] }；列级 mergeSame 等价单列规则&quot; },
  ]"
/>

## TableColumn

```ts
interface TableColumn {
  title: string // 表头文字
  bind?: string // 绑定字段，相对于 bindings.rows 的每行对象；行绑定未启用时忽略
  width: number // 权重 / 百分比 / 毫米，含义由 widthMode 决定；非正数归一化为 1
  widthMode?: 'weight' | 'percent' | 'fixed' // 默认 'weight'
  align?: 'left' | 'center' | 'right' // 默认 'left'
  vAlign?: 'top' | 'middle' | 'bottom'
  bold?: boolean
  color?: string
  background?: string // 列级背景：覆盖表格默认，被单元格覆盖
  fontSize?: number
  wrap?: boolean // 自动换行；false 时单行显示、超出裁剪
  format?: TableCellFormat
  mergeSame?: boolean // 纵向动态合并：相邻行取值相同时按列合并单元格
  nullText?: string // 该列取值为空时的替代文本；缺省回退表级 nullText
  minWidthMm?: number
  maxWidthMm?: number
}

interface TableCellFormat {
  type: 'currency' | 'date' | 'lower' | 'none' | 'number' | 'thousand' | 'upper'
  digits?: number // number / thousand / currency 的小数位
  pattern?: string // date 格式化模式，如 yyyy-MM-dd、HH:mm
}
```

`format` 各类型的取值语义与绑定表达式格式化器一致，见 [数据绑定](./data-binding)。

## TableBorders

```ts
interface TableBorders {
  mode: 'all' | 'horizontal' | 'none' | 'outer' | 'vertical' // 内部分隔线画法；外框始终由 outer 与单边覆盖决定
  outer: TableBorderStyle // 必填，外框默认线
  inner: TableBorderStyle // 必填，内部分隔线
  top?: TableBorderStyle // 覆盖外框对应单边（right / bottom / left 同）
  headerBottom?: TableBorderStyle // 表头底部独立加粗线（单据场景）
}

interface TableBorderStyle {
  color: string
  style: 'solid' | 'dashed' | 'dotted'
  width: number // mm，非正数回退缺省值
}
```

## 分页 pagination

<ApiTable
  label="属性"
  :defaults="true"
  :rows="[
    { name: 'crossPage', type: 'boolean', summary: '跨页续排', default: 'true', description: 'false 时超出部分裁剪，不跨页' },
    { name: 'repeatHeader', type: 'boolean', summary: '延续页重复表头', default: 'true' },
    { name: 'fixedRows', type: 'boolean', summary: '固定行数模式', default: 'false', description: '开启后 rowsPerPage 缺省 10；rowsPerPage 与 fillEmptyRows 仅在其开启时生效' },
    { name: 'rowsPerPage', type: 'number', summary: '固定每页行数', default: '0', description: '兼作 fillEmptyRows 的补齐目标' },
    { name: 'fillEmptyRows', type: 'boolean', summary: '补空白行', default: 'false', description: '不足 rowsPerPage 时补空行，保持单据版式稳定；需 fixedRows 开启' },
    { name: 'positionMode', type: 'string', summary: '定位模式', default: &quot;'fixed'&quot;, description: &quot;'fixed' 固定表格位置 / 'flow' 后续内容上移跟随&quot; },
  ]"
/>

## 合计 summary

<ApiTable
  label="属性"
  :defaults="true"
  :rows="[
    { name: 'enabled', type: 'boolean', summary: '启用合计行', default: 'false' },
    { name: 'position', type: &quot;'top' | 'bottom'&quot;, summary: '合计行位置', default: &quot;'bottom'&quot; },
    { name: 'scope', type: &quot;'eachPage' | 'lastPage'&quot;, summary: '统计范围', default: &quot;'lastPage'&quot;, description: 'eachPage 当页小计 / lastPage 全量合计' },
    { name: 'columns', type: &quot;Record<string, { type: 'sum' | 'text' | 'none'; text?; style? }>&quot;, summary: '各列合计策略', default: '{}', description: &quot;键为列索引字符串，如 { '2': { type: 'sum' }, '0': { type: 'text', text: '合计' } }&quot; },
    { name: 'style', type: 'TableCellOverride', summary: '合计行整体样式', description: 'bold / background / fontSize / paddingMm 等' },
  ]"
/>

## 数据绑定

```ts
page.elements.add({
  type: 'table',
  x: 10,
  y: 42,
  width: 190,
  bindings: { rows: 'items' }, // 结构化绑定：数组路径
  props: {
    columns: [
      { title: '商品', bind: 'name', width: 3, align: 'left' },
      { title: '数量', bind: 'quantity', width: 1, align: 'right' },
      { title: '金额', bind: 'amount', width: 2, align: 'right',
        format: { type: 'currency', digits: 2 } },
    ],
    rows: [],
    heightMode: 'auto',
    pagination: { crossPage: true, repeatHeader: true, rowsPerPage: 20,
      fixedRows: true, fillEmptyRows: false, positionMode: 'flow' },
    summary: { enabled: true, position: 'bottom', scope: 'lastPage',
      columns: { '0': { type: 'text', text: '合计' }, '2': { type: 'sum' } } },
  },
})
```

## 表尾溢出延续（overflow）

长表格超出页高时，可把溢出部分延续到「溢出延续模板」：配置 `overflow.templateId` 指向一个 `owner: { purpose: 'overflow' }` 的页面模板。内置发票模板即此用法（主票面 240×140 + 延续清单 210×297）。详细配置见 [页面模板与布局扩展](./template-page)。

## 注意事项

- 表格拥有 `measureSize / paginate / overflow / resolveBindings` 能力，是唯一支持跨页切块的元素。
- 输出态 `heightMode: 'auto'` 按内容自然高度重算高度，`fixed` 压缩行高填满定界框；画布缩放下限受内容自然高度约束，不要把表格压扁到小于自然高度。
- 动态修改列时整体提交新 `columns` 数组（数组属性整体替换）。
