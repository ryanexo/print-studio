<script setup>
import ExampleFrame from '../.vitepress/components/example-frame.vue'
</script>

# 内置元素

内置元素共 8 种：文本 `text`、矩形 `rect`、圆形 `ellipse`、线条 `line`、图片 `image`、条形码 `barcode`、二维码 `qrcode`、表格 `table`。本页覆盖每种元素的可配置属性与表格的静态、动态、合并表头三类配置。未设置的属性沿用元素默认值。

<ExampleFrame example="elements" title="内置元素一览练习" />

## 完整示例源码

以下模块在[示例练习](./playground)中运行，并参与类型检查；每节说明对应其中一个函数：

<<< ../examples/elements.ts

所有函数都基于 `studio.page.active ?? studio.page.create()` 得到的页面操作；位置、宽高、内边距与线宽单位为 mm，字体为 pt。

## 文本：样式、换行、绑定、自适应

`addTextDemo` 创建带绑定表达式的文本，并用 `updateProps` 调整对齐。关键属性：

- `textAlign` 支持 `left/center/right/justify`；`verticalAlign` 支持 `top/middle/bottom`；装饰为 `none/underline/line-through`。
- 长文本启用 `autoHeight`，后续元素通过跟随区块排列。
- 业务字体通过 `rendering.fonts` 或宿主可读取的 `@font-face` 提供，输出会在布局测量前等待实际使用的字体，见[字体与资源准备](./integration-export#字体与资源准备)。

## 矩形与圆形

`addShapeDemo` 演示填充、描边、虚线与圆角，以及旋转和不透明度调整。圆形可用不同宽高形成椭圆。`dash` 为 `solid/dashed/dotted`；`transparent` 表示无色。

## 线条：端点与移动

`addLineDemo` 演示页面坐标端点与选区微移。调整端点时同时提交相应包围框与 `rotation: 0`；颜色键为 `color`。移动优先使用选区 `nudge`，会同步移动端点：

```ts
studio.page.setActive(page)
studio.selection.set([line])
studio.edit.nudge(5, 0)
```

## 图片：远程、绑定与本地上传

`addImageDemo` 演示绑定 `src` 与适配模式切换。`contain` 完整等比显示，`cover` 铺满裁剪，`fill` 拉伸。远程图片需允许跨域读取才能可靠导出 PDF；需离线保存时使用 data URL，本地文件读取可复用源码中的 `readImageAsDataUrl`：

```ts
const src = await readImageAsDataUrl(file)
page.elements.updateProps(image, { src, fit: 'contain' })
```

## 条形码与二维码

`addBarcodeDemo` 创建两种码图并调整显示选项。条形码码制可选 `CODE128/CODE39/EAN13/EAN8/UPC/ITF14/ITF/MSI/pharmacode/codabar`，数据须满足码制要求。二维码 `level` 为 `L/M/Q/H`，`version: 0` 自动选择，也可固定 `1–40`；`margin` 为模块数，`logoSize` 为百分比（10–30）。码图需预留静默区并实际扫码验证，错误内容或容量不足可能输出占位。

## Demo：静态表格、合并单元格与样式

`addStaticTableDemo` 创建静态表格。行列索引从 0 开始，`merges` 使用 `row/col/rowspan/colspan`；`cellOverrides` 的键为 `行:列`。修改数组时整体提交新数组。表格 `rows` 为二维字符串数组；业务对象数组使用下节绑定。

## Demo：动态明细、列宽、格式化、汇总与分页

`configureDynamicTable` 将同一表格切换为绑定驱动：

- 列 `bind` 相对每行数据，不包含双花括号。`widthMode` 默认为 `weight`（剩余空间权重），`fixed` 单位 mm，`percent` 为表宽百分比；支持 `minWidthMm/maxWidthMm`。
- 格式为 `none/number/thousand/currency/date/upper/lower`，可设置 `digits` 或日期 `pattern`。
- 自动跨页须同时配置 `heightMode: 'auto'`、`crossPage: true`；`fixed` 高度模式不自动拆表。`rowsPerPage: 0` 按高度分页，正整数限制行数，`fillEmptyRows` 补到指定行数。
- 汇总 `scope` 可为 `eachPage/lastPage`，`position` 为 `top/bottom`，列操作为 `none/sum/text`。

末尾签字区应跟随表格，参见[完整示例：订单](./recipe)。

## Demo：多级表头、动态合并与边框

`configureMergedHeader` 配置两级表头与按字段合并。`mergeSame` 合并单列相邻相同值；`mergeRules` 按字段组合合并指定列。`merges` 手动合并优先，重叠区域后续合并可能忽略。绑定行数变化时谨慎使用固定行号样式。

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

调整嵌套配置时保留所需兄弟字段，例如分页更新提交完整 `pagination` 对象。
