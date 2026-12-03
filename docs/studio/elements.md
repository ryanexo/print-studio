# 内置打印元素

Print Studio 内置九种常用打印元素，均通过元素注册表驱动。每个元素由**通用几何与视觉字段**（坐标、尺寸、旋转、不透明度、显隐、锁定）和**类型专属 `props`** 组成。

## 九种内置元素一览

| 类型标识 | 名称 | 快捷键 | 默认尺寸（mm） | 典型用途 | 属性参考 |
| --- | --- | --- | --- | --- | --- |
| `text` | 文本 | `T` | 80 × 12 | 标题、动态字段、多行段落 | [文本元素 API](/api/elements/text) |
| `rect` | 矩形 | `R` | 60 × 40 | 标签外框、背景色块、虚线分区 | [矩形元素 API](/api/elements/rect) |
| `ellipse` | 圆形与椭圆 | `E` | 40 × 40 | 正圆徽标、椭圆装饰框 | [圆形与椭圆元素 API](/api/elements/ellipse) |
| `line` | 线条 | `L` | 80 × 1 | 水平分隔线、斜线、签章栏底线 | [线条元素 API](/api/elements/line) |
| `pen-path` | 钢笔路径 | `P` | 40 × 20 | 自定义贝塞尔曲线、不规则闭合图形 | [钢笔路径元素 API](/api/elements/pen-path) |
| `image` | 图片 | `I` | 50 × 50 | 企业 Logo、商品图、印章 | [图片元素 API](/api/elements/image) |
| `barcode` | 条形码 | `B` | 50 × 18 | 运单号、货架码、商品一维码（CODE128 等） | [条形码元素 API](/api/elements/barcode) |
| `qrcode` | 二维码 | `Q` | 24 × 24 | 溯源链接、核销码、支持中心 Logo | [二维码元素 API](/api/elements/qrcode) |
| `table` | 表格 | — | 120 × 40 | 动态明细表、跨页续排、补空行与合计 | [表格元素 API](/api/elements/table) |

属性面板和工具选项栏会校验数值范围及字段声明的校验反馈；输入无效时，完成输入后恢复最近的有效值并在表单项显示错误。

## 创建与更新元素

通过页面句柄的 `page.elements.add()` 添加元素，只需填写关心的字段，其余 `props` 自动按元素定义补全默认值：

```ts
import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })

try {
  studio.document.create()
  const page = studio.page.active

  // 1. 文本元素
  const title = page.elements.add({
    type: 'text',
    x: 15,
    y: 12,
    width: 180,
    height: 12,
    props: { text: '商品出库单', fontSize: 16, fontWeight: '700' },
  })

  // 2. 点驱动线条元素（几何由 points 两端点决定）
  page.elements.add({
    type: 'line',
    points: [
      { x: 15, y: 26 },
      { x: 195, y: 26 },
    ],
    props: { color: '#333333', strokeWidth: 0.4, dash: 'dashed' },
  })

  // 3. 条形码与二维码
  page.elements.add({
    type: 'barcode',
    x: 15,
    y: 32,
    width: 65,
    height: 18,
    props: { value: 'SO20260001', format: 'CODE128', displayValue: true },
  })

  page.elements.add({
    type: 'qrcode',
    x: 165,
    y: 32,
    width: 24,
    height: 24,
    props: { value: 'https://example.com/order/SO20260001', level: 'H' },
  })

  // 4. 更新元素专属属性与通用属性
  page.elements.updateProps(title, { color: '#0052d9' })
  title.update({ opacity: 0.95 })
} finally {
  studio.dispose()
}
```

<CodeDemo id="elements" title="内置打印元素综合展示" :height="540" />

## 通用视觉样式与图层叠放

除元素专属 `props` 外，所有元素共享以下视觉与排版控制：

- **叠放顺序**：`page.elements.list` 索引 `0` 位于最底层，索引越大越靠上；使用 `elements.move(ref, displayIndex)` 调整图层顺序，或选中后调用 `studio.edit.sendTo('front' | 'back')`、`studio.edit.reorder(offset)`。
- **旋转与不透明度**：`rotation` 单位为度（绕中心顺时针），`opacity` 取值 `0–1`（PDF 1.7 原生支持元素透明度和 PNG 透明通道）。
- **锁定与显隐**：使用 `elements.toggleFlag(ref, 'locked' | 'visible')` 切换；隐藏元素不会输出到 HTML / PDF。
- **对齐与分布**：选中多个元素后，可调用 `studio.edit.align(mode)`、`studio.edit.distribute(mode)` 与 `studio.edit.distributeSpacing(direction)`。

```ts
import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })

try {
  studio.document.create()
  const page = studio.page.active

  const badge = page.elements.add({
    type: 'rect',
    x: 20,
    y: 20,
    width: 40,
    height: 20,
    rotation: 15,
    opacity: 0.85,
    props: { fill: '#e8f3ff', stroke: '#0052d9', radius: 2 },
  })

  const label = page.elements.add({
    type: 'text',
    x: 25,
    y: 25,
    width: 30,
    height: 10,
    props: { text: '加急', textAlign: 'center', color: '#0052d9' },
  })

  // 选中后居中对齐
  studio.selection.set([badge, label])
  studio.edit.align('hcenter')
  studio.edit.align('vcenter')
} finally {
  studio.dispose()
}
```

<CodeDemo id="tutorial-style-layout" title="元素样式、旋转、透明度与图层控制" :height="460" />

## 限制与注意事项

- **数组类属性必须整体替换**：修改表格 `columns` / `rows`、线条 `points`、钢笔路径 `anchors` 时，需提交新数组而非就地修改原快照数组。
- **点驱动线条特性**：`line` 元素的 `rotation` 恒为 `0`，斜线通过两点坐标直接表达。
- **无实例环境创建节点**：需要在脱离设计器场景组装 `ElementNode` 时，可使用 `@printstack/print-studio/core` 的 `createElement()`，详见 [元素通用操作 API](/api/element)。
