# 11. 批量打印与批量导出

两条批量路线：**模板内展开**（循环区块，一次输出多份内容）与**业务侧循环**（同模板多份数据逐次输出）。

## 路线一：循环区块（模板内展开）

<PlaygroundEmbed example="labels" title="第 11 课：商品标签网格平铺" :height="720" />

一组元素按数组数据平铺，超页自动分页——标签阵列的标准做法：

```ts
// 成员：一枚标签的三个元素
const card = page.elements.add({ type: 'rect', x: 10, y: 10, width: 60, height: 40,
  props: { fill: '#fff', stroke: '#ccc', strokeWidth: 0.3, radius: 2 } })
const name = page.elements.add({ type: 'text', x: 13, y: 14, width: 54, height: 12,
  props: { text: '{{ name }}', fontSize: 10 } })
const code = page.elements.add({ type: 'barcode', x: 16, y: 30, width: 48, height: 14,
  props: { value: '{{ barcode }}', format: 'CODE128', displayValue: false } })

studio.repeatGroup.create({
  pageId: page.id,
  elementIds: [card.id, name.id, code.id],
  name: '商品标签阵列',
  collection: 'items',  // 数组路径
  direction: 'grid',    // vertical | grid | page
  columns: 3,
  gapX: 2.5,
  gapY: 3,
  positionMode: 'flow',
})

const { html } = await studio.toHTML({ items: [/* 18 条 */] })
```

`direction` 三种模式：

| 模式 | 行为 | 场景 |
| --- | --- | --- |
| `vertical` | 纵向逐条排布 | 明细列表 |
| `grid` | `columns` 列网格 + `gapX/gapY` | 标签平铺 |
| `page` | 每条数据独占一页、保持设计位置 | 批量面单 |

成员内可用行字段（<span v-pre>`{{ name }}`</span>）与 `$index`；`positionMode: 'flow'` 让后续内容上移跟随。

## 表格行批量（fillEmptyRows）

固定行数单据（出入库单）不足补空行：

```ts
props: {
  pagination: { crossPage: false, rowsPerPage: 12, fillEmptyRows: true, positionMode: 'fixed' },
}
```

## 路线二：业务侧循环（多份独立输出）

<PlaygroundEmbed example="batch-export" title="第 11 课：逐条批量导出 PDF" :height="720" />

```ts
const customers = [/* … */]
for (const customer of customers) {
  const { blob } = await studio.toPDF({ customer }) // 每条一份独立 PDF
  saveAs(blob, `${customer.trackingNo}.pdf`)
}
```

- 批量**打印**：循环内 `studio.print({ customer })`，浏览器合并为一次会话。
- 批量**导出**：循环内 `toPDF` 收集 Blob，或逐份 `export.pdf` 下载。
- 共用同一实例即可；设计器内的导出进度对话框支持暂停 / 取消 / 恢复。

## 两种路线怎么选

| 场景 | 路线 |
| --- | --- |
| 一张纸上排 N 枚标签 | 循环区块 `grid` |
| 每条数据一页完整单据 | 循环区块 `page` 或业务侧循环 |
| 每条数据一份独立文件 | 业务侧循环 |

下一课：[高级功能与集成](./advanced)。
