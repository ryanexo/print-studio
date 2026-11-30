# Print Protocol v3

传输无关的双向打印通信基础设施。协议管理连接、会话、请求关联、消息校验和有界通信资源；打印机、业务任务、队列、历史、幂等和持久化由宿主实现。

## 构建和发布

在仓库根目录运行 `pnpm protocol:build`，或随 `pnpm build` 一起构建。独立 npm 发布包位于 `dist/protocol/`，包含 JavaScript、类型声明及协议文档。

- `pnpm protocol:pack`：在 `dist/` 生成 `.tgz`，可用于本地安装验证。
- `pnpm protocol:publish:dry-run`：预检包内容，不上传。
- `pnpm protocol:publish`：将协议包独立发布到 npm。

## 入口

| 入口                        | 内容                                           |
| --------------------------- | ---------------------------------------------- |
| `@printstack/protocol`      | 协议契约、客户端、服务端、浏览器传输及打印契约 |
| `@printstack/protocol/node` | Node WebSocket 接入                            |

## 宿主注册

```ts
import { Server, printSubmitContract } from '@printstack/protocol'
import { createWebSocketServer } from '@printstack/protocol/node'

const server = new Server({
  authenticate: (credentials, context) =>
    host.authenticate(credentials, context),
})
server.registerExtension(printSubmitContract, {
  'print.jobs.submit': (params, context) => host.submit(params, context),
})
createWebSocketServer(server, {
  port: 8722,
  allowedOrigins: ['https://app.example.com'],
})
```

客户端注册相同契约，调用宿主能力：

```ts
import {
  Client,
  createWebSocketOpener,
  printSubmitContract,
} from '@printstack/protocol'

const client = new Client({
  open: createWebSocketOpener('ws://127.0.0.1:8722/print'),
  extensions: [printSubmitContract],
  credentials: () => host.getCredentials(),
  autoReconnect: true,
})
await client.connect()
const result = await client.request('print.jobs.submit', {
  content: { type: 'pdf', data: base64 },
})
```

默认拒绝未允许的 Origin；没有认证钩子时必须显式设置 `allowUnauthenticated: true`。断线和请求超时不代表业务未执行，自动重连不会重放业务请求。宿主可通过 `ProtocolError` 的 `retryable` 和 `retryAfterMs` 向调用方提供重试建议。

自定义传输通过 `server.acceptConnection()` 接入；成功时返回 `ConnectionHandle`，宿主可读取会话、发送事件或关闭连接。

自定义 `TextTransport` 必须实现 `bufferedBytes()`；同步直连返回 `0`。发送缓冲上限由运行时配置：客户端用 `new Client({ open, maxSendBufferBytes })`，服务端用 `limits.maxSendBufferBytes`。`createWebSocketOpener()` 不再接收此选项。

完整契约及限制见 [docs/README.md](docs/README.md)。

自定义扩展的 `params`、`result` 和事件负载使用 `PayloadCodec`：发送端调用 `encode`，接收端调用 `decode`。线上与运行时形状相同的负载可使用 `jsonPayload(validate)`。
