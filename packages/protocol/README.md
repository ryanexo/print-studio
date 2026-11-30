# Print Protocol v2

传输无关的双向打印通信基础设施。协议管理连接、会话、请求关联、消息校验和有界通信资源；打印机、业务任务、队列、历史、幂等和持久化由宿主实现。

## 构建和发布

在仓库根目录运行 `pnpm protocol:build`，或随 `pnpm build` 一起构建。独立 npm 发布包位于 `dist/protocol/`，包含 JavaScript、类型声明及协议文档。

- `pnpm protocol:pack`：在 `dist/` 生成 `.tgz`，可用于本地安装验证。
- `pnpm protocol:publish:dry-run`：预检包内容，不上传。
- `pnpm protocol:publish`：将协议包独立发布到 npm。

## 入口

| 入口                          | 内容                                      |
| ----------------------------- | ----------------------------------------- |
| `@printstack/protocol`        | 扩展契约、协议错误、内存回环传输          |
| `@printstack/protocol/server` | `ProtocolServer`、Node WebSocket 接入     |
| `@printstack/protocol/web`    | `ProtocolClient`、浏览器 WebSocket 打开器 |
| `@printstack/protocol/print`  | 可选打印请求契约                          |

## 宿主注册

```ts
import {
  ProtocolServer,
  createConnectionServer,
} from '@printstack/protocol/server'
import { printSubmitContract } from '@printstack/protocol/print'

const server = new ProtocolServer({
  authenticate: (credentials, context) =>
    host.authenticate(credentials, context),
})
server.registerExtension(printSubmitContract, {
  'print.jobs.submit': (params, context) => host.submit(params, context),
})
createConnectionServer(server, {
  port: 8722,
  allowedOrigins: ['https://app.example.com'],
})
```

客户端注册相同契约，调用宿主能力：

```ts
import { ProtocolClient, createWebSocketOpen } from '@printstack/protocol/web'
import { printSubmitContract } from '@printstack/protocol/print'

const client = new ProtocolClient({
  open: createWebSocketOpen('ws://127.0.0.1:8722/print'),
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

完整契约及限制见 [docs/README.md](docs/README.md)。
