# 多页报表

月度财务与经营报表场景：A4 纵向 80 行明细跨页表格，配合页面模板页眉页码、斑马纹、固定每页 24 行与**每页小计（`summary.scope: 'eachPage'`）**。

## 在线演示

<CodeDemo source-preview id="multi-page-report" title="多页销售报表（跨页重复表头 + 每页小计）" :height="720" />

## 示例输入数据

```ts
interface ReportRow {
  date: string
  channel: string
  orders: number
  amount: number
}

const monthlyReportInput: {
  report: { title: string; period: string }
  rows: ReportRow[]
} = {
  report: { title: '月度销售报表', period: '2026-01' },
  rows: Array.from({ length: 80 }, (_, index) => ({
    date: `2026-01-${String((index % 28) + 1).padStart(2, '0')}`,
    channel: index % 2 === 0 ? '线上商城' : '线下门店',
    orders: 10 + (index % 15),
    amount: 1200 + index * 35.5,
  })),
}
```

## 关键实现讲解

| API / 配置 | 用途 |
| --- | --- |
| `pagination.crossPage: true` + `fixedRows: true` + `rowsPerPage: 24` | 80 行数据跨页续排，每页最多 24 行明细 |
| `pagination.repeatHeader: true` | 延续页自动重复表头 |
| `summary.scope: 'eachPage'` | 每一页底部自动计算当页小计（对比 `'lastPage'` 为末页全量合计） |
| `stripe: true` + `borders.mode: 'horizontal'` | 斑马纹与仅横向分隔线 + 加粗表头底线，提升长报表可读性 |
| <span v-pre>`{{ $document.pageNumber }} / {{ $document.pageCount }}`</span> | 置于页面模板页脚，跨页自动更新页码 |

## 注意事项

- 报表标题与页码应放在**页面模板**中，才能在跨页产生的每一页自动出现。
- 金额列配置 `format: { type: 'thousand', digits: 2 }` 后，求和汇总行会自动沿用千分位与小数位格式。
