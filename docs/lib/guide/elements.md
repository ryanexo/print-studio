# 内置元素与表格配置

::: v-pre

## 通用节点与属性写入

八种内置类型为 `text`、`rect`、`ellipse`、`line`、`image`、`barcode`、`qrcode`、`table`。创建和修改方法见[设计操作 API](./design-api)。`ElementNode` 从 `print-studio/core` 导入，主要字段如下：

```ts
import type { ElementNode } from 'print-studio/core'

type NodeGeometry = Pick<
  ElementNode,
  'x' | 'y' | 'width' | 'height' | 'rotation' | 'points'
>
type NodeAppearance = Pick<
  ElementNode,
  'visible' | 'opacity' | 'locked' | 'name'
>
type NodeBindings = Record<string, string>
```

坐标、尺寸、描边和内边距为 mm，旋转为度；字号和字距为 pt（条形码见专节）。`visible: false` 不输出，`opacity: 0` 完全透明，`locked` 控制编辑权限。旋转绕定界框中心顺时针进行。

`props` 的公共容器类型为 `Record<string, unknown>`。下文提供可复制到宿主的属性类型；它们不是当前包入口的命名导出。通过 `Partial<TextProps>` 等类型约束业务补丁，再传给 action，可避免拼错字段。完整默认属性可从实例注册定义的 `createProps()` 获取：

```ts
const definition = ctx.elements.get('text')
if (!definition) {
  throw new Error('文本元素未注册')
}
const defaults: Record<string, unknown> = definition.createProps()
const node = store.element.add(
  'text',
  {
    props: { ...defaults, text: '标题', fontSize: 18 },
  },
  store.page.activeId,
)
```

`createElement` / `element.add` 的 `overrides.props` 是整体替换；除各定义自己的归一化能力外，没有统一补默认值保证。最稳妥的做法是使用上述合并方式，或创建后调用 `updateProps`。所有嵌套配置与数组整体替换，不做深合并。

## 文本

```ts
type TextProps = {
  text: string
  fontFamily: string
  fontSize: number
  fontWeight: string
  fontStyle: string
  letterSpacing: number
  lineHeight: number
  textAlign: 'left' | 'center' | 'right' | 'justify'
  verticalAlign: 'top' | 'middle' | 'bottom'
  textDecoration: 'none' | 'underline' | 'line-through'
  color: string
  background: string
  padding: number
  autoHeight: boolean
}
```

默认尺寸 `80 × 12`。默认字体 `Microsoft YaHei`、字号 `12`、字重 `'400'`、样式 `'normal'`、字距 `0`、行高倍数 `1.4`、左上对齐、无装饰、文字色 `#111111`、背景 `transparent`、内边距 `0`、`autoHeight: false`。`text` 默认值随语言变化，业务代码应显式设置。字体必须由宿主加载；自适应测量需要浏览器 DOM。

```ts
const patch: Partial<TextProps> = {
  text: '订单：{{ order.number }}\n金额：{{ order.amount | currency:¥:2 }}',
  fontSize: 12,
  autoHeight: true,
  padding: 1,
}
store.element.updateProps(textId, patch)
```

`textId` 是已创建的文本节点 ID。字符串支持换行与绑定表达式；`autoHeight` 根据当前宽度和解析后的内容计算高度，输出内容变长时应通过跟随区块排列后续区域。

## 矩形、圆形与线条

```ts
type ShapeProps = {
  fill: string
  stroke: string
  strokeWidth: number
  dash: 'solid' | 'dashed' | 'dotted'
}
type RectProps = ShapeProps & { radius: number }
type LineProps = {
  color: string
  strokeWidth: number
  dash: 'solid' | 'dashed' | 'dotted'
}
```

矩形默认 `60 × 40`，圆形默认 `40 × 40`；两者默认 `fill: 'transparent'`、`stroke: '#333333'`、`strokeWidth: 0.4`、`dash: 'solid'`，矩形圆角 `radius: 0`。圆形可以通过宽高形成椭圆。`transparent` 表示无色。

