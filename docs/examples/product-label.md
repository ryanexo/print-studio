# 商品标签

零售价签场景：A4 纵向纸 3 列网格平铺，每枚标签包含品名、规格、价格与 CODE128 条形码，数据驱动克隆、超出页面自动分页。

## 在线演示

<CodeDemo source-preview id="labels" title="商品标签（3 列网格平铺与自动分页）" :height="720" />

## 示例输入数据

```ts
interface ProductLabelItem {
  name: string
  spec: string
  price: number
  barcode: string
}

const productLabelsInput: { items: ProductLabelItem[] } = {
  items: [
    {
      name: '热敏纸 80mm',
      spec: '80×60mm',
      price: 12.5,
      barcode: '6901234500001',
    },
    {
      name: '碳带',
      spec: '110×300m',
      price: 28,
      barcode: '6901234500002',
    },
  ],
}
```

## 关键实现讲解

| API / 配置 | 用途 |
| --- | --- |
| `repeatGroup.create({ direction: 'grid', columns: 3 })` | 每条数据平铺一组成员元素，按 3 列网格排列，通过 `gapX` / `gapY` 控制标签间距 |
| `positionMode: 'flow'` | 后续内容随网格高度上移跟随，不留空白 |
| <span v-pre>`{{ name }}` / `{{ price \| currency:¥:2 }}`</span> | 循环区块成员内直接引用当前项字段，`$index` 为 0 起序号 |
| `barcode` 元素 | `CODE128` 码制，`displayValue: false` 隐藏下方可读文本以节省标签空间 |

## 注意事项

- **单枚标签 = 一组元素**：`elementIds` 需收录底框、品名、规格、价格与条形码的全部元素 ID，循环以组为单位整体克隆。
- **自动分页**：A4 纵向每页容纳 6 行 × 3 列 = 18 枚标签，数据超出时自动追加页面，无需手工计算每页容量。
- **切换热敏纸**：改用热敏标签纸时，将页面尺寸更新为 `width: 100, height: 150` 并相应调小标签尺寸与列数。
