# 销售订单

完整单据场景：A4 纵向，公司抬头页面模板 + 45 行跨页明细 + 全量合计 + 跟随签字区 + 标签页循环平铺。是最综合的单据案例。

<PlaygroundEmbed example="order-full" title="HTML 输出预览" :height="760" />

## 完整代码

将以下代码分别粘贴到 Playground 中的 `order.ts` 和 `main.js`，运行即可查看 HTML 输出。

`order.ts`：

<<< ./snippets/order.ts

`main.js`：

<<< ./snippets/sales-order-main.js

## 示例数据

```ts
export const orderInput = {
  order: { number: 'SO-2026-001', customer: '示例客户' },
  items: Array.from({ length: 45 }, (_, index) => ({
    name: `商品 ${index + 1}`,
    quantity: 2,
    amount: (index + 1) * 10,
  })),
}
```

## 关键 API 讲解

| API | 用途 |
| --- | --- |
| `template.create / apply` | 公司抬头与页码跨页共用，渲染在内容层之下 |
| `bindings: { rows: 'items' }` | 表格结构化绑定数组 |
| `pagination.crossPage + repeatHeader` | 45 行自动分页且延续页带表头 |
| `summary.scope: 'lastPage'` | 末页全量合计（`'eachPage'` 为每页小计） |
| `followBlock.create` | 签字区始终跟随表格末尾，`gap: 5` mm |
| `repeatGroup.create({ direction: 'grid' })` | 标签页 3 列平铺 |

## 要点

- `renderOrder()` 演示「构建 → 取文档快照 → 重开实例装载 → 输出」的完整生命周期，对应业务上「设计态」与「运行态」分离。
- `initialDocument` 装载已有文档时实例不重复构建模板。
- 合计行对金额列求和（列索引 `'2'`），首列改为固定文本「合计」——`columns` 键为列索引字符串。
