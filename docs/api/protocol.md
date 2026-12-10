# 通信协议接口

<ApiDoc name="@printstack/protocol" kind="module">
  传输无关的 Protocol v1 双向 RPC 层，导出浏览器/通用核心（<code>@printstack/protocol</code>）与 Node.js WebSocket 服务端适配器（<code>@printstack/protocol/node</code>）。
</ApiDoc>

## 客户端选项 ClientOptions

<ApiParams
  label="ClientOptions"
  :rows="[
    { name: 'open', type: 'TransportOpener', required: true, description: '传输打开器（浏览器可用 createWebSocketOpener(url)），每次建连调用一次并须响应 AbortSignal' },
    { name: 'extensions', type: 'ExtensionContract[]', description: '本端声明的扩展契约列表，需与服务端版本一致' },
    { name: 'credentials', type: '() => unknown | Promise<unknown>', description: '凭据提供函数；握手成功后自动认证' },
    { name: 'prepareSession', type: '(ctx) => void | Promise<void>', description: '握手后、就绪前钩子，可通过 ctx.supportedMembers 检查协商的方法和事件；与 credentials 同时存在时先处理 credentials' },
    { name: 'autoReconnect', type: 'boolean', default: 'false', description: '断线自动重连；仅恢复会话，不自动重发业务请求' },
    { name: 'connectTimeoutMs', type: 'number', default: '10000', description: '打开传输、握手与会话准备总超时（ms），超时抛出 REQUEST_TIMEOUT' },
    { name: 'requestTimeoutMs', type: 'number', default: '15000', description: '单次 request 默认超时（ms），可按调用覆盖' },
    { name: 'reconnectDelayMs / maxReconnectDelayMs', type: 'number', default: '1000 / 30000', description: '指数退避重连初始延迟与退避上限（ms）' },
    { name: 'maxMessageBytes', type: 'number', default: '5242880 (5 MiB)', description: '本地单条消息上限，握手后与对端取较小值' },
    { name: 'maxSendBufferBytes', type: 'number', default: '10485760 (10 MiB)', description: '本地发送缓冲上限，超限关闭连接' },
    { name: 'queueCapacity / queueTimeoutMs', type: 'number', default: '128 / 5000', description: '本地发送窗口排队容量与排队超时（ms）' },
    { name: 'diagnostics / timers', type: 'Diagnostics / Timers', description: '本地诊断输出与虚拟时钟注入' },
  ]"
/>

### Client 主要成员

- 方法：`connect(options?: { respectBackoff?: boolean })`、`authenticate(credentials)`、`request(method, params, options?)`、`onEvent(event, listener)`、`subscribeState(listener)`、`close()`。
- `respectBackoff: true` 复用待执行的下一次重连尝试，失败即拒绝；省略选项时可提前重试。建立会话时收到 `retryable: false` 的协议错误会停止自动重连。
- 状态与协商结果：`state`（`'idle' | 'connecting' | 'ready' | 'reconnecting' | 'closed'`）、`extensionVersions`、`supportedMembers`。

## 服务端选项 ServerOptions 与默认预算

构造 `new Server(options)` 时：提供 `authenticate` 即由宿主校验凭据并返回 `Principal`；未提供时必须显式传入 `allowUnauthenticated: true`（绑定共享 `local` 主体）。支持 `onAuthenticatedConnectionCountChanged` 监听已认证连接数变更。`onConnectionAccepted(session)` 在连接接入后提供会话快照（尚未握手与认证）。`onConnectionClosed(session, reason?)` 在协议会话终止并取消未完成请求后，提供会话关闭前的快照与关闭原因快照（`Readonly<TransportCloseReason>`，传输未给出时省略）。`onConnectionRejected(reason)` 提供 `CONNECTION_LIMIT` 或 `SERVICE_CLOSED`。`onRequestCompleted(observation: Readonly<RequestObservation>)` 提供会话快照、服务端请求序号、方法、耗时和错误码；握手成功时另附协商扩展与版本。缺少错误码表示响应已交付传输，不保证对端已收到。观察对象不含请求或响应负载。

