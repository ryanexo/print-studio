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

使用静态数据时，在「结构与尺寸 → 行与列」的网格中点击数据单元格，或拖动、按住 Shift 点击选中一片数据单元格，再在「单元格样式」中修改样式。每次修改只更新选区内对应的属性，其他属性保留原有覆盖或继续继承；合并单元格按一格处理。「跟随列样式」会清除选区内所有单元格的覆盖。单击表头或双击静态数据单元格可在整格内直接编辑，编辑时仅显示单元格选中框。

在表头网格或列设置的「列标题」中编辑名称时，按 Enter 或 Shift+Enter 可在同一表头内换行，无需额外开启。设置为单行显示的表头不会在输出中换行。

静态数据格双击或按 F2 进入编辑，Tab / Shift+Tab 横向换格；编辑中 Enter 向下换行，Shift+Enter 在格内换行。在网格选中起始格，可粘贴以制表符和换行分隔的矩阵：不足的行从底部补齐，超出列数或命中合并格时整次粘贴取消。

通过表头行或静态数据行旁的「⋮」菜单，可以在上方或下方插入空行、上下移动或删除。静态数据行也可以拖动行号旁的手柄排序，单元格样式随行移动。若插入或移动会破坏已有的合并范围，请先拆分相关单元格。

网格使用固定的编辑样式，行号、列标题等操作区跟随设计器主题。表格的实际样式在预览区和画布中查看。

在「外观样式」中，表体直接显示生效的对齐方向，未设置时为左对齐、垂直居中。表头水平对齐可单独选择「跟随列」；各列方向不同时，方向组不选中任何按钮。汇总单元格的水平和垂直对齐跟随对应列的表体设置，未设置时使用表体默认值。`summary.columns` 中的单元格样式可单独覆盖对齐。溢出提示可在水平、垂直方向上选择「跟随表体」。点击方向按钮会设为独立对齐，即使该方向与继承结果相同。

