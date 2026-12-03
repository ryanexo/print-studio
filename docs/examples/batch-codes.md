# 二维码与条形码批量打印

资产盘点场景：每枚资产标签同时排布**二维码（手机扫码直达资产页）**与**条形码（扫码枪快速录入）**，按 2 列网格平铺，16 条数据自动跨页分页。

## 在线演示

<CodeDemo source-preview id="batch-codes" title="资产标签双码 2 列网格批量打印" :height="720" />

## 示例输入数据

```ts
interface AssetLabelItem {
  name: string
  assetNo: string
  qrPayload: string
}

const batchCodesInput: { assets: AssetLabelItem[] } = {
  assets: Array.from({ length: 16 }, (_, index) => {
    const seq = String(index + 1).padStart(3, '0')
    const assetNo = `ZC2026${String(index + 1).padStart(4, '0')}`
    return {
      name: `资产 ${seq}`,
      assetNo,
      qrPayload: `https://ams.example.com/asset/${assetNo}`,
    }
  }),
}
```

## 关键实现讲解

| API / 配置 | 用途 |
| --- | --- |
| `qrcode`（`value: '{{ qrPayload }}'`, `level: 'M'`） | 承载资产详情 URL，兼顾扫码密度与容错 |
| `barcode`（`value: '{{ assetNo }}'`, `displayValue: false`） | 资产编号一维码，方便工业扫码枪快速录入 |
| `repeatGroup`（`direction: 'grid'`, `columns: 2`） | 每行 2 枚标签，`gapX / gapY: 4` mm，超页自动分页 |

## 整份批量打印示例

```ts
import { createPrinter } from '@printstack/print-studio/printer'
import type { PrintDocument } from '@printstack/print-studio/core'

export async function printAssetLabels(
  template: PrintDocument,
  input: { assets: AssetLabelItem[] },
): Promise<void> {
  const printer = createPrinter()
  try {
    const { warnings } = await printer.print(template, input, {
      timeoutMs: 30000,
    })
    if (warnings.length > 0) {
      console.warn('批量打印告警：', warnings)
    }
  } finally {
    printer.dispose()
  }
}
```

## 注意事项

- 标签存在磨损或遮挡风险时，可将二维码容错等级提高至 `level: 'H'`，并确保二维码物理尺寸不小于 15 mm。
- 16 条数据按 2 列排布共 8 行，超出单页高度时由文档展开管线自动追加分页。
