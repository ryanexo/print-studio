# 二维码与条形码批量打印

资产管理场景：每枚标签**二维码 + 条形码双码同排**，2 列网格平铺，16 条数据跨页自动分页。

<PlaygroundEmbed example="batch-codes" title="二维码与条形码批量打印设计器" description="打开「文件 → 打印预览」，查看 16 枚双码标签的两列排布与自动分页。" :height="760" />

## 完整代码

<<< ./snippets/batch-codes.ts

## 示例数据

```ts
{
  assets: Array.from({ length: 16 }, (_, i) => ({
    name: `资产 ${String(i + 1).padStart(3, '0')}`,
    assetNo: `ZC2026${String(i + 1).padStart(4, '0')}`,
    qrPayload: `https://ams.example.com/asset/ZC2026${String(i + 1).padStart(4, '0')}`,
  })),
}
```

## 关键 API 讲解

| API | 用途 |
| --- | --- |
| <span v-pre>`qrcode({ value: '{{ qrPayload }}', level: 'M' })`</span> | 内容为 URL 的二维码；`level` L/M/Q/H |
| <span v-pre>`barcode({ value: '{{ assetNo }}' })`</span> | 资产编号条形码，`displayValue: false` |
| `repeatGroup grid columns: 2` | 每行 2 枚、`gapX/gapY: 4` mm |

## 要点

- 二维码承载 URL（手机扫码直达资产页），条形码承载编号（扫码枪录入）——同一数据两种载体。
- `level: 'M'` 在密度与容错间平衡；标签有遮挡风险时用 `'H'`。
- 16 条 2 列 = 8 行，单页放不下时自动追加页面，无需人工分页。

## 批量打印

```ts
// 一次打印整份（含所有页）
await studio.print(batchCodesInput)

// 或批量导出 PDF，见下一案例
```
