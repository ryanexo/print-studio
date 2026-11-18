# 商品标签

零售价签场景：A4 纸 3 列网格平铺，每枚标签含品名、规格、价格与条形码，数据驱动、超页自动分页。

<PlaygroundEmbed example="labels" title="HTML 输出预览" :height="760" />

## 完整代码

将以下代码分别粘贴到 Playground 中的 `product-label.ts` 和 `main.js`，运行即可查看 HTML 输出。

`product-label.ts`：

<<< ./snippets/product-label.ts

`main.js`：

<<< ./snippets/product-label-main.js

## 示例数据

```ts
{
  items: [
    { name: '热敏纸 80mm', spec: '80×60mm', price: 12.5, barcode: '6901234500001' },
    { name: '碳带', spec: '110×300m', price: 28, barcode: '6901234500002' },
    // …共 6 条，3 列平铺为 2 行
  ],
}
```

## 关键 API 讲解

| API | 用途 |
| --- | --- |
| `repeatGroup.create({ direction: 'grid', columns: 3 })` | 每条数据平铺一组成员元素，3 列网格，`gapX/gapY` 控制间距 |
| `positionMode: 'flow'` | 标签整体上移跟随，不留空白 |
| <span v-pre>`{{ name }}`</span> 行字段 | 循环成员内直接使用当前条目字段，`$index` 为序号 |
| `barcode` 元素 | CODE128 码制，`displayValue: false` 隐藏可读文本 |

## 要点

- **单枚标签 = 一组元素**：`elementIds` 收录底框、品名、规格、价格、条形码的元素 ID，循环以组为单位克隆。
- **分页**：A4 纵向每页容纳 6 行 × 3 列 = 18 枚标签，数据超过时自动追加页面，无需计算每页容量。
- **改纸张**：热敏标签把页面改为 `width: 100, height: 150` 并调小标签尺寸与列数。