线条默认 `80 × 1`，属性为 `color: '#333333'`、`strokeWidth: 0.4`、`dash: 'solid'`，不使用 `stroke` 或 `fill`。几何由至少两个页面坐标顶点决定；`rotation` 恒为 0，定界框必须与顶点一致。

```ts
const line = store.element.add('line', {}, store.page.activeId)
if (!line) {
  throw new Error('目标页面不存在')
}
store.element.update(line.id, {
  points: [
    { x: 10, y: 30 },
    { x: 90, y: 50 },
  ],
  x: 10,
  y: 30,
  width: 80,
  height: 20,
  rotation: 0,
})
store.element.updateProps(line.id, { color: '#000000', dash: 'dashed' })
store.selection.set([line.id])
store.element.nudge(5, 0)
```

通过 API 更改端点时同时写入 `points`、包围盒和 `rotation: 0`；`element.update` 不自动派生这些值。改变方向应重新计算端点，例如长度 `length`、方向 `degrees` 时，末点为 `{ x: start.x + length * Math.cos(degrees * Math.PI / 180), y: start.y + length * Math.sin(degrees * Math.PI / 180) }`。单纯移动可使用 `nudge`，它会同步顶点。

## 图片

```ts
type ImageProps = {
  src: string
  fit: 'contain' | 'cover' | 'fill'
}
```

默认 `50 × 50`、`src: ''`、`fit: 'contain'`。`contain` 等比完整显示，`cover` 等比铺满裁剪，`fill` 拉伸。`src` 支持 URL、data URL 及绑定，例如 `{{ order.logo }}`。需要离线保存时使用 data URL；远程图片导出 PDF 受 CORS 限制。

```ts
store.element.updateProps(imageId, { src: '{{ order.logo }}', fit: 'contain' })
```

`imageId` 是图片节点 ID。上传本地文件后，可由宿主通过 `FileReader.readAsDataURL(file)` 获取字符串，再写入 `src`；文档中存放字符串，不存 `File` 对象。

## 条形码

```ts
type BarcodeProps = {
  value: string
  format: string
  displayValue: boolean
  fontSize: number
  margin: number
  color: string
  background: string
}
```

默认 `50 × 18`；`value: '1234567890'`、`format: 'CODE128'`、`displayValue: true`、`fontSize: 9`、`margin: 0.5`、`color: '#111111'`、`background: 'transparent'`。`fontSize` 为 pt，`margin` 为 mm，渲染时换算为像素，静默区至少为 2 个逻辑像素；码图最终适配定界框缩放。

内置可选码制：`CODE128`、`CODE39`、`EAN13`、`EAN8`、`UPC`、`ITF14`、`ITF`、`MSI`、`pharmacode`、`codabar`。内容必须满足所选码制规则；无效内容会显示占位，调用前应校验业务数据。

```ts
store.element.updateProps(barcodeId, {
  value: '{{ order.number }}',
  format: 'CODE128',
  displayValue: true,
})
```

## 二维码

```ts
type QrCodeProps = {
  value: string
  level: 'L' | 'M' | 'Q' | 'H'
  version: number
  margin: number
  color: string
  background: string
  logo: string
  logoSize: number
  borderColor: string
  borderWidth: number
}
```

默认正方形 `24 × 24`；`value: 'https://example.com'`、`level: 'M'`、`version: 0`（自动，固定版本为 `1–40`）、`margin: 1`（模块数）、`color: '#111111'`、`background: '#ffffff'`、`logo: ''`、`logoSize: 20`（百分比，限制 `10–30`）、`borderColor: 'transparent'`、`borderWidth: 0` mm。宽高比固定为 1，设置宽度优先推导高度。

```ts
store.element.updateProps(qrcodeId, {
  value: '{{ order.url }}',
  version: 0,
  level: 'H',
  logoSize: 20,
})
```

`barcodeId`、`qrcodeId` 分别是对应节点 ID。二维码内容过长、固定版本容量不足会导致占位输出；API 修改不会自动执行属性面板的纠错反馈动作。带 logo 时选择较高纠错级别，并验证实际扫码效果。

## 表格属性类型

