# 运行与资源限制

`Server` 默认限制 100 个连接、每连接 32 个请求、全局 256 个扩展处理器、每方法 16 个扩展处理器和 5 MiB 消息。可通过 `limits` 调整；Node WebSocket 的 `maxPayload` 使用同一消息上限。

两端各自执行每连接发送缓冲预算，默认 10 MiB，不参与握手协商。客户端通过 `Client` 的 `maxSendBufferBytes` 配置，服务端通过 `limits.maxSendBufferBytes` 配置。每次发送前，运行时检查 `TextTransport.bufferedBytes()` 返回的积压加上本帧序列化后的 UTF-8 字节数；等于上限仍可发送，超限则不发送该帧并关闭连接，客户端未决请求以 `CLOSED` 失败。浏览器和 Node WebSocket 报告底层 `bufferedAmount`，同步回环返回 `0`。自定义传输须同步返回非负安全整数，并在 `send()` 返回前登记新增积压；直接使用适配器而不经过运行时时，不应用此预算。

每条客户端连接拥有独立的发送窗口和等待队列；取消排队立即释放队列位置，断线时该连接的等待和未决请求全部失败。每连接请求数也限制同时进行的握手与认证。默认请求超时 15 秒，连接超时 10 秒，涵盖传输打开、握手与自动认证；超过建连时限时，`connect()` 以本地 `REQUEST_TIMEOUT` 失败。关闭后可立即重新 `connect()`，不必等待旧的打开器或凭据提供函数完成。也可显式启用自动重连：延迟从 `reconnectDelayMs` 开始逐次翻倍，到达 `maxReconnectDelayMs` 后保持上限，连接就绪后重置。重连重新握手和认证，不重发业务请求。

自定义传输在订阅返回后交付消息；若连接已终止，可在订阅时同步通知关闭，运行时会立即解除订阅。服务端首次心跳在半个至一个探测间隔内随机发出，后续按配置间隔探测。

客户端可用 `subscribeState(listener)` 订阅后续连接状态变化，返回函数可解除订阅。需要按协商结果决定是否认证时，可用 `prepareSession({ authenticate, extensionVersions, signal })` 在握手成功后、进入 `ready` 之前准备会话。准备阶段受同一个连接超时和中止信号约束；钩子提供的认证操作只能在该阶段调用，就绪后请用 `Client.authenticate()`。其与 `credentials` 同时配置时先处理 `credentials`，通常只用其一。

取消或断线触发处理器 `AbortSignal`。宿主忽略中止时，该处理器仍占用全局预算直到结束；单连接方法并发默认最多占用该连接请求预算减一（最少为一）；方法容量满时仅该方法返回 `SERVER_BUSY`；全局容量满时所有扩展方法返回 `SERVER_BUSY`，握手和认证仍可进行，通信连接保持。请求超时、取消或断线不能证明宿主未执行操作。

Node 适配器默认拒绝所有未在 `allowedOrigins` 中列出的来源，也拒绝缺失 Origin 的请求；`allowNoOrigin` 必须显式开启。Origin 不替代认证。跨网络部署由宿主配置 TLS。

Node 适配器可通过 `authority` 限制升级请求的 `Host`，并允许 `allowedOrigins` 接收白名单或来源判定函数。判定函数抛错时拒绝升级，并通过 `diagnostics` 报告。宿主撤销授权后可调用 `Server.disconnectPrincipal(id)` 断开该主体的全部会话。
