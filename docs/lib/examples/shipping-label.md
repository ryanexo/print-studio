# 快递面单

热敏面单场景：100×150mm 竖版，收件区、内件摘要、运单条形码与二维码。是「每条数据一页」批量打印的基础模板。

<PlaygroundEmbed example="shipping-label" title="快递面单设计器" description="用示例数据查看收件信息、运单条形码和二维码。" :height="760" />

## 完整代码

<<< ./snippets/shipping-label.ts

## 示例数据

```ts
{
  order: { trackingNo: 'SF102600118' },
  customer: { name: '张女士', phone: '13800000000', address: '上海市浦东新区世纪大道 100 号' },
  items: [{ name: '热敏纸 80mm', quantity: 2 }],
}
```

## 关键 API 讲解

| API                                   | 用途                                 |
| ------------------------------------- | ------------------------------------ |
| `createDesigner({ initialDocument })` | 以预构建文档开局，模板与输出实例分离 |
| `items[0].name` 索引路径              | 表达式支持数组索引取值               |
| `qrcode` + `barcode` 双码             | 同一运单号两种码制，适配不同扫码设备 |

## 要点

- 面单模板由 `createShippingLabelDocument()` 独立构建并返回 JSON——可存服务端，输出时 `initialDocument` 或 `document.loadJson` 装载。
- 批量导出见 [PDF 批量导出](./batch-pdf)：同一模板循环 `toPDF()` 逐份生成。
- 地址行 `autoHeight: true` 长地址自动换行撑高。
