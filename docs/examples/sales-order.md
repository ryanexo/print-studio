# 销售订单

完整企业单据场景：A4 纵向双页模板，集成了共用公司抬头与页码的页面模板、45 行自动跨页明细表、末页全量合计、动态跟随签字区，以及第二页 3 列商品标签网格平铺。

## 在线演示

<CodeDemo source-preview id="order-full" title="销售订单（跨页明细 + 末页合计 + 跟随签字 + 标签页）" :height="720" />

## 示例输入数据

```ts
interface OrderItem {
  name: string
  quantity: number
  amount: number
}

const orderInput: {
  order: { number: string; customer: string }
  items: OrderItem[]
} = {
  order: { number: 'SO-2026-001', customer: '示例客户' },
  items: Array.from({ length: 45 }, (_, index) => ({
    name: `商品 ${index + 1}`,
    quantity: 2,
    amount: (index + 1) * 10,
  })),
}
```

## 关键实现讲解

| API / 配置 | 用途 |
| --- | --- |
| `studio.template.create()` / `apply()` | 公司抬头与页码置于页面模板，跨页自动复用且位于内容层下方 |
| `bindings: { rows: 'items' }` | 表格结构化绑定商品明细数组 |
| `pagination.crossPage` + `repeatHeader` | 45 行明细自动跨页续排，延续页自动重复表头 |
| `summary.scope: 'lastPage'` | 仅在明细最后一行输出全量合计 |
| `studio.followBlock.create()` | 签字区始终紧跟表格最终底边，保持 `gap: 5` mm 间距 |
| `studio.repeatGroup.create({ direction: 'grid' })` | 商品标签页 3 列网格自动平铺与分页 |

## 注意事项

- 本案例演示了「构建模板 → 读取文档快照 → 新实例通过 `initialDocument` 装载 → 执行输出」的完整过程，对应业务上设计态与运行态的分离。
- `summary.columns` 的键为列索引字符串（例如 `'0'` 设为固定文案 `'合计'`，`'2'` 设为 `'sum'`）。
