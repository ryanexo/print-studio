# 桌面打印连接 API

## 网页 SDK

使用 `@printstack/print-client` 提交模板、HTML 或 PDF，查询打印机及任务。接入示例见 [Print Client SDK](../../packages/print-client/README.md)。

## WebSocket 协议

桌面监听 `ws://127.0.0.1:17890/v2`，启用 TLS 时使用 `wss:`。升级校验请求的 `Host` 和 `Origin`。允许 HTTPS 来源及本机回环 HTTP 来源，启用白名单后须精确匹配。协议握手、信封及通信限制见 [Print Protocol v2](../../packages/protocol/docs/protocol.md)。

握手协商 `print-client` 扩展版本 2。首次调用 `print-client.pair` 提交 `{ account, code? }`，经桌面审批获得 `{ token }`。桌面「配对方式」为「确认授权」时 `code` 可省略；为「配对码」时必须携带桌面生成的一次性六位码，缺码返回 `PAIRING_CODE_REQUIRED`，码错误、过期、尝试超限或已使用返回 `PAIRING_INVALID`。配对码校验通过后仍会弹出确认，批准后发放令牌。调用 `session.authenticate` 时将令牌置于 `credentials.token`。令牌绑定来源和桌面信任记录。撤销会删除授权并断开该主体的会话。

| 认证后方法 | 参数 | 结果 |
| --- | --- | --- |
| `print-client.submit` | `copies`、`input`、`idempotencyKey`、可选 `printerId` 和 `options`，以及二选一的 `document` 或 `content: { type, data }` | 已接收的任务快照 |
| `print-client.printers` | `{}` | 带 `id` 的打印机列表 |
| `print-client.get` | `{ id }` | 当前授权下的任务快照 |
| `print-client.list` | 可选 `limit` 和 `status` | 当前授权下的任务列表 |
| `print-client.cancel` | `{ id }` | 更新后的任务快照 |

直接内容的 `type` 为 `html` 或 `pdf`，`data` 是 Base64 编码的 UTF-8 HTML 或原始 PDF。打印参数复用宿主的 `PrintSettings`，支持预览或静默、纸型、方向、双面、灰度、页码和缩放。宿主根据当前队列限制校验份数和页面数。任务以信任记录隔离，同一主体以相同去重键和原始请求再次提交时，返回已接收任务的当前快照，即使桌面端已修改打印参数。任务已被历史淘汰时，同键提交仍可返回已保存的收据。

预览模式在桌面客户端的模态打印窗口中设置参数并确认；用户修改的打印机、份数和参数写回同一任务，关闭窗口则取消任务。模板和数据使用 HTML 预览并直接交给系统打印；输出 PDF 时可选择系统 PDF 虚拟打印机。网页提交提供 `printerId` 时，优先使用该设备。省略时，预览优先预选客户端默认打印机，静默打印按客户端的设备设置选择。静默目标不可用或未设置时，客户端会在存在可用设备的情况下请求用户为本次选择。用户取消时提交返回 `PRINTER_SELECTION_CANCELLED`。无可用设备或显式指定的 `printerId` 不可用时返回 `PRINTER_UNAVAILABLE`。

主要错误码包括 `CONNECT_FAILED`、`AUTHENTICATION_REQUIRED`、`AUTHENTICATION_FAILED`、`PAIRING_CODE_REQUIRED`、`PAIRING_INVALID`、`PRINTER_UNAVAILABLE`、`PRINTER_SELECTION_CANCELLED`、`INVALID_PARAMS`、`MESSAGE_TOO_LARGE`、`IDEMPOTENCY_CONFLICT`、`QUEUE_FULL`、`JOB_NOT_FOUND`、`JOB_NOT_CANCELLABLE`。可重试的语义：`PAIRING_CODE_REQUIRED` 携带有效配对码重发即可；`PAIRING_INVALID` 需在桌面重新生成配对码后再试；`QUEUE_FULL` 可稍后重试；`IDEMPOTENCY_CONFLICT` 不可重试，须换新的去重键。模板不支持时，队列记录失败及诊断。终态 `submitted` 表示系统队列已接收。