在「外观样式 → 默认文字样式」中可设置全表的「换行规则」，取值同[文本元素](./text#基本用法)。规则适用于开启「自动换行」的表头、表体与汇总文本；关闭自动换行的单元格仍单行省略。自动行高与分页会按换行后的高度计算。

<ApiParams
  label="属性"
  :rows="[
    { name: 'columns', type: 'TableColumn[]', required: true, default: '预置 3 列（名称 / 数量 / 备注）', description: '列定义数组，见下文 TableColumn' },
    { name: 'staticBody', type: 'object', description: '从静态切入动态时暂存 columns、widthMm、headerRows、headerMerges、rows、merges、cellOverrides、mergeRules 和 summaryColumns；切回静态时恢复，不参与打印输出' },
    { name: 'rows', type: 'string[][]', default: &quot;[['示例数据 1', '2', ''], ['示例数据 2', '1', '']]&quot;, description: '静态行二维文本数组；动态数组数据通过 bindings.rows 绑定（不以静态 rows 作为回退）' },
    { name: 'heightMode', type: 'string', default: &quot;'auto'&quot;, description: &quot;行高模式；'auto' 按内容自然行高（支持跨页）/ 'fixed' 压缩行高填满定界框&quot; },
    { name: 'fontFamily', type: 'string', default: &quot;'Microsoft YaHei'&quot;, description: '默认字体' },
    { name: 'fontSize', type: 'number', default: '9', description: '默认字号（pt）' },
    { name: 'padding', type: 'number | [number, number] | [number, number, number, number]', default: '1.5', description: '默认单元格内边距（mm）：统一值、[上下, 左右] 或 [上, 右, 下, 左]' },
    { name: 'minRowHeightMm', type: 'number', default: '0', description: '最小行高（mm），仅 auto 模式参与计算' },
    { name: 'background', type: 'string', default: &quot;'#ffffff'&quot;, description: '表格实际区域背景色；定界框内表格外保持透明' },
    { name: 'color', type: 'string', default: &quot;'#222222'&quot;, description: '默认表体文字颜色' },
    { name: 'bodyAlign', type: 'string', default: &quot;''&quot;, description: &quot;表体统一水平对齐；'' 默认左对齐，可选 'left' | 'center' | 'right'&quot; },
    { name: 'bodyVAlign', type: 'string', default: &quot;''&quot;, description: &quot;表体统一垂直对齐；'' 默认居中，可选 'top' | 'middle' | 'bottom'&quot; },
    { name: 'bodyBold', type: 'boolean', description: '表体统一加粗，省略时不加粗' },
    { name: 'wrapMode', type: 'TextWrapMode', default: &quot;'overflow'&quot;, description: '全表文本的自动换行断点规则' },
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

在「结构与尺寸 → 行与列」标题栏，可开启或关闭「表头」和「汇总行」。「行与单元格尺寸」卡片可设置表头高度、表体行高和单元格内边距。内边距可选「统一」「上下 / 左右」或「四边」。展开时沿用各边当前值；从四边切换到成对设置时取上边和右边的值，切换到统一设置时取上边的值。

`PaddingMm` 可从 `@printstack/print-studio` 导入。各边须为非负有限数值。表头的 `headerPaddingMm`、汇总行的 `summary.style.paddingMm` 和独立样式中的 `paddingMm` 使用与 `padding` 相同的格式。表头和汇总行可选择「跟随表格」，切换至「独立设置」时沿用当前表格内边距。表头和汇总行的自然行高按各列生效的字号及上下内边距计算。

在「结构与尺寸 → 行与列」中选列或数据单元格，可在网格下方的快捷设置栏中开启或关闭「序号列」、删除当前列，或编辑列标题、绑定字段（仅动态数据的非序号列）、列宽和显示方式。快捷设置按可用宽度并排或换行。表头输入区随内容增高，最多显示三行，其余内容可滚动查看。序号列不显示绑定字段及显示方式。点击显示方式旁的「外观设置」可调整图片、条码或二维码的外观。「更多列设置」按数据与绑定、列宽与布局、单元格显示和样式分卡编辑。点击「上一列」或「下一列」可循环切换，网格会滚动到该列。通过子页顶部的返回按钮退出会保留网格选区。

从零列开始添加时，新列按相同权重铺满表格。已有列时，新列使用固定宽度，初始值为表格宽度除以新增后的总列数，限制在 0.1 至 20 mm 之间；空间不足时在最小列宽约束内按比例缩减原列。

删除全部列后，点击「添加列」重新建立结构；动态表也可直接「从数据源配置列」。静态表没有数据行时，点击「添加数据行」。动态表没有示例数据时，在数据源管理中配置示例数据。

绑定或更换行数据源后，可配置列或选择「仅绑定，保留原列」。没有可选标量字段时只更改绑定。也可随时点击网格上方工具栏的「数据源」重新配置。嵌套数组取首项，例如 `prices[0].value`。「全选」仅作用于当前搜索结果。确认前可查看保留、新增和移除的列数，取消不会更改表格。

- **同步列**：切换数据源时预选全部字段，重新配置时预选已有字段。按相对绑定路径匹配，保留所有匹配列的相对顺序、自定义标题、显示和样式配置；未选字段对应的列移除。默认保留序号列、移除未绑定列，可分别调整。新增字段按数据源顺序追加。若会破坏合并区域，请先拆分相关单元格。
- **追加列**：保留全部原列，只追加未绑定的字段。新增列标题优先使用字段显示名，否则使用字段名。一次撤销可还原整次绑定和列配置。

网格按实际列宽比例显示，超出视口时可横向滚动。主表支持以下列宽操作：

- **相邻**：拖动列间分隔线时，两列总宽不变。**独立**：只改变当前列宽，其余列随位置移动。按住 Shift 开始拖动可临时切换模式。未多选时，最右侧拖柄始终单独调整末列。
- 点击列标后，按住 Shift 点击另一列连续选择，或按住 Ctrl / ⌘ 点击增减选列。拖动任一选中列的分隔线，所选列同步增减相同宽度，直到任一列达到限制。输入毫米值并点击「统一列宽」可设为相同宽度；「等分列宽」保持所选列总宽不变。 多选工具栏保持单行，宽度不足时可横向滚动。
- 独立拖动、末列拖动、多列拖动及指定统一宽度会将各列固定为实际毫米宽度，并同步调整主表外框。「适应表格宽度」在列宽上下限内按当前比例分配空间，目标为表格外框宽度。若在当前网格中连续调宽使外框变化，则以第一次调整前的外框宽度为目标，并同步恢复外框。已适配时按钮禁用。普通相邻拖动会固定参与调整的列和其他权重列。

列菜单可向左侧或右侧插入列；插入会选中新列，不允许拆开已有的合并单元格。列标题、自定义表头和静态单元格支持输入换行；启用换行的单元格在输出时保留手动换行。

静态行填写图片地址或码值，动态行绑定当前项的字段。同一字段可以同时用于文本列和条码列；带前导零的 SKU 请传字符串。表头、序号、汇总和溢出提示仍显示文本；媒体列的空值留空，不应用文本格式或 `nullText`。

| 显示方式 | 内容与尺寸 | 外观设置 |
| --- | --- | --- |
| 图片 | 行值为图片地址或 data URL。图片宽度留空随列宽，配置宽高定义外接框 | 完整显示（默认）、等比填满（裁剪）、拉伸填满 |
| 二维码 | 行值为编码内容；边长包含静默区 | 纠错级别、版本（0 为自动）、静默区（模块）、Logo 与占比、外框、码点色、背景色 |
| 条形码 | 行值为编码内容；沿用[条形码元素](./barcode)的静默区与尺寸提示，列宽决定码元宽度，高度包含码下文字 | 码制、显示数值、数值字号、静默区、条色、背景色 |

外接框超过单元格净宽时等比缩小，缩后尺寸参与自动行高。允许跨页时，首页放不下的媒体行若能在续页完整显示，则移到续页；若仍需缩小，则优先在首页缩放。其他超高媒体行按所在页的可用高度缩小。纵向合并跨页时，每个页面片段各显示一次合并起始格内容，不把图片或码切成两半。固定高度或禁止跨页时只使用可见空间。码元小于列的下限、没有可绘制空间或编码失败时，该格告警留空，不主动阻断整单。

HTML 导出保留图片引用；PDF 需能读取图片数据，离线输出可传 PNG/JPEG data URL。关键码请检查输出 `warnings` 并用目标打印机、纸张和扫码器打样；Logo、低对比度和过小的静默区都不适合仅凭屏幕预览验收。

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
  display?: {
    type: 'image' | 'qrcode' | 'barcode'
    heightMm?: number // 默认 16；二维码为包含静区的边长
    widthMm?: number // 仅图片，省略时随列宽
    fit?: 'contain' | 'cover' | 'fill' // 仅图片，默认 contain
    color?: string // 码点色或条色
    background?: string
    margin?: number // 二维码按模块，条形码按元素的 mm 设置
    level?: 'L' | 'M' | 'Q' | 'H' // 以下为二维码设置
    version?: number
    logo?: string
    logoSize?: number // 百分比，10–30
    borderColor?: string
    borderWidth?: number // mm
    fontSize?: number // 仅一维条码的数值字号（pt）
    minModuleMm?: number // 二维码和条形码的最小码元宽度，默认 0.15 mm；不足时告警留空
    format?: string // 仅一维条码，默认 CODE128，码制同条形码元素
    displayValue?: boolean // 仅一维条码，默认显示码下文字
  }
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
  mode: 'all' | 'horizontal' | 'none' | 'outer' | 'threeLine' | 'vertical'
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

普通跨页时，首页受表格框高度和页面剩余空间限制；续页按该页的排版起点至页面下边距之间的可用高度容纳完整行，仍遵守 `fixedRows` 启用时的行数上限。使用超限附页时，每张附页仍受承接表格框的高度限制。

<ApiParams
  label="属性"
  :rows="[
    { name: 'crossPage', type: 'boolean', default: 'true', description: '是否跨页续排；false 时超出部分裁剪不分页' },
    { name: 'repeatHeader', type: 'boolean', default: 'true', description: '延续页是否重复渲染表头' },
    { name: 'fixedRows', type: 'boolean', default: 'false', description: '固定行数模式；开启后 rowsPerPage 缺省 10，rowsPerPage 与 fillEmptyRows 仅在其开启时生效' },
    { name: 'rowsPerPage', type: 'number', default: '0', description: '每页固定数据行数，同时作为补空行目标' },
    { name: 'fillEmptyRows', type: 'boolean', default: 'false', description: '数据不足 rowsPerPage 时自动补空白行（需开启 fixedRows）' },
    { name: 'positionMode', type: 'string', default: &quot;'fixed'&quot;, description: &quot;'fixed' 续页沿用表格的纵向位置 | 'flow' 从续页内容区顶部开始&quot; },
  ]"
