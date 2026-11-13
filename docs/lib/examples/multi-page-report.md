# 多页报表

月度报表场景：80 行数据跨页表格 + **每页小计** + 页码，演示 `summary.scope: 'eachPage'` 与页面模板协作。

## 完整代码

<<< ./snippets/multi-page-report.ts

## 示例数据

```ts
{
  report: { title: '月度销售报表', period: '2026-01' },
  rows: [/* 80 行：date / channel / orders / amount */],
}
```

## 关键 API 讲解

| API | 用途 |
| --- | --- |
| `pagination.crossPage: true` | 80 行跨页续排，`rowsPerPage: 24` 控制每页行数 |
| `pagination.repeatHeader: true` | 延续页重复表头 |
| `summary.scope: 'eachPage'` | **每页**小计（对比 `lastPage` 全量合计） |
| `stripe: true` | 斑马纹 |
| `borders.mode: 'horizontal'` | 仅横向线 + 加粗表头底线 |
| <span v-pre>`{{ $document.pageNumber / pageCount }}`</span> | 页脚页码（页面模板内） |

## 要点

- 报表标题与页码放**页面模板**：跨页自动出现，不随表格滚动。
- 每页小计与全量合计可同时使用：`position: 'bottom'` 的每页小计 + 单独的合计行；全量合计改 `scope: 'lastPage'`。
- 金额列 `format: { type: 'thousand', digits: 2 }` 千分位。
