# 可选打印契约

`printSubmitContract` 提供 `print.jobs.submit`，输入包含 `content.type`、`content.data` 和可选的 `printerId`、`options`、`idempotencyKey`；结果为宿主返回的对象。

`createPrintContract` 可额外声明打印机查询、任务查询/取消和任务变更事件。客户端与服务端按握手协商的方法和事件交集使用能力。详情和取消请求使用 `{ id }`；查询结果分别包含 `printer`、`printers`、`job` 或 `jobs`，每项至少具有字符串 `id`；任务变化事件至少包含字符串 `jobId`。其他字段、业务错误和事件可通过自定义扩展约定。

协议不选择默认打印机，不创建或保存任务，不管理业务队列、历史、幂等或重启恢复。业务处理器、访问权限、持久化和取消结果均由宿主负责。
