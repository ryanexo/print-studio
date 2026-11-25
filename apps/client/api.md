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

`options.url` 指定地址；`options.storage` 可提供 `Storage`，默认使用网页当前来源的 `localStorage`；`autoReconnect: false` 关闭断线后的自动重连。`options.timing` 可覆盖本地连接、普通请求和配对超时，以及心跳、重连间隔和退避上限。`connect()` 发现服务并尝试恢复凭据；`getStatus()` 读取 `state`、`url`、`lastHeartbeat`、`lastError`、`lastClose` 和最近取得的 `limits`，断开时 `limits` 为 `null`。`lastClose` 是最近一次连接终止的原因，包含类别和对端或传输给出的说明，没有时为 `null`。`subscribe(listener)` 立即回调并订阅变化，返回取消函数。状态为 `disconnected`、`connecting`、`pairing-required` 或 `connected`。打开内置界面或安装插件时会自动连接，手动展示状态时调用 `connect()`。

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
  template,
  input: printData,
})
await printers.find(/microsoft.*pdf/i)?.submit({ template, input: printData })
const latest = await client.getJob(job.id)
await client.ping()
client.dispose()
```

`listPrinters()` 返回 `Printers` 数组，支持正则或谓词 `find()`、`default()`、`index(index)`、`at(index)` 和普通数组操作。`Printer.submit()` 与 `client.submit()` 接受 `template`、`input` 和可选的 `copies`；份数默认 1。`client.submit()` 使用系统默认打印机，没有默认打印机或无法读取默认项时在桌面端选择。选择仅用于本次提交，取消或等待超过 120 秒时返回相应错误。

`pair(code, account?)` 建立信任并返回 `{ trustId, persisted }`。`persisted` 表示凭据已写入存储。`account` 仅供客户端确认时显示，不能包含控制字符、行段分隔符或双向控制符。`reconnect()` 立即重连。`getRemoteStatus()` 查询已认证客户端的名称、应用版本、协议版本、实际限制和服务端最近心跳。仅需无界面通信时也可从同一入口使用 `createDesktopClient()`。Print Studio 在发送前按 `limits` 校验消息大小，超限时本地返回 `DesktopClientError`，连接保持；同时发出的请求超过 `limits.maxInFlightRequests` 时自动排队。SDK 在提交后等待响应时发生超时或断线，会复用桌面签发的令牌自动重试一次；`autoReconnect: false` 时断线不会触发自动重连。若重试失败或服务重启，结果可能未知；再次调用 `submit()` 可能重复打印，需先在桌面端核查任务。

## WebSocket 协议 v4

连接 `ws://127.0.0.1:17890/v1` 或配置的 `wss://地址:端口/v1`。`/v1` 是发现路径，协议版本由 `hello` 的 `protocol` 字段确认。WebSocket 升级要求合法 `Origin`：HTTPS 来源或 HTTP 本机回环来源；若客户端设置白名单，还须匹配白名单。服务检查 `Host` 与配置的地址和端口一致。仅使用 JSON 文本帧。服务端和打印队列的限制均可在初始化时配置，默认值见 [Print Protocol](../../packages/print-protocol/README.md)。单条传入 WebSocket 消息默认上限为 5 MiB；队列对序列化后的 `PrintRequest` 另执行默认 5 MiB 上限，本地 IPC 和网页提交均适用。队列使用同一 JSON 表示持久化、执行和比较请求。网页消息包含信封，实际可提交的请求还受消息上限约束。

请求和响应通过 `id` 关联：

```json
{"id":"1","method":"hello","params":{"protocol":4}}
{"id":"1","ok":true,"result":{"name":"Print Studio","protocol":4,"version":"0.1.0","limits":{"maxConnections":100,"maxInFlightRequests":32,"maxMessageBytes":5242880,"maxPairingAttempts":5,"print":{"maxCopies":100,"maxJobBytes":5242880,"maxJobs":500,"maxPages":500}}}}
```

