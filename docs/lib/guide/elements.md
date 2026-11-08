# 内置元素配置与表格 demo

本页每段都可在 `const page = studio.page.active ?? studio.page.create()` 后执行。修改已有元素时，使用 `page.elements.updateProps(handle, patch)`。位置、宽高、内边距与线宽单位为 mm；字体为 pt。

## 文本：样式、换行、绑定、自适应

```ts
const text = page.elements.add({
  type: 'text',
  x: 10,
  y: 10,
  width: 180,
  height: 20,
  props: {
    text: '客户：{{ order.customer }}\n金额：{{ order.amount | currency:¥:2 }}',
    fontFamily: 'Microsoft YaHei',
    fontSize: 12,
    fontWeight: '700',
    fontStyle: 'normal',
    letterSpacing: 0,
    lineHeight: 1.4,
    textAlign: 'left',
    verticalAlign: 'top',
    textDecoration: 'none',
    color: '#111111',
    background: 'transparent',
    padding: 1,
    autoHeight: true,
  },
})
page.elements.updateProps(text, {
  textAlign: 'center',
  textDecoration: 'underline',
})
```

`textAlign` 支持 `left/center/right/justify`，`verticalAlign` 支持 `top/middle/bottom`，装饰为 `none/underline/line-through`。长文本启用 `autoHeight`，后续元素通过跟随区块排列。业务字体通过 `rendering.fonts` 或宿主可读取的 `@font-face` 提供，输出会在布局测量前等待实际使用的字体，见[输出字体](./runtime#输出字体与资源准备)。

## 矩形与圆形

```ts
const frame = page.elements.add({
  type: 'rect',
  x: 10,
  y: 45,
  width: 80,
  height: 30,
  props: {
    fill: '#f0f7ff',
    stroke: '#164b85',
    strokeWidth: 0.4,
    dash: 'solid',
    radius: 2,
  },
})
const ellipse = page.elements.add({
  type: 'ellipse',
  x: 100,
  y: 45,
  width: 40,
  height: 30,
  props: {
    fill: 'transparent',
    stroke: '#333333',
    strokeWidth: 0.5,
    dash: 'dotted',
  },
})
frame.update({ rotation: 10, opacity: 0.7 })
ellipse.update({ width: 30, height: 30 })
```

圆形可用不同宽高形成椭圆。`dash` 为 `solid/dashed/dotted`；`transparent` 表示无色。

## 线条：端点与移动

```ts
const line = page.elements.add({
  type: 'line',
  x: 10,
  y: 85,
  width: 180,
  height: 0,
  rotation: 0,
  points: [
    { x: 10, y: 85 },
    { x: 190, y: 85 },
  ],
  props: { color: '#333333', strokeWidth: 0.4, dash: 'dashed' },
})
line.update({
  points: [
    { x: 10, y: 85 },
    { x: 100, y: 95 },
  ],
  x: 10,
  y: 85,
  width: 90,
  height: 10,
  rotation: 0,
})
studio.page.setActive(page)
studio.selection.set([line])
studio.edit.nudge(5, 0)
```

线条几何使用页面坐标端点，调整端点时同时提交相应包围框与 `rotation: 0`。颜色键为 `color`。移动优先使用选区 `nudge`，会同步移动端点。

## 图片：远程、绑定与本地上传

```ts
const image = page.elements.add({
  type: 'image',
  x: 10,
  y: 105,
  width: 40,
  height: 30,
  props: { src: '{{ order.logo }}', fit: 'contain' },
})
page.elements.updateProps(image, {
  src: 'https://example.com/logo.png',
  fit: 'cover',
})

async function setLocalImage(file: File) {
  const src = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('图片读取失败'))
    reader.onabort = () => reject(new Error('图片读取已取消'))
    reader.readAsDataURL(file)
  })
  page.elements.updateProps(image, { src, fit: 'contain' })
}
```

`contain` 完整等比显示，`cover` 铺满裁剪，`fill` 拉伸。远程图片需允许跨域读取才能可靠导出 PDF；需离线保存时使用 data URL。

## 条形码与二维码

```ts
const barcode = page.elements.add({
  type: 'barcode',
  x: 60,
  y: 105,
  width: 65,
  height: 20,
  props: {
    value: '{{ order.number }}',
    format: 'CODE128',
    displayValue: true,
    fontSize: 9,
    margin: 0.5,
    color: '#111111',
    background: '#ffffff',
  },
})
const qrcode = page.elements.add({
  type: 'qrcode',
  x: 145,
  y: 105,
  width: 30,
  height: 30,
  props: {
    value: '{{ order.url }}',
    level: 'H',
    version: 0,
    margin: 1,
    color: '#111111',
    background: '#ffffff',
    logo: '',
    logoSize: 20,
    borderColor: '#dddddd',
    borderWidth: 0.2,
  },
})
page.elements.updateProps(barcode, { displayValue: false })
page.elements.updateProps(qrcode, {
  logo: 'https://example.com/logo.png',
  logoSize: 20,
})
```

条形码码制可选 `CODE128/CODE39/EAN13/EAN8/UPC/ITF14/ITF/MSI/pharmacode/codabar`，数据须满足码制要求。二维码 `level` 为 `L/M/Q/H`，`version: 0` 自动选择，也可固定 `1–40`；`margin` 为模块数，`logoSize` 为百分比（10–30）。码图需预留静默区并实际扫码验证，错误内容或容量不足可能输出占位。

## Demo：静态表格、合并单元格与样式

```ts
const border = { color: '#999999', width: 0.2, style: 'solid' }
const table = page.elements.add({
  type: 'table',
  x: 10,
  y: 145,
  width: 180,
  props: {
    columns: [
      { title: '项目', width: 2, align: 'left' },
      { title: '数量', width: 1, align: 'right' },
      { title: '金额', width: 1, align: 'right' },
    ],
    rows: [
      ['纸张', '2', '100'],
      ['耗材', '', ''],
      ['墨盒', '1', '80'],
    ],
    heightMode: 'auto',
    fontSize: 10,
    padding: 1.5,
    headerVisible: true,
    headerBackground: '#edf3fa',
    headerBold: true,
    stripe: true,
    stripeColor: '#fafafa',
    borders: { mode: 'all', outer: border, inner: border },
    merges: [{ row: 1, col: 0, rowspan: 1, colspan: 3 }],
    cellOverrides: { '1:0': { bold: true, background: '#fff4cc' } },
  },
})
```

行列索引从 0 开始，`merges` 使用 `row/col/rowspan/colspan`；`cellOverrides` 的键为 `行:列`。修改数组时整体提交新数组。表格 `rows` 为二维字符串数组；业务对象数组使用下节绑定。

## Demo：动态明细、列宽、格式化、汇总与分页

```ts
table.update({ bindings: { rows: 'items' } })
page.elements.updateProps(table, {
  columns: [
    {
      title: '分类',
      bind: 'category',
      width: 25,
      widthMode: 'fixed',
      align: 'left',
      mergeSame: true,
    },
    {
      title: '商品',
      bind: 'name',
      width: 3,
      widthMode: 'weight',
      align: 'left',
      wrap: true,
    },
    {
      title: '数量',
      bind: 'quantity',
      width: 1,
      align: 'right',
      format: { type: 'number', digits: 0 },
    },
    {
      title: '金额',
      bind: 'amount',
      width: 25,
      widthMode: 'percent',
      align: 'right',
      format: { type: 'currency', digits: 2 },
      nullText: '-',
    },
  ],
  rows: [],
  merges: [],
  cellOverrides: {},
  heightMode: 'auto',
  minRowHeightMm: 7,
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
    columns: {
      '0': { type: 'text', text: '合计' },
      '2': { type: 'sum' },
      '3': { type: 'sum' },
    },
    style: { bold: true, background: '#edf3fa' },
  },
})
const result = await studio.toHTML({
  items: [
    { category: '耗材', name: '纸张', quantity: 2, amount: 100 },
    { category: '耗材', name: '墨盒', quantity: 1, amount: 80 },
  ],
})
console.log(result.warnings)
```

列 `bind` 相对每行数据，不包含双花括号。`widthMode` 默认为 `weight`（剩余空间权重），`fixed` 单位 mm，`percent` 为表宽百分比；支持 `minWidthMm/maxWidthMm`。格式为 `none/number/thousand/currency/date/upper/lower`，可设置 `digits` 或日期 `pattern`。

自动跨页须同时配置 `heightMode: 'auto'`、`crossPage: true`；`fixed` 高度模式不自动拆表。`rowsPerPage: 0` 按高度分页，正整数限制行数，`fillEmptyRows` 补到指定行数。汇总 `scope` 可为 `eachPage/lastPage`，`position` 为 `top/bottom`，列操作为 `none/sum/text`。末尾签字区应跟随表格，参见[订单 demo](./recipe)。

## Demo：多级表头、动态合并与边框

```ts
page.elements.updateProps(table, {
  headerRows: [
    ['商品信息', '', '交易信息', ''],
    ['分类', '商品', '数量', '金额'],
  ],
  headerMerges: [
    { row: 0, col: 0, rowspan: 1, colspan: 2 },
    { row: 0, col: 2, rowspan: 1, colspan: 2 },
  ],
  headerHeightMode: 'fixed',
  headerHeightMm: 8,
  headerPaddingMm: 1,
  headerAlign: 'center',
  headerVAlign: 'middle',
  headerWrap: true,
  mergeRules: [{ type: 'fields', fields: ['category'], columns: [0] }],
  borders: {
    mode: 'horizontal',
    outer: border,
    inner: border,
    headerBottom: { ...border, width: 0.4 },
  },
})
```

`mergeSame` 合并单列相邻相同值；`mergeRules` 按字段组合合并指定列。`merges` 手动合并优先，重叠区域后续合并可能忽略。绑定行数变化时谨慎使用固定行号样式。

## 表格其他可配置项

| 层级 | 配置 |
| --- | --- |
| 表体 | `fontFamily/fontSize/color/background/padding`、`heightMode: auto/fixed`、`minRowHeightMm/nullText`、`stripe/stripeColor` |
| 列 | `title/bind/width/widthMode`、`minWidthMm/maxWidthMm`、`fontSize/format/wrap/mergeSame/nullText` |
| 样式覆盖 | `align: left/center/right`、`vAlign: top/middle/bottom`、`background/color/bold`，可用于列、单元格、汇总 |
| 表头 | `headerVisible/headerBackground/headerColor/headerBold/headerFontFamily/headerFontSize/headerPaddingMm` |
| 表头布局 | `headerAlign`（空字符串跟随列）、`headerVAlign/headerWrap/headerHeightMode/headerHeightMm/headerRows/headerMerges` |
| 边框 | `mode: all/horizontal/vertical/outer/none`，`outer/inner`，以及 `top/right/bottom/left/headerBottom` 覆盖 |
| 边框样式 | `{ color, width, style: solid/dashed/dotted }` |

未设置的属性沿用元素默认值。调整嵌套配置时保留所需兄弟字段，例如分页更新提交完整 `pagination` 对象。
