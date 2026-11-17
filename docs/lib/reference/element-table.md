# table 表格元素

类型标识 `table`，默认尺寸 120×40 mm。支持数据行绑定、跨页续排、固定行数补空行、每页 / 全量合计与表尾溢出延续。

在元素设置的「结构与列」中拖拽表头分隔线可调整相邻列宽，达到下限时显示提示。预览为每列保留操作空间，其余空间按实际列宽分配；极窄列不会放大整张预览表。需要更窄的列时，可在「列设置」中手动设置列宽。

「数据行」中的「数据来源」可选择静态数据或动态数据。选择动态数据会立即打开数组字段选择器，确认后清除静态行及其合并、单元格样式；取消选择保留原状态。动态模式显示数据源名称与绑定路径，可通过「更换」重新选择；切回静态数据会解除行绑定。切换操作可撤销。

「列设置 > 本列表头」默认继承「表头样式」。关闭继承后可独立设置背景、字体、字号、加粗、文字颜色、水平与垂直对齐、内边距及自动换行；重新开启继承会移除该列的表头样式覆盖。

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
      {
        title: '金额',
        width: 2,
        align: 'right',
        format: { type: 'currency', digits: 2 },
      },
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

表头使用独立的 `columns[].headerStyle` 覆盖表格表头样式，不影响该列的数据单元格。

<ApiParams
  label="属性"
  :rows="[
    { name: 'columns', type: 'TableColumn[]', required: true, default: '预置 3 列（名称 / 数量 / 备注）', description: '列定义；见下文 TableColumn' },
    { name: 'rows', type: 'string[][]', default: &quot;[['示例数据 1', '2', ''], ['示例数据 2', '1', '']]&quot;, description: '静态行数据；求值后的单元格文本二维数组；动态数据用 bindings.rows 绑定数组' },
    { name: 'heightMode', type: 'string', default: &quot;'auto'&quot;, description: &quot;行高模式；'auto' 按内容自然行高（支持跨页）/ 'fixed' 压缩行高填满定界框&quot; },
    { name: 'fontFamily', type: 'string', default: &quot;'Microsoft YaHei'&quot;, description: '字体' },
    { name: 'fontSize', type: 'number', default: '9', description: '字号；pt' },
    { name: 'padding', type: 'number', default: '1.5', description: '单元格内边距；mm' },
    { name: 'minRowHeightMm', type: 'number', default: '0', description: '最小行高；mm；仅 auto 模式参与行高计算' },
    { name: 'background', type: 'string', default: &quot;'#ffffff'&quot;, description: '表格实际区域的背景色；定界框内表格之外的区域保持透明' },
    { name: 'color', type: 'string', default: &quot;'#222222'&quot;, description: '单元格文字颜色' },
    { name: 'headerVisible', type: 'boolean', default: 'true', description: '显示表头' },
    { name: 'headerBackground', type: 'string', default: &quot;'#f0f0f0'&quot;, description: '表头背景' },
    { name: 'headerColor', type: 'string', default: &quot;'#111111'&quot;, description: '表头文字色' },
    { name: 'headerAlign', type: 'string', default: &quot;''&quot;, description: &quot;表头整体水平对齐；'' 跟随各列 align；可设 'left' / 'center' / 'right'&quot; },
    { name: 'stripe', type: 'boolean', default: 'false', description: '斑马纹' },
    { name: 'stripeColor', type: 'string', default: &quot;'#f7f7f7'&quot;, description: '斑马纹颜色' },
    { name: 'nullText', type: 'string', default: &quot;''&quot;, description: '空值占位；表级默认占位文本；列级 nullText 优先' },
    { name: 'borders', type: 'TableBorders', default: &quot;mode 'all'，单线 solid / #999999 / 0.2mm&quot;, description: '边框配置；见下文 TableBorders' },
    { name: 'cellOverrides', type: 'Record<string, TableCellOverride>', description: &quot;单元格样式覆盖；键为静态行的 '行:列'，如 { '1:0': { bold: true } }；仅对静态数据行有意义，值可用 align / background / bold / color / fontFamily / fontSize / paddingMm / vAlign / wrap&quot; },
    { name: 'merges', type: 'TableCellMerge[]', default: '[]', description: '静态手动合并；锚点 + 跨度 { row, col, rowspan, colspan }' },
    { name: 'mergeRules', type: 'TableMergeRule[]', default: '[]', description: &quot;按值纵向合并规则；{ type: 'fields', columns: number[], fields?: string[] }；列级 mergeSame 等价单列规则&quot; },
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
  headerStyle?: TableCellOverride // 本列表头样式；省略时继承表头样式，字段与 cellOverrides 的样式相同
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

<ApiParams
  label="属性"
  :rows="[
    { name: 'crossPage', type: 'boolean', default: 'true', description: '跨页续排；false 时超出部分裁剪，不跨页' },
    { name: 'repeatHeader', type: 'boolean', default: 'true', description: '延续页重复表头' },
    { name: 'fixedRows', type: 'boolean', default: 'false', description: '固定行数模式；开启后 rowsPerPage 缺省 10；rowsPerPage 与 fillEmptyRows 仅在其开启时生效' },
    { name: 'rowsPerPage', type: 'number', default: '0', description: '固定每页行数；兼作 fillEmptyRows 的补齐目标' },
    { name: 'fillEmptyRows', type: 'boolean', default: 'false', description: '补空白行；不足 rowsPerPage 时补空行，保持单据版式稳定；需 fixedRows 开启' },
    { name: 'positionMode', type: 'string', default: &quot;'fixed'&quot;, description: &quot;定位模式；'fixed' 固定表格位置 / 'flow' 后续内容上移跟随&quot; },
  ]"
