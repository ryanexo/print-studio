# 自定义通信协议

`@printstack/protocol` 是传输无关的双向 WebSocket RPC 基础设施（Protocol v1），负责连接管理、版本协商、认证会话、请求关联、消息编解码校验与有界资源预算。打印机队列、业务状态与持久化全部由宿主实现。

[桌面打印桥接](./desktop-bridge) 的 `print` v1 与 `pairing` v1 能力即构建在该协议之上。

## 适用场景

- **自建打印宿主**：不使用官方桌面客户端，需在自有 Node.js 服务或本地代理上承载打印能力（可配合 `@printstack/bridge` 的 `registerPrintClient()`）。
- **扩展自定义双向 RPC 能力**：在同一条安全 WebSocket 通道上，除打印之外新增称重、扫码枪、钱箱控制等外设方法与事件推送。
- **仅需网页向桌面提交打印任务时**：不需要直接使用本包，请使用上层封装 [桌面打印桥接](./desktop-bridge)。

## 安装与导出入口

```bash
pnpm add @printstack/protocol
```

Protocol 的 npm 包 2.x 仅提供 ESM 入口，不再提供 CommonJS 入口；线上协议仍为 v1。

| 入口 | 内容 |
| --- | --- |
| `@printstack/protocol` | `Client`、`Server`、扩展契约校验与编解码器、浏览器 `createWebSocketOpener` 与进程内 `createLoopbackPair` |
| `@printstack/protocol/node` | Node.js WebSocket 服务端适配器 `createWebSocketServer` 与来源校验 `isOriginAllowed` |

不使用构建工具时，可部署 `dist/browser/protocol.es.js` 或 `dist/browser/protocol.iife.js`（全局变量 `window.PrintProtocol`，不含 Node 入口）。

## 定义扩展契约

所有业务方法与事件均须以 `ExtensionContract` 声明，两端注册相同 `id` 与 `version` 后在握手阶段自动协商：

```ts
// demo-contract.ts
import { identityDecoder, jsonPayload } from '@printstack/protocol'
import type { ExtensionContract } from '@printstack/protocol'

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

| 契约约束 | 规则 |
| --- | --- |
| 扩展 `id` | 满足 `^[a-z][a-z0-9-]{0,63}$`；保留 `handshake`、`protocol`、`session` |
| 方法 / 事件名 | 必须以 `<id>.` 开头，小写字母起始，最长 128 字符 |
| 数量上限 | 单扩展方法与事件各最多 256 个；单运行时最多 64 个扩展，方法与事件合计 256 个 |
| 访问级别 | `'authenticated'` 要求已认证；`'negotiated'` 仅需握手协商通过（适合配对/登录） |
| 编解码器 | 发送端调用 `encode`，接收端调用 `decode`；线上与运行时形状一致时使用 `jsonPayload(validate)` |

## 快速搭建服务端与客户端

装配顺序固定：**构造 Server → 注册扩展与处理器 → 启动监听**（开始接受连接后不可再注册扩展）：

```ts
// server.ts（Node.js 宿主）
import { Server } from '@printstack/protocol'
import { createWebSocketServer } from '@printstack/protocol/node'
import { demoContract } from './demo-contract'

const server = new Server({
  authenticate: async (credentials) => {
    if (credentials !== 'secret-token') {
      throw new Error('凭据无效')
    }
    return { id: 'operator-1' }
  },
})

server.registerExtension(demoContract, {
  'demo.echo': (params) => params,
})

const wsServer = createWebSocketServer(server, {
  host: '127.0.0.1',
  port: 8722,
  path: '/print',
  allowedOrigins: ['https://app.example.com'],
  allowNoOrigin: true, // 示例也允许不发送 Origin 的 Node.js 客户端
})

wsServer.httpServer.once('listening', () => {
  console.log('协议服务已监听')
})
```

```ts
// client.ts（浏览器或 Node 客户端）
import { Client, createWebSocketOpener } from '@printstack/protocol'
import { demoContract } from './demo-contract'

const client = new Client({
  open: createWebSocketOpener('ws://127.0.0.1:8722/print'),
  extensions: [demoContract],
  credentials: () => 'secret-token',
  autoReconnect: true,
})

try {
  await client.connect()
  const echoed = await client.request('demo.echo', { text: 'hello' })
  console.log('响应结果：', echoed)
} finally {
  client.close()
}
```

## 通信语义与安全边界

`ServerOptions.onConnectionAccepted(session)` 在连接接入后提供会话快照；`ServerOptions.onConnectionClosed(session, reason?)` 在协议会话终止并取消未完成请求后通知宿主，可用于回收业务资源与审计，不依赖具体传输。拒绝接入的连接不会触发这两个通知；Node 适配器的 HTTP 升级校验拒绝通过 `onUpgradeRejected` 观察，协议连接配额等拒绝通过 `onConnectionRejected` 观察。`onRequestCompleted` 可用于诊断握手、认证及扩展请求；它观察服务端结果，不代表对端已经收到或处理响应。

- **帧格式**：协议版本固定为 `1`，全部为 JSON 文本帧：请求 `{ id, method, params }`、响应 `{ id, ok, result | error }`、事件 `{ event, params }`、控制帧 `ctl`（`ping`、`pong`、`cancel-req`）。请求 ID 在单连接内不得重复。
- **超时与重试**：请求超时、取消或断线**不代表宿主未执行**；宿主可通过 `ProtocolError` 的 `retryable` / `retryAfterMs` 给出重试建议，业务侧不得在结果未知时盲目重放非幂等操作。
- **重连不重放请求**：`autoReconnect` 仅重新握手与认证，不自动重发业务请求；在退避期间可用 `connect({ respectBackoff: true })` 等待下一次尝试；事件不持久化，断线期间可能丢失。
- **来源白名单与授权撤销**：Node 适配器默认拒绝所有未在 `allowedOrigins` 列出的来源（含缺失 `Origin` 头）；Origin 校验不能替代认证。撤销授权主体时调用 `server.disconnectPrincipal(principalId)` 立即断开该主体的所有活跃会话。
- **有界资源预算**：单条消息默认上限 `5 MiB`，单连接发送缓冲默认上限 `10 MiB`（自定义 `TextTransport` 必须同步实现 `bufferedBytes()`）；单方法与全局在途请求满载时返回 `SERVER_BUSY`，但不阻塞握手与认证。
- 完整选项默认值与全部导出索引见 [通信协议 API](/api/protocol)。
