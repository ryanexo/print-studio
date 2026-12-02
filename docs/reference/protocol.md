# 打印协议 Print Protocol

`@printstack/protocol` 是传输无关的双向通信基础设施：管理连接、会话、请求关联、消息校验和有界通信资源。打印机、任务队列、历史和持久化等业务状态全部由宿主实现。

桌面客户端与网页 SDK 之间的打印通道就构建在该协议上：[Bridge](./bridge) 提供打印与配对契约和会话策略，协议负责传输、握手协商与请求分派。

## 什么场景使用

- 自建打印宿主：不想使用桌面客户端，或要在服务端实现自己的打印能力。
- 为业务扩展新的双向 RPC 能力：在打印之外定义自己的方法与事件。
- 只是网页提交打印任务时**不需要**直接使用本包——`@printstack/bridge` 已把它封装为打印 SDK。
- 协议只支持线上版本 `1`；消息为 JSON 文本：请求 `{id, method, params}`，响应 `{id, ok, result}` 或 `{id, ok, error}`，事件 `{event, params}`，另有 `ctl` 控制帧（`ping`、`pong`、`cancel-req`）。请求 ID 在连接内不得重复。

## 安装与入口

```bash
pnpm add @printstack/protocol
```

以下入口均提供 ESM 和 CommonJS。

| 入口 | 内容 |
| --- | --- |
| `@printstack/protocol` | 扩展契约、`Client`、`Server`、浏览器 WebSocket 传输与进程内回环 |
| `@printstack/protocol/node` | Node WebSocket 接入（基于 HTTP(S) 升级） |

不使用构建工具时，可部署包中的 `dist/browser/protocol.es.js` 或 `dist/browser/protocol.iife.js`。两者提供根入口 API；IIFE 通过 `window.PrintProtocol` 访问，Node 入口不包含在浏览器产物中。

## 快速开始

宿主注册扩展并提供能力：

```ts
import { Server } from '@printstack/protocol'
import { createWebSocketServer } from '@printstack/protocol/node'
import { demoContract } from './demo-contract.js'

const server = new Server({
  authenticate: (credentials, context) =>
    host.authenticate(credentials, context),
})
server.registerExtension(demoContract, {
  'demo.echo': (params) => params,
})
createWebSocketServer(server, {
  port: 8722,
  allowedOrigins: ['https://app.example.com'],
})
```

客户端注册相同契约并调用宿主能力：

```ts
import { Client, createWebSocketOpener } from '@printstack/protocol'
import { demoContract } from './demo-contract.js'

const client = new Client({
  open: createWebSocketOpener('ws://127.0.0.1:8722/print'),
  extensions: [demoContract],
  credentials: () => host.getCredentials(),
  autoReconnect: true,
})
await client.connect()
const result = await client.request('demo.echo', { text: 'hello' })
```

装配顺序固定：构造服务 → 注册扩展与处理器 → 经适配器监听，或用 `server.acceptConnection(transport)` 接入自定义传输；客户端则提供 `open`、契约与凭据后 `connect()`。

## 扩展新功能

所有业务能力都以**扩展契约**（`ExtensionContract`）定义，两端注册相同契约后在握手中按版本协商：

```ts
import type { ExtensionContract } from '@printstack/protocol'

import { identityDecoder, jsonPayload } from '@printstack/protocol'

export const demoContract = {
  id: 'demo',
  version: 1,
  methods: {
    'demo.echo': {
      access: 'authenticated',
      params: jsonPayload(identityDecoder),
      result: jsonPayload(identityDecoder),
    },
  },
  events: {},
} satisfies ExtensionContract
```

约定与限制：

| 规则 | 值 |
| --- | --- |
| 扩展 `id`（命名空间） | `^[a-z][a-z0-9-]{0,63}$`；保留 `handshake`、`protocol`、`session` |
| 方法 / 事件命名 | 必须以 `id.` 为前缀，最长 128 字符，小写字母开头 |
| 单扩展方法 / 事件 | 各最多 256 个 |
| 单运行时扩展数 | 最多 64 个，方法与事件合计 256 个 |
| 版本协商 | 双方 `version` 一致才协商成功；核心命名空间保留，未知能力不分派 |

