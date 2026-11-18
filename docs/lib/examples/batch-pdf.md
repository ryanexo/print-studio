# PDF 批量导出

物流场景：同一份快递面单模板对多条收件数据逐份生成独立 PDF 文件。

<PlaygroundEmbed example="batch-pdf" title="PDF 批量导出与 HTML 预览" :height="760" />

## 完整代码

将以下代码分别粘贴到 Playground 对应文件中。预览显示首份快递面单。「导出 PDF」下载当前面单；「生成并下载 PDF」为每位收件人生成并下载一份独立的 PDF。

`shipping-label.ts`：

<<< ./snippets/shipping-label.ts

`batch-pdf.ts`：

<<< ./snippets/batch-pdf.ts

`main.js`：

<<< ./snippets/batch-pdf-main.js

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