失败响应为 `{"id":"1","ok":false,"error":{"code":"AUTHENTICATION_REQUIRED","message":"Authentication required"}}`。每条连接先完成 `hello`，首次用 `pair` 建立信任，后续用 `authenticate` 自动认证。打印机和任务方法仅对已认证连接开放。

桌面客户端和 Print Studio 均使用 v4 协议，协议版本不一致时握手失败。沿用原连接地址和网页来源时可以继续使用已保存的配对凭据。`limits` 中的 `maxConnections` 和 `maxMessageBytes` 适用于整个服务，`maxInFlightRequests` 作用于单条连接，`maxPairingAttempts` 按网页来源计数；`print` 由宿主提供，可能缺省。消息过大时连接会关闭，调用结果可能未知；单条连接的在途请求超过上限时，新请求返回 `SERVER_BUSY`，连接保持。

| 方法 | params | result | 认证 |
| --- | --- | --- | --- |
| `hello` | `{ "protocol": 4 }` | 客户端名称、协议、版本与实际限制 | 否 |
| `pair` | `{ "code": "六位码", "account": "显示名称" }` | `{ "token": "凭据", "trustId": "信任 ID" }` | 否；须客户端确认 |
| `authenticate` | `{ "token": "凭据" }` | `{ "trustId": "信任 ID" }` | 否 |
| `ping` | `{}` | `{ "time": 毫秒时间戳 }` | 是 |
| `status` | `{}` | `name`、`protocol`、`version`、`limits`、`lastHeartbeat` | 是 |
| `printers.list` | `{}` | 打印机数组：`name`、`displayName`、`description`、`isDefault` | 是 |
| `printers.select` | `{}` | 桌面用户选中的打印机信息 | 是 |
| `jobs.reserve` | `{}` | `{ "token": "提交令牌" }` | 是 |
| `jobs.submit` | `{ "request": PrintPayload, "token": "提交令牌" }` | `PrintJob` 快照 | 是 |
| `jobs.get` | `{ "id": "任务 ID" }` | 当前 `PrintJob` 快照 | 是 |

`PrintPayload` 包含 `copies`（正整数）、`document`（至少含一个页面对象的 Print Studio 文档）、`input`（数据对象）、`printerName`（`printers.list` 返回的系统队列名）。份数和页面数受 `limits.print` 约束。`PrintJob` 包含 `id`、`source`、`printerName`、`status`、`sequence`、`createdAt`、`updatedAt`、`warnings` 和可选 `error`，不包含打印内容。查询受信任记录隔离；快照只表示客户端及系统队列提交阶段，`canceled` 表示系统报告任务已取消。

提交令牌由桌面端随机签发并绑定当前信任记录，SDK 内部管理；应当保密。令牌有效期为 120 秒，服务重启或撤销信任时失效。首次使用令牌的请求决定提交内容，后续使用同一令牌共享首次结果，包括宿主返回的错误。每条信任记录最多保留 1024 个有效令牌，服务总计最多 4096 个，达到上限返回 `SERVER_BUSY`。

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
| `PRINTER_SELECTION_CANCELLED` | 桌面用户取消选择打印机 |
| `PRINTER_SELECTION_EXPIRED` | 打印机选择超过 120 秒 |
| `PRINTER_SELECTION_UNAVAILABLE` | 宿主未提供打印机选择界面 |
| `JOB_NOT_FOUND` | 当前信任关系下找不到该任务 |
| `QUEUE_FULL` | 桌面打印队列已满 |
| `SERVER_BUSY` | 当前连接在途请求或有效提交令牌达到上限，可稍后重试 |
| `INTERNAL_ERROR` | 服务端处理失败，详情见桌面诊断日志 |

Print Studio 用 `DesktopClientResponseError.code` 暴露响应错误码。协议格式、双端校验与 SDK 入口见 [Print Protocol](../../packages/print-protocol/README.md)。
