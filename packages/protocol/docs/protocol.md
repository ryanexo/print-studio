# 协议与扩展

仅支持线上版本 `1`。消息使用 JSON 文本：请求 `{id, method, params}`，响应 `{id, ok, result}` 或 `{id, ok, error}`，事件 `{event, params}`，控制帧使用 `ctl`（`ping`、`pong`、`cancel-req`）。请求 ID 在连接内不得重复。

握手请求包含 `protocol` 版本数组、`extensions`（扩展 ID 到版本）及 `capabilities`（方法和事件名数组）。服务端返回相同版本且双方均声明的扩展、方法和事件，以及消息和在途请求限制、心跳参数。

每个扩展最多声明 256 个方法和 256 个事件；每个运行时最多注册 64 个扩展、总计 256 个方法和事件。`ExtensionContract` 声明命名空间、版本、方法和事件的访问级别及负载编解码。双方保存独立的冻结契约快照；服务端通过 `registerExtension` 同时绑定处理器，接受连接后不能再注册。`client.extensionVersions` 返回匹配的扩展版本；`client.supportedMembers` 只包含这些扩展中双方都声明的方法和事件，不代表已获授权。核心名称空间保留，未知能力不分派。

发送端对方法参数、结果或事件负载调用 `encode`，接收端对线上值调用 `decode`。`jsonPayload(validate)` 适用于线上和运行时使用相同 JSON 形状的负载；需要转换形状时应分别声明两端操作。

`session.authenticate` 接收 `{ credentials }` 并调用宿主认证钩子，由宿主解释凭据。客户端可使用 `authenticate(credentials)` 显式认证，也可提供 `credentials` 在建连时认证。成功响应包含 `{ principal: { id, name? } }`；客户端以 `INVALID_REQUEST` 拒绝结构无效的认证成功响应或握手心跳、预算字段。同一连接认证中或已认证时，重复请求返回 `ALREADY_AUTHENTICATED`。宿主未提供钩子时必须显式启用 `allowUnauthenticated`，此时绑定共享 `local` 主体。

`ProtocolError(code, message, retryAfterMs?, retryable?)` 可携带扩展错误码。服务端给出的重试等待时间和是否可重试标记会传递到客户端抛出的错误；异常未显式转换时返回 `INTERNAL_ERROR`。宿主不能在错误消息中放入凭据或内部堆栈。处理器的 `context.emit` 向该请求所属会话推送；`acceptConnection` 接入成功后返回 `ConnectionHandle`，可读取 `session` 快照、调用 `emit` 推送事件或调用 `close` 关闭连接。配额和连接登记由协议自行管理。事件不持久化，断线期间可能丢失。
