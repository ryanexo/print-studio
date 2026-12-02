# Print Protocol v1

传输无关的双向打印通信基础设施。协议管理连接、会话、请求关联、消息校验和有界通信资源；打印机、业务任务、队列、历史、幂等和持久化由宿主实现。

## 构建和发布

在仓库根目录运行 `pnpm protocol:build`，或随 `pnpm build` 一起构建。`dist/es` 和 `dist/cjs` 分别包含 ESM、CommonJS 产物及对应的类型声明，发布包同时包含协议文档。`dist/browser/protocol.es.js` 和 `dist/browser/protocol.iife.js` 可直接在浏览器使用，分别提供根入口 API；IIFE 通过 `window.PrintProtocol` 访问，不包含 Node 入口。

- `pnpm release:check`：运行发布包测试和独立安装验证。
- `pnpm protocol:pack`：在 `packages/protocol/` 生成 `.tgz`，可用于本地安装验证。
- `pnpm protocol:publish:dry-run`：预检包内容，不上传。
- `pnpm protocol:publish`：将协议包独立发布到 npm。

## 入口

| 入口                        | 内容                                 |
| --------------------------- | ------------------------------------ |
| `@printstack/protocol`      | 扩展机制、客户端、服务端和浏览器传输 |
| `@printstack/protocol/node` | Node WebSocket 接入                  |

## 宿主注册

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

客户端注册相同契约，调用宿主能力：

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

默认拒绝未允许的 Origin；没有认证钩子时必须显式设置 `allowUnauthenticated: true`。`connect()` 超过建连总时限时以本地 `REQUEST_TIMEOUT` 失败。断线和请求超时不代表业务未执行，自动重连不会重放业务请求。宿主可通过 `ProtocolError` 的 `retryable` 和 `retryAfterMs` 向调用方提供重试建议。

自定义传输通过 `server.acceptConnection()` 接入；成功时返回 `ConnectionHandle`，宿主可读取会话、发送事件或关闭连接。`ServerOptions.onAuthenticatedConnectionCountChanged` 在已认证连接数变化后接收当前数量，回调失败不会中断连接。

自定义 `TextTransport` 必须实现 `bufferedBytes()`；同步直连返回 `0`。发送缓冲上限由运行时配置：客户端用 `new Client({ open, maxSendBufferBytes })`，服务端用 `limits.maxSendBufferBytes`。`createWebSocketOpener()` 不再接收此选项。

完整契约及限制见 [docs/README.md](docs/README.md)。

自定义扩展的 `params`、`result` 和事件负载使用 `PayloadCodec`：发送端调用 `encode`，接收端调用 `decode`。线上与运行时形状相同的负载可使用 `jsonPayload(validate)`。

桌面打印与配对契约由 `@printstack/bridge` 提供，不从 Protocol 导入。
