# 桌面打印连接

使用 `@printstack/bridge` 连接桌面端。建议在页面或应用初始化时创建一个可复用的 client，在第一次打印前完成连接和授权；之后 SDK 自动使用当前网页来源保存的凭据。默认地址为 `ws://127.0.0.1:17890/v1`。

网页 SDK 和桌面端使用 `print` 版本 1 打印扩展及 `pairing` 版本 1 授权扩展，须同步升级。

先按照 [Bridge 接入示例](./bridge#完整接入示例) 创建 `print-client.ts` 并注册配对中间件。使用设计器时，可以将同一个 client 交给插件；以下假设已创建 `studio`、加载模板并准备好 `input`：

```ts
import { createPrintPlugin } from '@printstack/bridge/studio'
import { client } from './print-client'

await studio.plugins.use(createPrintPlugin({ client }))
await client.connect()
const job = await studio.print(input, { target: 'desktop' })
const result = await client.jobs.wait(job.id)
```

直接调用 `client.print({ document, input })` 可在无设计器的页面提交模板。也可通过 `client.printHTML(html)` 和 `client.printPDF(blob)` 提交直接内容。业务方法会按需连接并使用同一个中间件；显式调用 `connect()` 可以在提交前先完成配对。页面或组件卸载时调用 `client.dispose()`。

需要在授权前检查服务时，可调用 `client.test()`；它使用独立临时连接检查协议和打印扩展，不触发授权，结束后自动断开。

`studio.print()` 和 `jobs.wait()` 的错误由业务页面处理；可用 `client.on('state.changed', listener)` 更新连接状态。完整的连接、配对、参数、任务状态和错误处理说明见 [Bridge 打印桥接](./bridge)。

网页手动重试结果未知的提交时，只有在同一授权主体仍有效且业务确认可以安全重试时，才向 `print()` 传入原始请求及相同的 `idempotencyKey`。队列已接收的提交会返回同一任务；重新配对产生的新授权主体不会与旧主体共享幂等记录。设备提交结果可通过 `client.jobs.wait(job.id)` 获取。
