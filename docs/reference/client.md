# 桌面打印连接

使用 `@printstack/bridge` 连接桌面端。第一次提交前会在桌面弹出授权确认。之后 SDK 自动使用当前网页来源保存的凭据。默认地址为 `ws://127.0.0.1:17890/v2`。

网页 SDK 和桌面端都须支持 `client` 版本 3 打印扩展；从 `@printstack/print-client` 迁移时请同时更新两端。

```ts
import { createPrintClient } from '@printstack/bridge'
import { createPrintPlugin } from '@printstack/bridge/studio'

const client = createPrintClient()
await studio.plugins.use(createPrintPlugin({ client }))
const job = await studio.print(input, { target: 'desktop' })
const result = await client.jobs.wait(job.id)
```

直接调用 `client.print({ document, input })` 可在无设计器的页面提交模板。也可通过 `client.printHTML(html)` 和 `client.printPDF(blob)` 提交直接内容。页面卸载时调用 `client.dispose()`。

网页手动重试结果未知的提交时，向 `print()` 传入原始请求及相同的 `idempotencyKey`。队列已接收的提交会返回同一任务。设备提交结果可通过 `client.jobs.wait(job.id)` 获取。
