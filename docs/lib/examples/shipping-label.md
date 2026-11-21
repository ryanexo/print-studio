# 快递面单

热敏面单场景：100×150mm 竖版，收件区、内件摘要、运单条形码与二维码。是「每条数据一页」批量打印的基础模板。

<PlaygroundEmbed example="shipping-label" title="HTML 输出预览" :height="760" />

## 完整代码

将以下代码分别粘贴到 Playground 中的 `shipping-label.ts` 和 `main.js`，运行即可查看 HTML 输出。

`shipping-label.ts`：

<<< ./snippets/shipping-label.ts

`main.js`：

<<< ./snippets/shipping-label-main.js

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

- 面单模板由 `createShippingLabelDocument()` 独立构建并返回 `PrintDocument` 对象——序列化后可存服务端，输出时经 `initialDocument`（文档对象）或 `document.loadJson`（JSON 字符串）装载。
- 批量导出见 [PDF 批量导出](./batch-pdf)：同一模板循环 `toPDF()` 逐份生成。
- 地址行 `autoHeight: true` 长地址自动换行撑高。