表格通过 `bindings.rows` 绑定数组，通过 `columns[].bind` 指定相对行字段；不绑定时使用 `rows: string[][]`。以下为设计阶段配置类型，不包含分页阶段自动生成的 `sourceRows`、`resolvedMerges`、`rowOffset`、`summary.values`。

```ts
type TableAlign = 'left' | 'center' | 'right'
type TableVAlign = 'top' | 'middle' | 'bottom'
type TableBorderStyle = {
  color: string
  width: number
  style: 'solid' | 'dashed' | 'dotted'
}
type TableBorders = {
  mode: 'all' | 'horizontal' | 'vertical' | 'outer' | 'none'
  outer: TableBorderStyle
  inner: TableBorderStyle
  top?: TableBorderStyle
  right?: TableBorderStyle
  bottom?: TableBorderStyle
  left?: TableBorderStyle
  headerBottom?: TableBorderStyle
}
type TableCellFormat = {
  type: 'none' | 'number' | 'thousand' | 'currency' | 'date' | 'upper' | 'lower'
  digits?: number
  pattern?: string
}
type TableCellOverride = {
  align?: TableAlign
  vAlign?: TableVAlign
  background?: string
  color?: string
  bold?: boolean
}
type TableColumn = TableCellOverride & {
  title: string
  width: number
  widthMode?: 'weight' | 'percent' | 'fixed'
  align: TableAlign
  bind?: string
  fontSize?: number
  format?: TableCellFormat
  minWidthMm?: number
  maxWidthMm?: number
  mergeSame?: boolean
  nullText?: string
  wrap?: boolean
}
type TableCellMerge = {
  row: number
  col: number
  rowspan: number
  colspan: number
}
type TableMergeRule = { type: 'fields'; columns: number[]; fields?: string[] }
type TableSummary = {
  enabled: boolean
  position: 'top' | 'bottom'
  scope: 'eachPage' | 'lastPage'
  columns: Record<string, { type: 'none' | 'sum' | 'text'; text?: string }>
  style?: TableCellOverride
}
type TablePagination = {
  crossPage: boolean
  repeatHeader: boolean
  rowsPerPage: number
  fillEmptyRows: boolean
  positionMode?: 'fixed' | 'flow'
}
type TableProps = {
  columns: TableColumn[]
  rows: string[][]
  fontFamily: string
  fontSize: number
  color: string
  background: string
  padding: number
  heightMode: 'auto' | 'fixed'
  minRowHeightMm?: number
  nullText?: string
  stripe: boolean
  stripeColor: string
  headerVisible: boolean
  headerBackground: string
  headerColor: string
  headerAlign?: '' | TableAlign
  headerVAlign?: TableVAlign
  headerBold?: boolean
  headerFontFamily?: string
  headerFontSize?: number
  headerPaddingMm?: number
  headerHeightMode?: 'auto' | 'fixed'
  headerHeightMm?: number
  headerWrap?: boolean
  headerRows?: string[][]
  headerMerges?: TableCellMerge[]
  borders: TableBorders
  cellOverrides?: Record<string, TableCellOverride>
  merges?: TableCellMerge[]
  mergeRules?: TableMergeRule[]
  summary: TableSummary
  pagination: TablePagination
}
```

表格默认宽 `120` mm、高度模式 `auto`（高度随内容测量）；字体 `Microsoft YaHei`、`9` pt、文字 `#222222`、背景 `#ffffff`、内边距 `1.5` mm、最小行高 `0`、空值 `''`；默认三列及两行示例数据。表头默认显示、背景 `#f0f0f0`、文字 `#111111`、水平对齐 `''`（跟随各列）；斑马纹关闭，颜色 `#f7f7f7`。未指定表头字体和内边距时沿用表体值。

默认边框 `mode: 'all'`，内线与外框均为 `{ color: '#999999', width: 0.2, style: 'solid' }`。`summary` 默认关闭、底部、`lastPage`、空列配置。`pagination` 默认 `{ crossPage: true, repeatHeader: true, rowsPerPage: 0, fillEmptyRows: false, positionMode: 'fixed' }`。

