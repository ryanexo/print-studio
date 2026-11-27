# Print Client

```ts
import { createPrintClient } from '@printstack/print-client'

const client = createPrintClient({ account: '订单工作台' })
const job = await client.print({ document: template, input: data })
const result = await client.jobs.wait(job.id, { timeoutMs: 60_000 })
```

默认连接 `ws://127.0.0.1:17890/v2`。首次 `connect()` 或业务调用会发起桌面审批；桌面可配置为配对码模式，此时连接返回 `PAIRING_CODE_REQUIRED`，需调用 `pair(code)` 携带桌面「连接与配对」生成的一次性配对码完成配对，码错误、过期或尝试超限返回 `PAIRING_INVALID`。凭据按网页来源、服务地址和账号保存在 `localStorage`。可通过 `storage` 传入自定义存储或用 `null` 仅保存在实例内。通过 `state` 和 `subscribe(listener)` 读取状态与订阅后续变化。使用 `disconnect()` 暂时断开，页面卸载时调用 `dispose()`。

- `print()` 接收模板与数据、HTML 或 PDF。也可用 `printHTML(html, options?)` 或 `printPDF(blob, options?)`。默认一份并在桌面等待预览确认。用 `printers.list()` 获取 `printerId`。省略时使用桌面的唯一默认打印机，否则由桌面发起选择。
- `print()` 返回已入队快照。`jobs.get(id)` 查询单条，`jobs.list({ limit, status })` 查询当前授权的任务，`jobs.cancel(id)` 请求取消，`jobs.wait(id, { signal, intervalMs, timeoutMs })` 等待终态。中止等待只停止轮询。`submitted` 表示系统队列已接收。
- 每次提交自动生成 `idempotencyKey`。超时或断线后，使用错误对象上的 `idempotencyKey` 与相同请求恢复结果。重连只恢复会话。同键不同内容返回 `IDEMPOTENCY_CONFLICT`。请用新键发起下一份打印。
- `pair(code)` 在配对码模式下显式配对，可在 `authorization-required` 状态后随时调用；成功后连接进入 `ready`，已就绪时为空操作。
- 默认单条协议消息上限为 5 MiB。打印请求还需预留信封空间，HTML 和 PDF 经 Base64 编码后计入总量。

## Studio 集成

```ts
import { createDesigner } from '@printstack/print-studio'
import { createPrintPlugin } from '@printstack/print-client/studio'

const studio = createDesigner()
await studio.plugins.use(createPrintPlugin({ client }))
await studio.print(data, { target: 'browser' })
const desktopJob = await studio.print(data, {
  target: 'desktop',
  options: { mode: 'silent' },
})
```

可用 `defaultTarget: 'desktop'` 将桌面设为默认目标。显式 `target` 优先。无 UI 时使用 `createPrinter({ printTargets: [createPrintTarget({ client })] })`。桌面目标在桌面渲染模板。卸载插件后目标自动注销，调用方负责释放共享 SDK。

桌面宿主通过 `/contracts` 复用参数和结果校验，使用 `/server` 的 `registerPrintClient` 注册业务处理器。