`limits` 可按字段覆盖默认预算（常量导出为 `DEFAULT_SERVER_LIMITS`）：

| 预算项 | 默认值 | 说明 |
| --- | --- | --- |
| `maxConnections` | `100` | 最大并发连接数 |
| `maxGlobalInFlightRequests` | `256` | 全服务总在途请求数（含核心方法） |
| `maxInFlightRequests` | `32` | 单连接在途请求数（含握手与认证） |
| `maxMethodInFlightRequests` | `16` | 单方法并发在途上限，超限返回 `SERVER_BUSY` |
| `maxMessageBytes` | `5242880`（5 MiB） | 单条消息字节上限，超限按协议违规处理 |
| `maxSendBufferBytes` | `10485760`（10 MiB） | 单连接发送缓冲上限，超限关闭连接 |

### Server 主要成员

- `registerExtension(contract, handlers)`：绑定扩展契约与处理器（必须在接受任何连接前完成注册）。
- `acceptConnection(transport)`：接入自定义 `TextTransport`，返回 `ConnectionHandle { session, emit, close }`。
- `disconnectPrincipal(principalId)`：强制断开指定授权主体的全部活跃连接。

## Node 适配器 WebSocketServerOptions

来自 `@printstack/protocol/node` 的 `createWebSocketServer(server, options)`：

<ApiParams
  label="WebSocketServerOptions"
  :rows="[
    { name: 'port / host', type: 'number / string', default: &quot;— / '127.0.0.1'&quot;, description: '监听端口与地址；传入 httpServer 时忽略 port' },
    { name: 'httpServer', type: 'http.Server | https.Server', description: '复用已有 HTTP(S) 服务实例' },
    { name: 'path', type: 'string', default: &quot;'/print'&quot;, description: 'WebSocket 升级路径' },
    { name: 'allowedOrigins', type: 'string[] | ((origin: string) => boolean)', default: '空（全部拒绝）', description: '来源白名单或判定函数（判定函数抛错时拒绝升级）' },
    { name: 'allowNoOrigin', type: 'boolean', default: 'false', description: '是否允许缺少 Origin 头的非浏览器客户端' },
    { name: 'authority', type: 'string', description: '精确校验升级请求的 Host 头' },
    { name: 'diagnostics', type: 'Diagnostics', description: '诊断日志回调' },
    { name: 'onUpgradeRejected', type: '(reason: WebSocketUpgradeRejection) => void', description: '路径、Host 或来源校验拒绝时提供固定原因码，不包含请求头或 URL' },
  ]"
/>

返回句柄提供 `close()`、`connectionCount` 与底层 `httpServer`；WebSocket `maxPayload` 自动与 `server` 的 `maxMessageBytes` 对齐。该入口同时导出 `isOriginAllowed`。

## 全部导出索引

| 分组 | 导出符号 |
| --- | --- |
| 运行时与错误 | `Client`、`Server`、`ClientError`（本地错误）、`ProtocolError`（线上错误，含 `retryable` / `retryAfterMs`） |
| 传输适配 | `createWebSocketOpener`、`createLoopbackPair`（进程内回环直连）、`createWebSocketServer`（`/node`）、`isOriginAllowed`（`/node`） |
| 契约与编解码 | `ExtensionContract`、`MethodContract`、`EventContract`、`MemberAccess`、`PayloadCodec`、`jsonPayload`、`identityDecoder`、`validateExtensionContract` |
| 帧解析与版本 | `classifyFrame`、`parseControl`、`parseRequest`、`parseResponse`、`parseEvent`、`PROTOCOL_VERSION`、`SUPPORTED_PROTOCOL_VERSIONS`、`DEFAULT_SERVER_LIMITS`、`decodeHandshakeLimits` |
| 核心类型 | `TextTransport`、`TransportOpener`、`TransportCloseReason`、`HandlerContext`、`Principal`、`SessionInfo`、`RequestObservation`、`ExtensionHandlers`、`Authenticate` |
| Node 适配器类型 | `WebSocketServerHandle`、`WebSocketServerOptions`、`WebSocketUpgradeRejection` |