/>

「外观样式 → 背景与边框」中的快捷边框预设修改表格默认边框，不覆盖表头、汇总行、列或单元格的独立样式。`threeLine` 绘制顶线、表头下分隔线和底线；关闭表头时不绘制表头分隔线。需要「仅横线」或「仅竖线」时，点击预设旁的「更多线条模式」，直接在弹出的菜单中选择；仅横线（`horizontal`）仍保留各数据行之间的横线。设置单列边框时，在「更多列设置」的「表头样式」或「表体样式」中启用「独立设置」，再展开「边框」。

## 汇总行 summary

导入模板时会忽略 `summary.style.align` 和 `summary.style.vAlign`。如需指定某列的汇总对齐方式，请设置 `summary.columns[列索引].style.align` 或 `vAlign`。

在「行与列」开启「汇总行」后，网格会显示只读汇总行。可在「汇总列配置」中查看列序号、名称和绑定字段，并在同一行内编辑该列的汇总方式及参数。选择「自定义文本」后可直接输入内容，或点击光标旁的链接按钮插入变量。列表支持按「全部 / 已配置 / 未配置」筛选，也可搜索列名或字段；点击列名可定位到「行与列」中的对应列。「一键求和」为可识别的数值数据列设置求和（不含自动行号列），并保留已求和列的精度与舍入设置。「清空」移除所有列的汇总规则，但不关闭汇总行或修改样式。点击「汇总行样式」可直接跳到对应样式卡片。

