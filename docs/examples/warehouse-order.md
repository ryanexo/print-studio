# 出入库单

仓储出库场景：A4 纵向，固定 12 行明细 + **不足自动补空行**，保证手写签字区版式稳定。

<PlaygroundEmbed example="table-fill" title="HTML 输出预览" :height="760" />

## 完整代码

将以下代码分别粘贴到 Playground 中的 `warehouse-order.ts` 和 `main.js`，运行即可查看 HTML 输出。

`warehouse-order.ts`：

<<< ./snippets/warehouse-order.ts

`main.js`：

<<< ./snippets/warehouse-order-main.js

## 示例数据

```ts
{
  order: { number: 'CK-2026-0118', date: '2026-01-18', operator: '李明' },
  items: [
    { name: '热敏纸 80mm', spec: '80×60', quantity: 20, operator: '李明' },
    // …3 条数据 → 表格自动补齐到 12 行
  ],
}
```

## 关键 API 讲解

| API | 用途 |
| --- | --- |
| `pagination.fillEmptyRows: true` | 不足 `rowsPerPage`（12）时补空白行——单据类打印的标配 |
| `pagination.positionMode: 'fixed'` | 表格位置固定，签字区不随行数浮动 |
| `rowNumber: true` | 此列自动生成从 1 开始的明细序号，无需绑定字段 |
| `minRowHeightMm: 7` | 最小行高，保证手写空间 |

## 要点

- `crossPage: false`：出库单控制在一页内；超过 12 行应改 `crossPage: true` 跨页。
- 签字区直接固定在页面底部（y: 262），配合补空行版式恒定。
