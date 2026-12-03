# 出入库单

仓储单据场景：A4 纵向固定 12 行明细表，实际数据不足 12 行时**自动补齐空白行**，确保底部手写签字区位置与纸面版式恒定。

## 在线演示

<CodeDemo source-preview id="table-fill" title="出入库单（固定 12 行自动补空行）" :height="720" />

## 示例输入数据

```ts
interface WarehouseItem {
  name: string
  spec: string
  quantity: number
  operator: string
}

const warehouseOrderInput: {
  order: { number: string; date: string; operator: string }
  items: WarehouseItem[]
} = {
  order: { number: 'CK-2026-0118', date: '2026-01-18', operator: '李明' },
  items: [
    { name: '热敏纸 80mm', spec: '80×60', quantity: 20, operator: '李明' },
    { name: '碳带', spec: '110×300m', quantity: 10, operator: '李明' },
    { name: '不干胶标签', spec: '50×30', quantity: 30, operator: '李明' },
  ],
}
```

## 关键实现讲解

| API / 配置 | 用途 |
| --- | --- |
| `pagination.fixedRows: true` + `fillEmptyRows: true` | 数据不足 `rowsPerPage`（12）时自动补齐空白行 |
| `pagination.positionMode: 'fixed'` | 固定表格位置，底部签字区不随数据量上下浮动 |
| `rowNumber: true` | 序号列自动从 1 开始连续编号，无需绑定业务字段 |
| `minRowHeightMm: 7` | 保障每行最小手写高度（mm） |

## 注意事项

- 单页控制：本例设置 `crossPage: false` 将出库单固定在一页内；若明细可能超过 12 行，请改为 `crossPage: true` 开启跨页并重复表头。
- `rowsPerPage` 与 `fillEmptyRows` 仅在 `fixedRows: true` 时生效。
