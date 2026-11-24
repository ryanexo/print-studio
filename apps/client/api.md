# 桌面打印连接 API

## 平台接入

网页端通过 `@printstack/print-studio/client` 接入。连接能力可脱离设计器使用，也可通过插件在设计器中显示「打印连接」面板。

```ts
import { createDesigner } from '@printstack/print-studio'
import { createPrintConnection } from '@printstack/print-studio/client'

const designer = createDesigner()
const connection = createPrintConnection({
  // 默认为 ws://127.0.0.1:17890/v1；须与客户端配置一致。
  url: 'ws://127.0.0.1:17890/v1',
})
designer.use(connection.plugin)
const el = document.querySelector<HTMLElement>('#designer')
if (!el) {
  throw new Error('Missing designer container')
}
await designer.mount({ el })

const unsubscribe = connection.subscribe((status) => {
  console.log(status.state, status.lastHeartbeat)
})
// 页面关闭时调用 unsubscribe()、designer.dispose() 和 connection.dispose()。
```

`connection.open()` 打开独立连接状态与配对弹窗，`connection.open({ container })` 将相同界面嵌入指定 HTML 元素。调用返回句柄的 `close()` 仅关闭对应界面；同一实例的多个界面、设计器插件及状态订阅共享连接。`connection.dispose()` 关闭该实例的所有界面、连接及订阅；设计器插件卸载只关闭插件打开的界面，连接由创建者销毁。

`options.url` 指定地址；`options.storage` 可提供 `Storage`，默认使用网页当前来源的 `localStorage`；`autoReconnect: false` 关闭断线后的三秒自动重连。`options.timing` 可覆盖本地连接、普通请求和配对超时，以及心跳、重连间隔。`connect()` 发现服务并尝试恢复凭据；`getStatus()` 读取 `state`、`url`、`lastHeartbeat`、`lastError` 和最近取得的 `limits`，断开时 `limits` 为 `null`。`subscribe(listener)` 立即回调并订阅变化，返回取消函数。状态为 `disconnected`、`connecting`、`pairing-required` 或 `connected`。打开内置界面或安装插件时会自动连接，手动展示状态时调用 `connect()`。

```ts
import { createPrintConnection } from '@printstack/print-studio/client'

const client = createPrintConnection()
await client.connect()
if (client.getStatus().state === 'pairing-required') {
  // code 由用户输入；客户端确认来源后完成配对。
  await client.pair(code, '账号显示名称')
}
const printers = await client.listPrinters()
const job = await client.submit({
  copies: 1,
  document: template,
  idempotencyKey: businessRequestId,
  input: printData,
  printerName: printers[0].name,
})
const latest = await client.getJob(job.id)
await client.ping()
client.dispose()
```

`pair(code, account?)` 建立信任并返回 `{ trustId, persisted }`。`persisted` 表示凭据已写入存储。`account` 仅供客户端确认时显示。`reconnect()` 立即重连。`getRemoteStatus()` 查询已认证客户端的名称、应用版本、协议版本、实际限制和服务端最近心跳。仅需无界面通信时也可从同一入口使用 `createDesktopClient()`。任务提交结果可能因断线而未知；应以同一 `idempotencyKey` 和相同的请求重试，JSON 对象属性顺序不影响去重。去重范围为单条信任记录，删除终态任务或重新配对后不再保留该去重关系。

## WebSocket 协议 v1

连接 `ws://127.0.0.1:17890/v1` 或配置的 `wss://地址:端口/v1`。`/v1` 是发现路径，协议版本由 `hello` 的 `protocol` 字段确认。WebSocket 升级要求合法 `Origin`：HTTPS 来源或 HTTP 本机回环来源；若客户端设置白名单，还须匹配白名单。服务检查 `Host` 与配置的地址和端口一致。仅使用 JSON 文本帧。服务端和打印队列的限制均可在初始化时配置，默认值见 [Print Protocol](../../packages/print-protocol/README.md)。单条传入 WebSocket 消息默认上限为 5 MiB；队列对序列化后的 `PrintRequest` 另执行默认 5 MiB 上限，本地 IPC 和网页提交均适用。队列使用同一 JSON 表示持久化、执行和比较请求。网页消息包含信封，实际可提交的请求还受消息上限约束。

