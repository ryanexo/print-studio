# Print Protocol

Print Studio 与桌面客户端共用的打印协议和 SDK。业务网页可通过 `@printstack/print-studio/client` 使用打印连接和配对界面。

| 入口 | 用途 |
| --- | --- |
| `@printstack/print-protocol` | 方法目录、请求和响应信封、打印数据类型、协议版本和错误码 |
| `@printstack/print-protocol/web` | `createDesktopClient()` 装配浏览器 WebSocket 和凭据存储，`createDesktopSession()` 接受自定义文本传输 |
| `@printstack/print-protocol/server` | `createConnectionServer()` 装配 Node HTTP(S) 和 WebSocket，`createDesktopService()` 接受已校验来源的自定义文本连接；宿主须提供 `generatePairingCode` 和 `generateSubmissionToken`，后者应使用密码学安全随机源生成 1–128 字符的新令牌 |

浏览器连接支持配对、凭据恢复、心跳、重连和打印操作。`pair()` 返回 `{ trustId, persisted }`。凭据写入失败时，`persisted` 为 `false`，当前实例继续使用内存凭据。`onError` 接收存储和状态订阅异常，默认为控制台输出。连接终止时，对端或传输给出的关闭原因写入快照的 `lastClose`（类别和说明），没有可报告的原因时为 `null`。

服务端宿主提供配对审批、信任存储、打印机枚举和任务操作。`approve(request, signal)` 根据来源和账号确认配对；信号中止时关闭审批界面。打印机信息包含 `isDefault` 和可选的平台能力键值 `options`；宿主可提供 `selectPrinter(trust, signal)` 在没有默认打印机时显示选择界面，用户取消返回 `null`，信号中止时关闭界面。打印操作支持同步与异步实现；`getJob` 为必选，`cancelJob(trustId, id)` 与 `listJobs(trustId, params)` 可选，宿主未提供时对应方法返回 `METHOD_NOT_FOUND`。管理句柄提供 `createPairing()`、`info()`、`revoke()`、`publishJobsChanged(trustId)` 与 `close()`；变更事件 `jobs.changed` 不含任务内容，只向该信任下已订阅的连接推送。使用自定义服务端传输时，由适配器验证来源，由宿主提供六位配对码生成器。

## 扩展协议

