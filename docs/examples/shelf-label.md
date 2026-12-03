# 仓库货架标签

仓储库位管理场景：100 × 150 mm 热敏标签纸，顶部展示区位与货架编号，下方使用 `vertical` 循环区块逐条排布品名、库位号与 CODE128 条形码。

## 在线演示

<CodeDemo source-preview id="shelf-label" title="仓库货架标签（100×150mm 纵向循环）" :height="720" />

## 示例输入数据

```ts
interface ShelfItem {
  name: string
  location: string
  code: string
}

const shelfLabelInput: { zone: string; shelf: string; items: ShelfItem[] } = {
  zone: 'A',
  shelf: '03-2',
  items: [
    { name: '热敏纸 80mm', location: 'A-03-2-01', code: 'A03202600118' },
    { name: '碳带', location: 'A-03-2-02', code: 'A03202600119' },
  ],
}
```

## 关键实现讲解

| API / 配置 | 用途 |
| --- | --- |
| `page.update({ width: 100, height: 150 })` | 自定义毫米纸张尺寸，直接匹配热敏标签打印机 |
| `repeatGroup.create({ direction: 'vertical' })` | 逐条纵向列表排布，超出页高自动分页 |
| `line` 元素 + `points` | 点驱动水平分隔线，由两端页面坐标定义几何 |
| 顶层 <span v-pre>`{{ zone }}` / `{{ shelf }}`</span> | 循环区块之外的元素绑定 `input` 顶层字段 |

## 注意事项

- 区位标题置于循环区块外部，每页只渲染一次；`items` 内成员按数组长度展开。
- 仓库手持终端远距离扫码时，建议增大条形码高度并将静区 `margin` 调大至 `1 mm` 以上。