### 数据绑定、列宽、格式化与分页

```ts
const table = store.element.add('table', { x: 10, y: 35, width: 190 }, pageId)
if (!table) {
  throw new Error('目标页面不存在')
}
store.element.update(table.id, { bindings: { rows: 'items' } })
const tablePatch: Partial<TableProps> = {
  columns: [
    { title: '商品', bind: 'name', width: 3, align: 'left' },
    { title: '数量', bind: 'quantity', width: 1, align: 'right' },
    {
      title: '金额',
      bind: 'amount',
      width: 2,
      align: 'right',
      format: { type: 'number', digits: 2 },
    },
  ],
  rows: [],
  heightMode: 'auto',
  pagination: {
    crossPage: true,
    repeatHeader: true,
    rowsPerPage: 20,
    fillEmptyRows: false,
    positionMode: 'flow',
  },
  summary: {
    enabled: true,
    position: 'bottom',
    scope: 'lastPage',
    columns: { '0': { type: 'text', text: '合计' }, '2': { type: 'sum' } },
  },
}
store.element.updateProps(table.id, tablePatch)
```

`pageId` 是目标页 ID。打印输入为 `{ items: [{ name: '纸张', quantity: 2, amount: 100 }] }`。显式填写 `bind`，避免依赖根据列标题猜测字段。无绑定会输出静态 `rows` 并产生提示；路径不是数组时会产生告警，应检查输出的 `warnings`。

`widthMode` 缺省为权重；`fixed` 的 `width` 为 mm，`percent` 为表格宽度百分比，`weight` 在剩余宽度内按权重分配，可配 `minWidthMm` / `maxWidthMm`。列样式覆盖表格默认，单元格 / 汇总样式覆盖列样式。`nullText` 为表级空值文本，列级配置优先。格式化由表格渲染处理，`digits` 为小数位，日期 `pattern` 例如 `yyyy-MM-dd`。

自动跨页须同时满足 `heightMode: 'auto'` 和 `crossPage: true`。`fixed` 按定界框高度排布，不自动跨页。`rowsPerPage: 0` 按可用高度分页；正整数限制每页行数，`fillEmptyRows` 补到目标行数。`positionMode: 'fixed'` 续页沿用原始 Y，`flow` 从续页内容区域顶部开始。非分页成员的静态内容会在延续页重复，页边距需为页眉页脚留出空间。

### 表头、合并、边框与静态单元格

```ts
const border: TableBorderStyle = {
  color: '#333333',
  width: 0.2,
  style: 'solid',
}
const stylePatch: Partial<TableProps> = {
  headerRows: [
    ['商品信息', '', '金额'],
    ['商品', '数量', '金额'],
  ],
  headerMerges: [{ row: 0, col: 0, rowspan: 1, colspan: 2 }],
  headerHeightMode: 'fixed',
  headerHeightMm: 8,
  headerBold: true,
  borders: {
    mode: 'horizontal',
    outer: border,
    inner: border,
    headerBottom: { ...border, width: 0.4 },
  },
  stripe: true,
  mergeRules: [{ type: 'fields', fields: ['category'], columns: [0] }],
}
store.element.updateProps(table.id, stylePatch)
```

多级表头使用 `headerRows`，不提供时以列 `title` 生成表头。行列索引从 0 开始，`headerMerges` 合并表头；`merges` 以相同结构合并表体。`mergeSame: true` 可在单列内纵向合并相邻相同值；`mergeRules` 按一个或多个行字段相等合并指定列。手动合并优先，占用区域冲突的后续合并被忽略。动态规则的 `fields` 应存在于行数据中。

静态表格可写入 `rows`、`merges`、`cellOverrides: { '0:1': { bold: true, background: '#fff4cc' } }`。绑定后行随业务数据变化，静态索引覆盖不适合作为稳定业务标识。边框 `mode` 控制线条组合，四边配置可覆盖 `outer`；关闭外框可将对应边框颜色设为 `transparent`。表格结构修改通过替换 `columns` / `rows` / 合并配置完成，内部表格编辑助手不是公共包 API。

:::