开发约束与扩展流程见 [AGENTS.md](AGENTS.md)。WebSocket 信封、方法表、版本和错误码见[桌面打印连接 API](../../apps/client/api.md#websocket-协议)。

当前会话的访问级别：`handshake` 可在握手前调用，`negotiated` 要求已握手且当前没有认证或待审批配对，`authenticated` 要求有效信任。宿主返回值违反契约时，服务返回 `INTERNAL_ERROR` 并报告诊断。

## 初始化限制

桌面服务 `createConnectionServer({ ...options, limits })` 和 `createDesktopService({ ...options, limits })` 接受以下正整数；未提供的项使用默认值。`maxMessageBytes` 最大为 2147483647。

| 字段 | 默认值 | 含义 |
| --- | --- | --- |
| `maxConnections` | 100 | 同时存在的连接数，包含未认证连接 |
| `maxInFlightRequests` | 32 | 单条连接同时处理的请求数；超出时新请求返回 `SERVER_BUSY`，连接保持 |
| `maxMessageBytes` | 5242880 | 单条传入文本消息的 UTF-8 字节数 |
| `maxPairingAttempts` | 5 | 单个配对码下，每个网页来源允许的错误配对次数 |

超出连接上限时拒绝连接；消息过大时关闭相应连接。在途请求的上限按连接计算，一条连接超额不影响其他连接。配对码的错误次数按网页来源累计，其他来源的错误尝试不影响当前来源使用此码。网页 SDK 按握手取得的限制在发送前校验消息大小，并把超出并发上限的请求排队。`info().limits` 和握手结果均反映生效配置。自定义传输应自行限制接收缓冲，SDK 在收到完整文本后也会校验大小。

桌面应用装配队列时可使用 `createJobQueue(repository, executor, { limits, retention, warningPolicy })` 设置 `maxJobs`（默认 500，含终态任务）、`maxJobBytes`（默认 5242880）、`maxPages`（默认 500）及 `maxCopies`（默认 100）。队列在终态任务上滚动淘汰：`retention` 接受 `maxTerminalJobs`（默认 200，按更新时间淘汰最老终态记录）和 `terminalTtlMs`（默认 7 天，超期终态任务剥离打印内容仅保留快照）；`warningPolicy` 为 `'block'`（默认，渲染警告阻止打印）或 `'allow'`（记录警告并继续提交）。队列满时先淘汰终态记录，仅当全部任务都在进行中才返回队列已满。连接服务通过 `printLimits: () => queue.limits` 取得队列的实际限制，网页可在 `connect()` 后通过 `getStatus().limits` 查看，也可在认证后通过 `getRemoteStatus()` 刷新；断开时本地快照清空。自定义宿主应确保提供的 `printLimits` 与其队列实际配置一致，并自行执行打印限制；省略时不发布打印限制。网页请求同时受完整 WebSocket 信封大小和打印请求大小约束。

桌面应用开发者可在 `apps/client/src/main/application/bootstrap.ts` 向 `createClientRuntime` 传入第二个参数，例如 `{ limits: { print: { maxJobs: 500 }, service: { maxConnections: 100 } } }`；服务自动从队列读取打印限制。

网页 SDK 可通过 `timing` 设置 `connectTimeoutMs`（默认 10000）、`requestTimeoutMs`（15000）、`pairingTimeoutMs`（125000）、`heartbeatIntervalMs`（15000）、`reconnectDelayMs`（3000）和 `maxReconnectDelayMs`（30000），均为毫秒正整数，`maxReconnectDelayMs` 不得小于 `reconnectDelayMs`。自动重连从 `reconnectDelayMs` 起，随连续失败次数逐次翻倍，最长为 `maxReconnectDelayMs`；握手成功后恢复初始间隔；协议版本不匹配时保留 `lastError`，不自动重连，可用 `connect()` 或 `reconnect()` 手动重试。`requestTimeoutMs` 从发出请求时开始计时，不包括等待在途名额的时间。这些是网页本地等待时间，不改变桌面服务的限制。

## 接入约定

- 当前 `PROTOCOL_VERSION` 为 2；握手协议不一致时失败，双端须使用相同协议版本。
- 任务方法：`jobs.cancel`（取消排队、渲染或等待预览确认的任务，已提交系统的任务返回 `JOB_NOT_CANCELLABLE`）、`jobs.list`（按信任隔离查询快照，支持 `limit`/`status`）、`jobs.watch`/`jobs.unwatch`（订阅/退订 `jobs.changed` 事件帧）。
- 事件帧：服务端可推送 `{"event":"jobs.changed","params":{}}`；`parseEvent()` 校验信封，`publishJobsChanged(trustId)` 按连接节流合并推送。RPC 客户端把无 `id` 的事件帧交给 `onEvent` 钩子。
- 幂等键：`PrintPayload.idempotencyKey` 可选（1–128 字符），提交时优先于提交令牌；客户端 `PrintOptions.idempotencyKey` 省略时由 SDK 为每次 `submit()` 生成。自动重试复用原请求与键，收到 `SUBMISSION_TOKEN_INVALID` 时重新预留令牌。浏览器按连接地址和信任保存未确认的键及打印机名称，不保存请求内容。可用 `listPendingSubmissions()` 取得标识，再向原打印机提交原请求并传回该键；确认放弃恢复时调用 `forgetPendingSubmission(key)`。默认使用已认证的信任；离线管理时，传入配对结果中保存的 `trustId`，调用 `listPendingSubmissions(trustId)` 或 `forgetPendingSubmission(key, trustId)`。浏览器为每个提交键单独存储标识；自定义 `storage` 必须支持 `key()` 和 `length`。旧版按信任保存的待确认列表不会自动迁移，升级前应先确认或保留其中的原始提交键。
- 执行参数：`submit()` 的 `options` 使用 `PrintSettings`。协议 v2 支持预览（默认）和静默打印、灰度、页码范围、奇偶页、比例、双面、纸型和方向。原 `scaleFactor` 改为 `scaling: { mode: 'custom', percent }`。完整参数见[打印参数](../../apps/client/api.md#打印参数)。`content` 支持 `html`/`pdf` 直接内容（base64），与模板互斥，直接内容可省略 `input`。
- 共享入口提供只读纸型列表 `paperNames`、执行参数校验 `parsePrintSettings(value)` 和选页 `selectPrintPages(pageCount, settings?)`。选页使用实际分页后的页数，返回按源页序排列的 1 基页码；校验失败或选页结果为空时抛出 `INVALID_PARAMS`。
- 客户端支持 `cancelJob()`、`listJobs()`、`watchJobs()`、`unwatchJobs()` 与 `onJobChanged` 回调。重连后仅恢复已成功启用的订阅并通知一次；服务未提供 `jobs.watch` 时，SDK 每 2 秒调用同一回调，由调用方查询快照。回调异常交给 `onError`，不关闭连接。`PrinterInfo.options` 携带平台设备能力键值。

## 0.2 接入变更

- `DEFAULT_URL` 从 `/web` 导入。`DEFAULT_HOST`、`DEFAULT_PORT`、`SOCKET_PATH` 和 `MAX_MESSAGE_BYTES` 从 `/server` 导入。`MAX_MESSAGE_BYTES` 是默认消息上限；实际生效值由服务 `limits.maxMessageBytes` 决定。配对有效期由 SDK 管理。
- `PrintRequest.document` 使用 `PrintDocument` 类型，要求包含页面集合。宿主解释页面内容。
- `limits.maxInFlightRequests` 作用于单条连接，超出的请求得到 `SERVER_BUSY`，服务不再因此关闭连接；`limits.maxPairingAttempts` 按网页来源计数。
- `pair` 的 `account` 含控制字符、行段分隔符或双向控制符时返回 `INVALID_PARAMS`。
- 连接快照新增 `lastClose`；`TransportListener.close(reason)` 在能取得关闭原因时携带该原因。
- 网页 SDK 在本地拒绝超出 `maxMessageBytes` 的请求和无法编码的参数，均返回 `DesktopClientError`。

在仓库根目录运行 `pnpm exec vitest run packages/print-protocol/tests` 验证包内测试。`pnpm protocol:pack` 构建 SDK 并生成 npm 包。Print Studio 的发布清单引用本包的确切版本，发布时先发布该版本的 SDK。
