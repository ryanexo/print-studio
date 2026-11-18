# PDF 批量导出

物流场景：同一份快递面单模板对多条收件数据逐份生成独立 PDF 文件。

<PlaygroundEmbed example="batch-pdf" title="PDF 批量导出设计器" description="编辑面单后，点击「生成 2 份面单 PDF」，再分别下载。" :height="760" />

## 完整代码

默认复用[快递面单](./shipping-label)模板，也可传入当前编辑的文档。

<<< ./snippets/batch-pdf.ts

## 示例数据

```ts
const recipients = [
  {
    name: '张女士',
    phone: '13800000000',
    address: '上海市浦东新区世纪大道 100 号',
    trackingNo: 'SF102600118',
  },
  {
    name: '李先生',
    phone: '13900000000',
    address: '杭州市西湖区文一西路 96 号',
    trackingNo: 'SF102600119',
  },
  // …
]
```

## 关键 API 讲解

| API | 用途 |
| --- | --- |
| `studio.toPDF(input)` | 每条数据一份独立 `PdfResult { blob, warnings, execution }` |
| `URL.createObjectURL(blob)` | 宿主侧触发保存 |

## 批量打印 vs 批量导出

```ts
// 批量打印：每次调用独立调起一个打印对话框
for (const recipient of recipients) {
  await studio.print({
    order: { trackingNo: recipient.trackingNo },
    customer: recipient,
    items: shippingLabelInput.items,
  })
}

// 批量导出：逐份独立 PDF（本案例）
const results = await exportShippingLabelsBatch(recipients)
downloadBlobs(results)
```

## 要点

- 复用同一 `studio` 实例即可，模板只构建一次；流程结束在 `finally` 中 `dispose()`。
- 每份 PDF 独立分页；需要一份多页 PDF（每收件人一页）时改用循环区块 `direction: 'page'`。
- `warnings` 逐份检查，资源失败不中断批次。
- 挂载设计器时，内置导出对话框支持暂停 / 恢复 / 取消。
