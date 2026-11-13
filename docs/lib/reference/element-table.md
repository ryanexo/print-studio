# table 表格元素

类型标识 `table`，默认尺寸 120×40 mm。功能最重的元素：数据行绑定、跨页续排、固定行数补空行、每页/全量合计与表尾溢出延续。

## 核心 props

<ApiTable
  label="属性"
  :defaults="true"
  :rows="[
    { name: 'columns', type: 'TableColumn[]', summary: '列定义', description: '见下文 TableColumn；必须提供' },
    { name: 'rows', type: 'string[][]', summary: '静态行数据', default: '[]', description: '求值后的单元格文本；动态数据用 bindings.rows 绑定数组' },
    { name: 'heightMode', type: 'string', summary: '行高模式', default: &quot;'auto'&quot;, description: &quot;'auto' 按内容 / 'fixed' 固定行高&quot; },
    { name: 'fontSize', type: 'number', summary: '字号', default: '9', description: 'pt' },
    { name: 'padding', type: 'number', summary: '单元格内边距', default: '1.5', description: 'mm' },
    { name: 'minRowHeightMm', type: 'number', summary: '最小行高', default: '—', description: 'mm' },
    { name: 'headerVisible', type: 'boolean', summary: '显示表头', default: 'true' },
    { name: 'headerBackground', type: 'string', summary: '表头背景', default: &quot;'#edf3fa'&quot; },
    { name: 'headerColor', type: 'string', summary: '表头文字色', description: '—' },
    { name: 'stripe', type: 'boolean', summary: '斑马纹', default: 'false' },
    { name: 'stripeColor', type: 'string', summary: '斑马纹颜色', default: &quot;'#fafafa'&quot; },
    { name: 'borders', type: 'TableBorders', summary: '边框配置', description: '见下文' },
    { name: 'nullText', type: 'string', summary: '空值占位', description: '—' },
    { name: 'cellOverrides', type: 'Record<string, Partial<CellStyle>>', summary: '单元格样式覆盖', description: &quot;键 '行:列'，如 { '1:0': { bold: true } }&quot; },
  ]"
/>

## TableColumn

```ts
interface TableColumn {
  title: string // 表头文字
  bind?: string // 绑定字段，相对于 bindings.rows 的每行对象
  width?: number // 数值含义由 widthMode 决定
  widthMode?: 'weight' | 'percent' | 'fixed' // 默认 'weight'
  align?: 'left' | 'center' | 'right'
  vAlign?: 'top' | 'middle' | 'bottom'
  format?: { type: 'number' | 'currency' | 'date' | 'thousand'; digits?: number }
  mergeSame?: boolean // 纵向合并相同值单元格
  nullText?: string
  wrap?: boolean // 超宽换行
  minWidthMm?: number
  maxWidthMm?: number
}
```

## TableBorders

```ts
interface TableBorders {
  mode: 'all' | 'outer' | 'inner' | 'horizontal' | 'vertical' | 'none'
  outer?: BorderStyle // { color, width, style }
  inner?: BorderStyle
  headerBottom?: BorderStyle
}
```

## 分页 pagination

<ApiTable
  label="属性"
  :defaults="true"
  :rows="[
    { name: 'crossPage', type: 'boolean', summary: '跨页续排', default: 'false', description: 'true 时超出部分自动切块到延续页' },
    { name: 'repeatHeader', type: 'boolean', summary: '延续页重复表头', default: 'true' },
    { name: 'rowsPerPage', type: 'number', summary: '固定每页行数', description: '兼作 fillEmptyRows 的补行目标' },
    { name: 'fillEmptyRows', type: 'boolean', summary: '补空白行', default: 'false', description: '不足 rowsPerPage 时补空行，保持单据版式稳定' },
    { name: 'positionMode', type: 'string', summary: '定位模式', default: &quot;'fixed'&quot;, description: &quot;'fixed' 固定表格位置 / 'flow' 后续内容上移跟随&quot; },
  ]"
/>

## 合计 summary

<ApiTable
  label="属性"
  :defaults="false"
  :rows="[
    { name: 'enabled', type: 'boolean', summary: '启用合计行' },
    { name: 'position', type: &quot;'top' | 'bottom'&quot;, summary: '合计行位置' },
    { name: 'scope', type: &quot;'eachPage' | 'lastPage'&quot;, summary: '统计范围', description: 'eachPage 当页小计 / lastPage 全量合计' },
    { name: 'columns', type: 'Record<string, ColumnSummary>', summary: '各列合计策略', description: &quot;键为列索引，如 { '2': { type: 'sum' }, '0': { type: 'text', text: '合计' } }&quot; },
    { name: 'style', type: '{ bold?; background? }', summary: '合计行样式' },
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
      fillEmptyRows: false, positionMode: 'flow' },
    summary: { enabled: true, position: 'bottom', scope: 'lastPage',
      columns: { '0': { type: 'text', text: '合计' }, '2': { type: 'sum' } } },
  },
})
```

## 表尾溢出延续（overflow）

长表格超出页高时，可把溢出部分延续到「溢出延续模板」：配置 `overflow.templateId` 指向一个 `owner: { purpose: 'overflow' }` 的页面模板。内置发票模板即此用法（主票面 240×140 + 延续清单 210×297）。详细配置见 [页面模板与布局扩展](./template-page)。

## 注意事项

- 表格拥有 `measureSize / paginate / overflow / resolveBindings` 能力，是唯一支持跨页切块的元素。
- 行高模型要求 `getMinSize` 与自然高度严格一致；不要手工把表格压扁到小于自然高度。
- 动态数据修改列时整体提交新 `columns` 数组。
