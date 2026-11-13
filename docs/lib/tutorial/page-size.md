# 3. 页面尺寸与方向

所有几何值以毫米（mm）为单位，页面左上角为原点，y 向下。

## 设置尺寸

```ts
const page = studio.page.active ?? studio.page.create()

// A4 纵向（默认）
page.update({ width: 210, height: 297 })

// A4 横向：交换宽高即可
page.update({ width: 297, height: 210 })
```

**方向没有独立字段**：`width > height` 即横版，HTML 的 `@page` 规则与 PDF 输出自动按宽高关系处理。

## 页边距

```ts
page.update({
  margins: { top: 25, right: 10, bottom: 20, left: 10 },
})
```

边距主要作用于布局语义（循环、表格分页以内容区高度为准）；元素定位仍以页面左上角为原点。

## 常用尺寸预设

`PAGE_PRESETS` 常量（`print-studio/core`）：

| 预设 | 宽 × 高 (mm) |
| --- | --- |
| A4 纵向 | 210 × 297 |
| A4 横向 | 297 × 210 |
| A5 纵向 | 148 × 210 |
| Letter | 215.9 × 279.4 |
| 收银纸 | 80 × 200 |
| 收银纸（小） | 58 × 160 |

```ts
import { PAGE_PRESETS } from 'print-studio/core'
page.update({ width: PAGE_PRESETS['A4 纵向'].width, height: PAGE_PRESETS['A4 纵向'].height })
```

自定义尺寸直接写毫米值——标签类场景常用 100×150、100×100 等。

## 多页文档

```ts
const order = studio.page.create({ name: '订单页', width: 210, height: 297 })
const labels = studio.page.create({ name: '标签页', width: 100, height: 150 })
studio.page.setActive(order)
console.log(studio.page.list.map((p) => p.data?.name))
```

每页可以有不同尺寸（如订单页 A4 + 标签页 100×150）。共用的页眉页脚放[页面模板](./style-layout#页面模板)。

## 检查点

- 输出 HTML 中每页是 `<section class="print-page" style="width:Xmm;height:Ymm">`。
- 横版页面打印时浏览器按 `@page size` 自动横向出纸。
