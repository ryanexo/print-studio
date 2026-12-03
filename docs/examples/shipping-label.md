# 快递面单

物流热敏面单场景：100 × 150 mm 竖版纸张，包含收件人信息、内件摘要、运单条形码与二维码双码排布，是单据打印与批量面单导出的基础模板。

## 在线演示

<CodeDemo source-preview id="shipping-label" title="快递面单（100×150mm 热敏双码）" :height="720" />

## 示例输入数据

```ts
const shippingLabelInput = {
  order: { trackingNo: 'SF102600118' },
  customer: {
    name: '张女士',
    phone: '13800000000',
    address: '上海市浦东新区世纪大道 100 号',
  },
  items: [{ name: '热敏纸 80mm', quantity: 2 }],
}
```

## 关键实现讲解

| API / 配置 | 用途 |
| --- | --- |
| `createDesigner({ initialDocument })` | 以独立构建好的 `PrintDocument` 初始化实例，分离模板构建与输出 |
| <span v-pre>`{{ items[0].name }}`</span> | 绑定表达式直接支持数组下标索引取值 |
| `qrcode` + `barcode` 双码 | 同一运单号生成二维码与一维条码，同时适配手机与扫码枪 |

## 注意事项

- 面单模板文档序列化为 JSON 存至服务端后，运行态页面建议直接使用 [纯输出运行时](/output/headless-printer) 加载输出。
- 收件地址文本开启 `autoHeight: true`，确保长地址自动换行不截断。
- 对多条收件数据逐份生成独立 PDF 请参考 [PDF 批量导出](./batch-pdf)。