请求和响应通过 `id` 关联：

```json
{"id":"1","method":"hello","params":{"protocol":1}}
{"id":"1","ok":true,"result":{"name":"Print Studio","protocol":1,"version":"0.1.0","limits":{"maxConnections":100,"maxInFlightRequests":32,"maxMessageBytes":5242880,"maxPairingAttempts":5,"print":{"maxCopies":100,"maxJobBytes":5242880,"maxJobs":500,"maxPages":500}}}}
```

失败响应为 `{"id":"1","ok":false,"error":{"code":"AUTHENTICATION_REQUIRED","message":"Authentication required"}}`。每条连接先完成 `hello`，首次用 `pair` 建立信任，后续用 `authenticate` 自动认证。打印机和任务方法仅对已认证连接开放。

桌面客户端和 Print Studio 均使用 v1 协议，协议版本不一致时握手失败。沿用原连接地址和网页来源时可以继续使用已保存的配对凭据。`limits` 中的连接与消息限制适用于整个服务；`print` 由宿主提供，可能缺省。达到并发请求或消息上限时连接会关闭，调用结果可能未知。

| 方法 | params | result | 认证 |
| --- | --- | --- | --- |
| `hello` | `{ "protocol": 1 }` | 客户端名称、协议、版本与实际限制 | 否 |
| `pair` | `{ "code": "六位码", "account": "显示名称" }` | `{ "token": "凭据", "trustId": "信任 ID" }` | 否；须客户端确认 |
| `authenticate` | `{ "token": "凭据" }` | `{ "trustId": "信任 ID" }` | 否 |
| `ping` | `{}` | `{ "time": 毫秒时间戳 }` | 是 |
| `status` | `{}` | `name`、`protocol`、`version`、`limits`、`lastHeartbeat` | 是 |
| `printers.list` | `{}` | 打印机数组：`name`、`displayName`、`description` | 是 |
| `jobs.submit` | `{ "request": PrintRequest }` | `PrintJob` 快照 | 是 |
| `jobs.get` | `{ "id": "任务 ID" }` | 当前 `PrintJob` 快照 | 是 |

`PrintRequest` 包含 `copies`（正整数）、`document`（至少含一个页面对象的 Print Studio 文档）、`idempotencyKey`（1–128 字符）、`input`（数据对象）、`printerName`（`printers.list` 返回的系统队列名）。份数和页面数受 `limits.print` 约束。`PrintJob` 包含 `id`、`source`、`printerName`、`status`、`sequence`、`createdAt`、`updatedAt`、`warnings` 和可选 `error`，不包含打印内容。查询与去重受信任记录隔离；快照只表示客户端及系统队列提交阶段。

### 错误码

| 错误码 | 含义 |
| --- | --- |
| `INVALID_REQUEST` | 请求信封无效。无有效 ID 或 JSON 无法解析时关闭连接 |
| `METHOD_NOT_FOUND` | 方法未定义 |
| `INVALID_PARAMS` | 参数不符合方法定义 |
| `HANDSHAKE_REQUIRED` | 当前连接尚未完成 `hello` |
| `PROTOCOL_MISMATCH` | 对端协议版本不受支持 |
| `AUTHENTICATION_REQUIRED` | 当前连接尚未认证 |
| `AUTHENTICATION_FAILED` | 凭据对当前网页来源无效 |
| `ALREADY_AUTHENTICATED` | 当前连接已认证或正在等待配对确认 |
| `PAIRING_INVALID` | 配对码不可用，包括错误、超时或已被使用 |
| `PAIRING_EXPIRED` | 桌面确认期间配对请求已失效 |
| `PAIRING_DECLINED` | 桌面用户拒绝配对 |
| `JOB_NOT_FOUND` | 当前信任关系下找不到该任务 |
| `IDEMPOTENCY_CONFLICT` | 同一去重键已用于不同的打印请求 |
| `QUEUE_FULL` | 桌面打印队列已满 |
| `INTERNAL_ERROR` | 服务端处理失败，详情见桌面诊断日志 |

Print Studio 用 `DesktopClientResponseError.code` 暴露响应错误码。协议格式、双端校验与 SDK 入口见 [Print Protocol](../../packages/print-protocol/README.md)。