/>

## 合计 summary

<ApiParams
  label="属性"
  :rows="[
    { name: 'enabled', type: 'boolean', default: 'false', description: '启用合计行' },
    { name: 'position', type: &quot;'top' | 'bottom'&quot;, default: &quot;'bottom'&quot;, description: '合计行位置' },
    { name: 'scope', type: &quot;'eachPage' | 'lastPage'&quot;, default: &quot;'lastPage'&quot;, description: '统计范围；eachPage 当页小计 / lastPage 全量合计' },
    { name: 'columns', type: &quot;Record<string, { type: 'sum' | 'text' | 'none'; text?; style? }>&quot;, default: '{}', description: &quot;各列合计策略；键为列索引字符串，如 { '2': { type: 'sum' }, '0': { type: 'text', text: '合计' } }&quot; },
    { name: 'style', type: 'TableCellOverride', description: '合计行整体样式；bold / background / fontSize / paddingMm 等' },
  ]"
/>

## 数据绑定

动态行由 `bindings.rows` 指定的数组生成，不使用静态 `rows` 作为回退。绑定路径未解析为数组时，表格显示空数据并记录绑定告警。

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
      {
        title: '金额',
        bind: 'amount',
        width: 2,
        align: 'right',
        format: { type: 'currency', digits: 2 },
      },
    ],
    rows: [],
    heightMode: 'auto',
    pagination: {
      crossPage: true,
      repeatHeader: true,
      rowsPerPage: 20,
      fixedRows: true,
      fillEmptyRows: false,
      positionMode: 'flow',
    },
    summary: {
      enabled: true,
      position: 'bottom',
      scope: 'lastPage',
      columns: { '0': { type: 'text', text: '合计' }, '2': { type: 'sum' } },
    },
  },
})
```

## 表尾溢出延续（overflow）

长表格超出页高时，可把溢出部分延续到「溢出延续模板」：配置 `overflow.templateId` 指向一个 `owner: { purpose: 'overflow' }` 的页面模板。内置发票模板即此用法（主票面 240×140 + 延续清单 210×297）。详细配置见 [页面模板与布局扩展](./template-page)。

延续表的列宽值与模式独立于主表；省略 `widthMode` 时按 `weight` 分配延续表宽度，不继承主表的列宽模式。延续表缺少对应列时，该列的宽度值和模式一起沿用主表。

输出时，无法在目标页内安全容纳的单元格会保留格位并留空，同时记录告警；其他元素和单元格继续渲染。分页恢复失败时仅跳过该元素，不影响同页其他元素。

## 注意事项

- 表格拥有 `measureSize / paginate / overflow / resolveBindings` 能力，是唯一支持跨页切块的元素。
- 输出态 `heightMode: 'auto'` 按内容自然高度重算高度，`fixed` 压缩行高填满定界框；画布缩放下限受内容自然高度约束，不要把表格压扁到小于自然高度。
- 动态修改列时整体提交新 `columns` 数组（数组属性整体替换）。
