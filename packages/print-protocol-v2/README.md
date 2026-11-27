# Print Protocol v2

传输无关的双向打印通信基础设施。协议管理连接、会话、请求关联、消息校验和有界通信资源；打印机、业务任务、队列、历史、幂等和持久化由宿主实现。

## 入口

| 入口 | 内容 |
| --- | --- |
| `@printstack/print-protocol-v2` | 扩展契约、协议错误、内存回环传输 |
| `@printstack/print-protocol-v2/server` | `ProtocolServer`、Node WebSocket 接入 |
| `@printstack/print-protocol-v2/web` | `ProtocolClient`、浏览器 WebSocket 打开器 |
| `@printstack/print-protocol-v2/print` | 可选打印请求契约 |

## 宿主注册

```ts
import {
  ProtocolServer,
  createConnectionServer,
} from '@printstack/print-protocol-v2/server'
import { printSubmitContract } from '@printstack/print-protocol-v2/print'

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
import {
  ProtocolClient,
  createWebSocketOpen,
} from '@printstack/print-protocol-v2/web'
import { printSubmitContract } from '@printstack/print-protocol-v2/print'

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

默认拒绝未允许的 Origin；没有认证钩子时必须显式设置 `allowUnauthenticated: true`。断线和请求超时不代表业务未执行，自动重连不会重放业务请求。

完整契约及限制见 [docs/README.md](docs/README.md)。
