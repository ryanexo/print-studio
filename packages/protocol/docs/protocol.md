# 协议与扩展

线上版本为 `2`。消息使用 JSON 文本：请求 `{id, method, params}`，响应 `{id, ok, result}` 或 `{id, ok, error}`，事件 `{event, params}`，控制帧使用 `ctl`（`ping`、`pong`、`cancel-req`）。请求 ID 在连接内不得重复。

握手请求包含 `protocol` 版本数组、`extensions`（扩展 ID 到版本）及 `capabilities`（方法和事件名数组）。服务端返回相同版本且双方均声明的扩展、方法和事件，以及消息和在途请求限制、心跳参数。

每个扩展最多声明 256 个方法和 256 个事件；每个运行时最多注册 64 个扩展、总计 256 个方法和事件。扩展通过 `ExtensionContract` 声明命名空间、版本、方法参数/结果校验器、事件参数校验器及访问级别。服务端通过 `registerExtension` 一次注册契约和所有处理器。客户端必须注册契约并完成协商，才可调用方法或接收事件；`client.supported` 返回本连接的方法和事件交集。核心名称空间保留，未知能力不分派。

`session.authenticate` 调用宿主认证钩子；客户端可使用 `authenticate(credentials)` 显式认证，也可提供 `credentials` 在建连时认证；同一连接认证中或已认证时重复请求返回 `ALREADY_AUTHENTICATED`。宿主未提供钩子时必须显式启用 `allowUnauthenticated`，此时绑定共享 `local` 主体。

`ProtocolError(code, message, retryAfterMs?, retryable?)` 可携带扩展错误码。服务端给出的重试等待时间和是否可重试标记会传递到客户端抛出的错误；异常未显式转换时返回 `INTERNAL_ERROR`。宿主不能在错误消息中放入凭据或内部堆栈。处理器的 `context.emit` 向该请求所属会话推送；`handleConnection` 返回的连接句柄可用于随后向该会话推送。事件不持久化，断线期间可能丢失。