<ApiParams
  label="属性"
  :rows="[
    { name: 'enabled', type: 'boolean', default: 'false', description: '是否启用汇总行' },
    { name: 'position', type: &quot;'top' | 'bottom'&quot;, default: &quot;'bottom'&quot;, description: '汇总行位置' },
    { name: 'scope', type: &quot;'eachPage' | 'lastPage'&quot;, default: &quot;'lastPage'&quot;, description: 'eachPage 当页小计 | lastPage 末页全量合计' },
    { name: 'columns', type: &quot;Record<string, { type: 'sum' | 'text' | 'none'; text?: string; style?: TableCellOverride; precision?: TableSummaryPrecision }>&quot;, default: '{}', description: '按列索引字符串配置各列汇总行为' },
    { name: 'style', type: &quot;Omit<TableCellOverride, 'align' | 'vAlign'>&quot;, description: '汇总行通用样式，不含水平和垂直对齐' },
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

- 在「动态合并规则」中添加规则并按列名多选目标列。选择「按各列自身值」或「按指定分组字段」；分组字段可手动输入，绑定行数据源后也可通过链接按钮选取。用规则标题栏的上移、下移按钮调整优先级；有重叠时，靠前的规则先应用。尚未添加分组字段时仍按各列自身值合并；切回自身值会清除该规则的分组字段。点击「规则说明」可查看合并条件和首行保留规则。
- 表格动态绑定路径未解析为数组时显示空表并记录告警，不会回退静态 `rows`。
- 输出时单个单元格若无法安全容纳在目标页内，会保留格位留空并记录告警；分页异常且恢复失败仅跳过该表格，不影响同页其他元素。
- 动态增删或修改列时，需通过 `elements.updateProps(ref, { columns: newColumns })` 整体提交新数组。
