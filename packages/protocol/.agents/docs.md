# 文档关联索引

本包公共契约或行为变更时，对照下表更新 `docs/` 对应页面（路径相对仓库根），遵循根 AGENTS.md 的增量更新规则。

- `docs/reference/protocol.md` — 打印协议：扩展契约、Client / Server、WebSocket 传输（含 `/node`）、会话与请求关联、资源预算

间接关联：`docs/reference/bridge.md` 与 `docs/reference/client.md` 对连接、配对、重连行为的描述依赖本包实现；握手、退避、错误码等变更时复核这两页的相关表述（页面由 bridge 归口维护）。
