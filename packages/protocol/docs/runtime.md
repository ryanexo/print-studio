# 运行与资源限制

`ProtocolServer` 默认限制 100 个连接、每连接 32 个请求、全局 256 个扩展处理器、每方法 16 个扩展处理器、5 MiB 消息和 10 MiB WebSocket 发送缓冲。可通过 `limits` 调整；Node WebSocket 的 `maxPayload` 使用同一消息上限。浏览器发送缓冲由 `createWebSocketOpen` 的 `maxSendBufferBytes` 配置。

客户端发送窗口及等待队列只存储临时通信请求；取消排队中的请求会立即释放队列位置。每连接请求数也限制同时进行的握手与认证；协议不会持久化这些状态。默认请求超时 15 秒，连接超时 10 秒；可显式启用自动重连。重连延迟从 `reconnectDelayMs` 开始逐次翻倍，达到 `maxReconnectDelayMs` 后保持上限，连接就绪后重置。重连重新握手和认证，不重发业务请求。

服务端首次心跳在半个至一个探测间隔内随机发出，后续按配置间隔探测。

取消或断线触发处理器 `AbortSignal`。宿主忽略中止时，该处理器仍占用全局预算直到结束；单连接方法并发默认最多占用该连接请求预算减一（最少为一）；方法容量满时仅该方法返回 `SERVER_BUSY`；全局容量满时所有扩展方法返回 `SERVER_BUSY`，握手和认证仍可进行，通信连接保持。请求超时、取消或断线不能证明宿主未执行操作。

Node 适配器默认拒绝所有未在 `allowedOrigins` 中列出的来源，也拒绝缺失 Origin 的请求；`allowNoOrigin` 必须显式开启。Origin 不替代认证。跨网络部署由宿主配置 TLS。

Node 适配器可通过 `authority` 限制升级请求的 `Host`，并允许 `allowedOrigins` 接收白名单或来源判定函数。判定函数抛错时拒绝升级，并通过 `diagnostics` 报告。宿主撤销授权后可调用 `ProtocolServer.disconnectPrincipal(id)` 断开该主体的全部会话。
