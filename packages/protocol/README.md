# Print Protocol v1

传输无关的双向打印通信基础设施，提供连接管理、版本协商、会话认证、强契约 RPC、服务端事件推送与有界资源预算。

[在线文档](https://print-studio-docs.github.io/output/protocol) · [通信协议 API](https://print-studio-docs.github.io/api/protocol)

---

## 定位与职责边界

`@printstack/protocol` 专注于**有界的临时通信状态**（连接、握手、认证会话、在途请求、心跳与缓冲预算），不耦合具体打印业务：

- **本包提供**：帧解析与校验、协议版本与扩展协商、认证流程、请求/响应关联、取消信号传递、服务端事件推送、超时与背压保护。
- **宿主实现**：打印机列表、任务队列、历史记录、幂等语义与持久化。

## 核心特性

- **传输无关**：面向 `TextTransport` 抽象，内置浏览器 WebSocket 打开器、Node `ws` 服务端适配器，以及用于零网络测试的内存回环 `createLoopbackPair()`。
- **强契约扩展机制**：双端共享 `ExtensionContract` 与 `PayloadCodec`，发送端自动 `encode`、接收端自动 `decode`，支持 `'authenticated'` 与 `'negotiated'` 访问分级。
- **有界资源预算**：内置连接数、全局/单连接/单方法在途请求数、单消息字节数、发送缓冲与客户端排队容量上限，防止慢消费者或异常请求耗尽内存。
- **清晰的安全与故障边界**：默认拒绝未允许的 `Origin`；未配置 `authenticate` 时须显式开启 `allowUnauthenticated: true`；自动重连仅恢复会话，绝不静默重放业务请求。
- **多形态产物**：提供 ESM、TypeScript 类型声明及浏览器独立产物（ESM / IIFE），跨端核心零第三方运行时依赖（仅 Node 入口依赖 `ws`）。

## 快速开始

### 安装

```bash
npm install @printstack/protocol
# 或
pnpm add @printstack/protocol
```

npm 包 2.x 仅提供 ESM 入口，不再提供 CommonJS 入口；线上协议仍为 v1。运行环境需支持 WebSocket 与 `AbortSignal`。

### 1. 定义共享扩展契约

服务端与客户端注册同一份 `ExtensionContract`。扩展 `id` 即命名空间，所有方法名与事件名必须以 `${id}.` 为前缀，且不能使用保留名 `handshake`、`protocol`、`session`。

```ts
import { jsonPayload, type ExtensionContract } from '@printstack/protocol'

export interface EchoPayload {
  text: string
}

function validateEcho(value: unknown): EchoPayload {
  if (
    typeof value !== 'object' ||
    value === null ||
    typeof (value as Record<string, unknown>).text !== 'string'
  ) {
    throw new RangeError('Expected { text: string }')
  }
  return { text: (value as { text: string }).text }
}

const echoCodec = jsonPayload(validateEcho)

export const demoContract: ExtensionContract = {
  id: 'demo',
  version: 1,
  methods: {
    'demo.echo': {
      access: 'authenticated',
      params: echoCodec,
      result: echoCodec,
    },
  },
  events: {
    'demo.notice': {
      access: 'authenticated',
      params: echoCodec,
    },
  },
}
```

### 2. 启动 Node WebSocket 服务端

```ts
import { Server } from '@printstack/protocol'
import { createWebSocketServer } from '@printstack/protocol/node'
import { demoContract, type EchoPayload } from './demo-contract'

const server = new Server({
  authenticate: async (credentials) => {
    if (credentials !== 'secret-token') {
      throw new Error('Invalid token')
    }
    return { id: 'user-1', name: 'Demo User' }
  },
})

server.registerExtension(demoContract, {
  'demo.echo': async (params: EchoPayload, context) => {
    context.emit('demo.notice', { text: `received: ${params.text}` })
    return params
  },
})

const wsServer = createWebSocketServer(server, {
  host: '127.0.0.1',
  port: 8722,
  path: '/print',
  allowedOrigins: ['https://app.example.com'],
  allowNoOrigin: true, // 示例也允许不发送 Origin 的 Node.js 客户端
})

// 服务关闭时：
// await wsServer.close()
```

### 3. 客户端连接、调用与监听事件

```ts
import { Client, createWebSocketOpener } from '@printstack/protocol'
import { demoContract, type EchoPayload } from './demo-contract'

const client = new Client({
  open: createWebSocketOpener('ws://127.0.0.1:8722/print'),
  extensions: [demoContract],
  credentials: () => 'secret-token',
  autoReconnect: true,
})

const offNotice = client.onEvent('demo.notice', (payload) => {
  console.log('收到服务端事件:', payload)
})

const offState = client.subscribeState((state) => {
  console.log('连接状态变化:', state)
})

await client.connect()
const result = await client.request<EchoPayload>('demo.echo', { text: 'hello' })
console.log('RPC 响应:', result.text)

// 不再使用时释放监听与连接
offNotice()
offState()
client.close()
```

### 零网络本地测试（内存回环）

无需监听端口，使用 `createLoopbackPair()` 即可在单进程测试中连接 `Client` 与 `Server`：

```ts
import { Client, Server, createLoopbackPair } from '@printstack/protocol'
import { demoContract, type EchoPayload } from './demo-contract'

const server = new Server({ allowUnauthenticated: true })
server.registerExtension(demoContract, {
  'demo.echo': (params: EchoPayload) => params,
})

const client = new Client({
  open: async () => {
    const pair = createLoopbackPair()
    server.acceptConnection(pair.server)
    return pair.client
  },
  extensions: [demoContract],
})

await client.connect()
const res = await client.request<EchoPayload>('demo.echo', { text: 'ping' })
console.log(res.text) // 'ping'

client.close()
server.close()
```

### 浏览器无构建工具直接使用

```html
<script src="./dist/browser/protocol.iife.js"></script>
<script>
  const { Client, createWebSocketOpener } = window.PrintProtocol
  const client = new Client({
    open: createWebSocketOpener('ws://127.0.0.1:8722/print'),
  })
</script>
```

## 核心 API 与配置说明

### `ServerOptions`

| 配置项 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `authenticate` | `(credentials: unknown, context: { origin?: string; signal: AbortSignal }) => Promise<Principal>` | `undefined` | 会话认证钩子；抛出异常时对端收到 `AUTHENTICATION_FAILED` |
| `allowUnauthenticated` | `boolean` | `false` | 未配置 `authenticate` 时必须显式设为 `true`，否则构造抛 `RangeError` |
| `limits` | `Partial<ServerLimits>` | 见下表 | 按字段覆盖默认服务端资源预算 |
| `heartbeat` | `{ intervalMs: number; timeoutMs: number }` | `{ intervalMs: 15000, timeoutMs: 10000 }` | 服务端心跳探测间隔与超时时间（毫秒） |
| `onAuthenticatedConnectionCountChanged` | `(count: number) => void` | `undefined` | 已认证连接数变化回调；回调异常不会中断连接 |
| `onConnectionAccepted` | `(session: Readonly<SessionInfo>) => void` | `undefined` | 接入后提供会话快照 |
| `onConnectionClosed` | `(session: Readonly<SessionInfo>, reason?: Readonly<TransportCloseReason>) => void` | `undefined` | 会话终止并取消未完成请求后提供会话快照与关闭原因 |
| `onConnectionRejected` | `(reason: 'CONNECTION_LIMIT' \| 'SERVICE_CLOSED') => void` | `undefined` | 协议层拒绝接入时提供固定原因码 |
| `onRequestCompleted` | `(observation: Readonly<RequestObservation>) => void` | `undefined` | 观察服务端请求结果，不含请求参数、响应内容或对端指定的请求 ID |
| `diagnostics` | `(message: string, error?: unknown) => void` | `undefined` | 内部诊断日志回调 |
| `timers` | `Timers` | 内置时钟 | 可注入时钟，便于测试控制超时与退避 |

**`DEFAULT_SERVER_LIMITS` 默认值：**

| 预算项 | 默认值 | 说明 |
| --- | --- | --- |
| `maxConnections` | `100` | 最大并发连接数 |
| `maxGlobalInFlightRequests` | `256` | 全服务最大在途请求数 |
| `maxInFlightRequests` | `32` | 单连接最大在途请求数 |
| `maxMethodInFlightRequests` | `16` | 单方法最大在途请求数 |
| `maxMessageBytes` | `5 * 1024 * 1024`（5 MiB） | 单条协议消息最大字节数 |
| `maxSendBufferBytes` | `10 * 1024 * 1024`（10 MiB） | 单连接发送缓冲上限 |

**`Server` 常用成员：**

- `registerExtension(contract, handlers)`：注册扩展；接受首条连接后或调用 `close()` 后会冻结，禁止继续注册。
- `acceptConnection(transport, meta?)`：接入自定义 `TextTransport`，成功返回 `ConnectionHandle`（含 `session`、`emit`、`close`）；服务已关闭或达到 `maxConnections` 时返回 `undefined`。
- `disconnectPrincipal(id)`：按主体 ID 强制断开其全部会话。
- `close()`：停止接入并关闭全部连接。
- `connectionCount` / `authenticatedConnectionCount` / `limits` / `advertisedLimits`：只读运行指标与限额快照。

### `ClientOptions`

| 配置项 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `open` | `TransportOpener` | **必填** | 每次建连调用，返回新的 `TextTransport` |
| `extensions` | `readonly ExtensionContract[]` | `[]` | 客户端声明的扩展契约集合 |
| `credentials` | `() => Promise<unknown> \| unknown` | `undefined` | 建连或重连时获取认证凭据 |
| `prepareSession` | `(session: SessionPreparation) => Promise<void> \| void` | `undefined` | 握手完成后的会话准备钩子，可用 `session.supportedMembers` 检查本次协商的方法和事件，并在进入 `ready` 前调用 `session.authenticate()` |
| `autoReconnect` | `boolean` | `false` | 断线后是否指数退避重连；重连仅恢复会话，不重发业务请求 |
| `connectTimeoutMs` | `number` | `10000` | 单次建连（含握手与准备）总超时（毫秒） |
| `requestTimeoutMs` | `number` | `15000` | 默认单次 `request()` 超时（毫秒） |
| `queueCapacity` | `number` | `128` | 本地发送窗口排队容量（范围 `1..65536`） |
| `queueTimeoutMs` | `number` | `5000` | 本地排队等待超时（毫秒） |
| `maxMessageBytes` | `number` | `5 * 1024 * 1024`（5 MiB） | 单条消息字节上限 |
| `maxSendBufferBytes` | `number` | `10 * 1024 * 1024`（10 MiB） | 本地发送缓冲上限，超限时由运行时关闭连接 |
| `reconnectDelayMs` | `number` | `1000` | 自动重连初始退避延迟（毫秒） |
| `maxReconnectDelayMs` | `number` | `30000` | 自动重连最大退避延迟（不得小于 `reconnectDelayMs`） |
| `diagnostics` | `(message: string, error?: unknown) => void` | `undefined` | 诊断日志回调 |
| `timers` | `Timers` | 内置时钟 | 可注入时钟 |

**`Client` 常用成员：**

- `state`：`'idle' | 'connecting' | 'ready' | 'reconnecting' | 'closed'`
- `connect({ respectBackoff: true })`：若正处于自动重连退避，等待已安排的下一次尝试及其结果；`close()` 会拒绝等待。省略选项时可立即重试。握手或会话准备明确返回 `retryable: false` 的协议错误时停止自动重连，后续仍可重新 `connect()`。
- `connect()`：建连、握手、按需认证并执行 `prepareSession`；超出 `connectTimeoutMs` 以 `ClientError('REQUEST_TIMEOUT')` 失败。
- `authenticate(credentials)`：在已就绪会话上提交凭据完成认证。
- `request<T>(method, params, options?)`：发起 RPC，支持 `{ signal?: AbortSignal; timeoutMs?: number }`；取消或超时会发送 `cancel-req` 控制帧。
- `onEvent(event, listener)` / `subscribeState(listener)`：订阅事件或状态变更，均返回注销函数。
- `extensionVersions` / `supportedMembers`：查询协商成功的扩展版本与可用方法/事件。
- `close()`：关闭连接、停止自动重连并拒绝未决请求。

### Node 与浏览器适配器选项

**`createWebSocketServer(server, options?)`**（`@printstack/protocol/node`）：

| 配置项 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `host` | `string` | `'127.0.0.1'` | 监听地址（提供 `httpServer` 时忽略） |
| `port` | `number` | `0` | 监听端口（提供 `httpServer` 时忽略） |
| `path` | `string` | `'/print'` | WebSocket 升级路径 |
| `httpServer` | `HttpServer` | 内部创建 | 复用已有 Node HTTP 服务；省略时非升级请求返回 `426` |
| `allowedOrigins` | `readonly string[] \| ((origin: string) => boolean)` | 拒绝全部 | 浏览器 `Origin` 白名单或判定函数 |
| `allowNoOrigin` | `boolean` | `false` | 是否允许缺失 `Origin` 头的非浏览器客户端接入 |
| `authority` | `string` | `undefined` | 可选精确 `Host` 头校验 |
| `diagnostics` | `(message: string, error?: unknown) => void` | `undefined` | 适配器诊断日志 |
| `onUpgradeRejected` | `(reason: WebSocketUpgradeRejection) => void` | `undefined` | 路径、Host 或来源校验拒绝时提供固定原因码，不携带请求头与 URL |

> 适配器固定禁用 `perMessageDeflate`，将 `maxPayload` 对齐到 `server.limits.maxMessageBytes`，并拒绝二进制帧（关闭码 `1003`）。

**`createWebSocketOpener(url, options?)`**（`@printstack/protocol`）：

- `options.timeoutMs`：WebSocket 建连超时，默认 `10000` 毫秒；响应 `AbortSignal`，拒绝二进制帧。发送缓冲上限统一由 `new Client({ open, maxSendBufferBytes })` 配置。

## 进阶使用

### 自定义编解码与访问分级

- `PayloadCodec<T>` 包含 `encode`（发送端执行）和 `decode`（接收端执行）。线上与运行时使用相同 JSON 形状时可用 `jsonPayload(validate)`；存在方向性转换时分别实现 `encode` 和 `decode`。
- `access: 'authenticated'` 要求会话完成认证后方可调用或推送；`access: 'negotiated'` 仅要求握手中双方协商了相同 `id` 与 `version`（适用于配对、探测等认证前流程）。
- 契约限制：单扩展最多 256 个方法与 256 个事件；单运行实例最多注册 64 个扩展、合计最多 256 个成员。

### 接入自定义传输

实现 `TextTransport` 接口即可运行在 IPC、MessagePort、自定义 Socket 等任意文本通道上。**自定义 `TextTransport` 必须实现 `bufferedBytes()`**（同步内存直连可返回 `0`）：

```ts
// 服务端接入自定义传输：
const handle = server.acceptConnection(customTransport, {
  origin: 'https://app.example.com',
})
handle?.emit('demo.notice', { text: 'connected' })
```

### 错误处理与重试语义

- **`ProtocolError`**（线上协议/业务错误）：携带 `code`、`message` 及可选的 `retryable`、`retryAfterMs`。内置核心错误码包括 `ALREADY_AUTHENTICATED`、`AUTHENTICATION_FAILED`、`AUTHENTICATION_REQUIRED`、`HANDSHAKE_REQUIRED`、`INTERNAL_ERROR`、`INVALID_PARAMS`、`INVALID_REQUEST`、`METHOD_NOT_FOUND`、`PROTOCOL_MISMATCH`、`REQUEST_CANCELLED`、`SERVER_BUSY`。宿主可通过 `new ProtocolError(code, message, retryAfterMs, retryable)` 向调用方传递重试建议。
- **`ClientError`**（客户端本地错误）：错误码为 `CLIENT_OVERLOADED`、`CLOSED`、`CONNECT_FAILED`、`MESSAGE_TOO_LARGE`、`NOT_CONNECTED`、`PROTOCOL_MISMATCH`、`REQUEST_TIMEOUT`。

> **注意**：断线和 `REQUEST_TIMEOUT` 都不代表服务端未执行该请求，自动重连也不会重放业务请求。具有副作用的操作应由宿主与调用方通过幂等键和状态查询保障安全重试。