- **访问级别**：`authenticated` 要求会话已完成认证（未认证调用返回 `AUTHENTICATION_REQUIRED`）；`negotiated` 只需握手中协商成功，适合配对、登录这类认证前方法。
- **负载编解码**：`params` / `result` 是 `PayloadCodec`——发送端调用 `encode`，接收端对线上值调用 `decode`。线上与运行时形状相同时用 `jsonPayload(validate)`；需要转换形状时分别声明两端操作。契约与编解码器在注册时冻结快照。
- **注册时机**：服务端通过 `registerExtension(contract, handlers)` 同时绑定处理器；接受连接后不能再注册。客户端在构造时传入 `extensions`。
- **事件**：处理器内用 `context.emit(event, params)` 向当前会话推送；自定义接入用 `ConnectionHandle.emit`。客户端用 `client.onEvent(event, listener)` 订阅。事件不持久化，断线期间可能丢失。
- **协商结果**：`client.extensionVersions` 返回协商成功的扩展版本；`client.supportedMembers` 只包含双方都声明的方法与事件，不代表已获授权。

## 装配参数

### 客户端 `ClientOptions`

| 参数 | 默认值 | 说明 |
| --- | --- | --- |
| `open` | 必填 | 传输打开器；每次建连调用一次，须响应中止信号。 |
| `extensions` | — | 本端注册的扩展契约；服务端须注册相同契约。 |
| `credentials` | — | 凭据提供函数；握手成功后自动认证。 |
| `prepareSession` | — | 握手后、就绪前准备会话；可按协商结果决定是否认证。与 `credentials` 同时配置时先处理 `credentials`。 |
| `autoReconnect` | `false` | 断线自动重连；只恢复会话，不重发业务请求。 |
| `connectTimeoutMs` | `10000` | 打开传输、握手与准备会话的总超时；超时以本地 `REQUEST_TIMEOUT` 失败。 |
| `requestTimeoutMs` | `15000` | 请求默认超时，可被 `request` 的 `timeoutMs` 覆盖。 |
| `reconnectDelayMs` | `1000` | 重连初始延迟，按失败次数指数退避。 |
| `maxReconnectDelayMs` | `30000` | 退避上限；连接就绪后重置。 |
| `maxMessageBytes` | `5242880`（5 MiB） | 本地单条消息字节上限；握手后与对端取较小值。 |
| `maxSendBufferBytes` | `10485760`（10 MiB） | 本地发送缓冲上限；超限关闭连接。 |
| `queueCapacity` / `queueTimeoutMs` | `128` / `5000` 毫秒 | 本地发送窗口排队容量与排队超时；满载或超时请求本地失败。 |
| `diagnostics` / `timers` | — | 本地诊断输出；测试可注入虚拟时间。 |

### 服务端 `ServerOptions` 与默认预算

提供 `authenticate` 时，宿主钩子负责认证。若不提供，必须显式设置 `allowUnauthenticated: true`（绑定共享 `local` 主体）。`onAuthenticatedConnectionCountChanged` 在已认证连接数变化后接收当前数量，回调异常由诊断回调报告，不中断连接。`limits` 可按字段覆盖以下默认值：

| 限制 | 默认值 | 说明 |
| --- | --- | --- |
| `maxConnections` | `100` | 同时接入的连接数。 |
| `maxGlobalInFlightRequests` | `256` | 全部连接合计的在途请求，含核心方法。 |
| `maxInFlightRequests` | `32` | 单连接在途请求，含握手与认证。 |
| `maxMethodInFlightRequests` | `16` | 单方法同时在途请求数；满时该方法返回 `SERVER_BUSY`。 |
| `maxMessageBytes` | `5242880`（5 MiB） | 单条消息字节数，超出按协议违规处理。 |
| `maxSendBufferBytes` | `10485760`（10 MiB） | 单连接发送缓冲；超限关闭连接。 |

### Node 适配器 `WebSocketServerOptions`

