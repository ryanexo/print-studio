# Print Protocol

Print Studio 和桌面客户端共用的 WebSocket 协议 SDK。业务网页通过 `@printstack/print-studio/client` 使用打印连接、配对界面和状态订阅。

| 入口 | 用途 |
| --- | --- |
| `@printstack/print-protocol` | 方法定义、请求和响应校验、打印数据类型与错误码 |
| `@printstack/print-protocol/web` | 浏览器连接、配对、凭据恢复、心跳、重连和打印操作 |
| `@printstack/print-protocol/server` | Node HTTP(S) 和 WebSocket 监听、来源校验、配对审批流程、认证与请求分派 |

浏览器入口通过 `createDesktopClient({ url, storage, autoReconnect })` 创建连接。桌面入口通过 `createConnectionServer(options)` 启动服务，由宿主提供配对审批、信任存储、打印机枚举及任务查询和提交。服务的 `createPairing()`、`info()`、`revoke()` 和 `close()` 供桌面管理界面使用。应用版本由宿主传入。

每条 WebSocket 连接通过 `hello` 校验协议版本。地址、信封、方法表和错误码见[桌面打印连接 API](../../apps/client/api.md#websocket-协议-v2)。更改请求或响应结构时在本包更新方法表，并同步验证两端。

`pnpm protocol:pack` 构建 SDK 并生成 npm 包。Print Studio 的发布清单引用本包的确切版本，发布时先发布该版本的 SDK。