| 参数 | 默认值 | 说明 |
| --- | --- | --- |
| `port` / `host` | `—` / `127.0.0.1` | 监听端口与地址；提供 `httpServer` 时忽略端口。 |
| `httpServer` | — | 复用已有 HTTP(S) server。 |
| `path` | `/print` | WebSocket 升级路径。 |
| `allowedOrigins` | 空白名单即全部拒绝 | 来源白名单或判定函数；判定函数抛错时拒绝升级。 |
| `allowNoOrigin` | `false` | 是否允许缺少 Origin 的非浏览器客户端。 |
| `authority` | — | 精确匹配升级请求的 `Host` 头。 |
| `diagnostics` | — | 诊断输出。 |

返回句柄提供 `close()`、`connectionCount` 和底层 `httpServer`；WebSocket `maxPayload` 与 `maxMessageBytes` 一致。

## 通信语义（配合事项）

- **认证**：客户端可用 `authenticate(credentials)` 显式认证或提供 `credentials` 建连时认证；宿主钩子校验凭据并返回 `Principal`，抛出异常即认证失败。同一连接重复认证返回 `ALREADY_AUTHENTICATED`。
- **超时与重试**：请求超时、取消或断线**不代表宿主未执行**。宿主可用 `ProtocolError` 的 `retryable` 与 `retryAfterMs` 传递重试建议；不要在未知结果时盲目重试业务操作。
- **重连**：`autoReconnect` 只重新握手和认证，不重放业务请求；需要恢复业务状态时由调用方按幂等键等机制自行处理。
- **来源与传输安全**：Node 适配器默认拒绝所有未列出的来源（含缺失 Origin）；Origin 不替代认证。跨网络部署的 TLS 由宿主配置。宿主撤销授权后可调用 `server.disconnectPrincipal(id)` 断开该主体的全部会话。
- **发送预算**：两端各自执行发送缓冲预算；自定义 `TextTransport` 必须同步实现 `bufferedBytes()`，同步直连返回 `0`。
- **容量**：方法容量满时仅该方法返回 `SERVER_BUSY`；全局容量满时所有扩展方法返回 `SERVER_BUSY`，握手和认证仍可进行。取消或断线会触发处理器 `AbortSignal`；宿主忽略中止时处理器仍占用预算直到结束。

## API 索引

| 分组 | 导出 |
| --- | --- |
| 运行时 | `Client`、`Server`、`ClientError`（本地错误）、`ProtocolError`（线上错误，可携带 `retryAfterMs` / `retryable`） |
| 传输适配 | `createWebSocketOpener`（浏览器）、`createWebSocketServer`（Node）、`createLoopbackPair`（进程内同步直连） |
| 契约与编解码 | `ExtensionContract`、`MethodContract`、`EventContract`、`MemberAccess`、`PayloadCodec`、`jsonPayload`、`identityDecoder`、`validateExtensionContract` |
| 信封解析 | `classifyFrame`、`parseRequest`、`parseResponse`、`parseEvent`、`parseControl` |
| 版本与限制 | `PROTOCOL_VERSION`、`SUPPORTED_PROTOCOL_VERSIONS`、`DEFAULT_SERVER_LIMITS`、`decodeHandshakeLimits` |
| 客户端 | `connect`、`authenticate`、`request`、`onEvent`、`subscribeState`、`close`，状态 `idle/connecting/ready/reconnecting/closed`，协商结果 `extensionVersions`、`supportedMembers` |
| 服务端 | `registerExtension`、`acceptConnection`（返回 `ConnectionHandle`：`session` 快照、`emit`、`close`）、`disconnectPrincipal` |
| 传输与服务类型 | `TextTransport`、`TransportOpener`、`TransportCloseReason`、`HandlerContext`、`Principal`、`SessionInfo`、`ExtensionHandlers`、`Authenticate` |

## 深入阅读

仓库内完整规范：`packages/protocol/docs/protocol.md`（消息、协商、认证、事件与错误）与 `packages/protocol/docs/runtime.md`（装配、超时、资源预算与安全边界）；SDK 层封装见[Bridge 打印桥接](./bridge)。
