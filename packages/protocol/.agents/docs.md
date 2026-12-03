# 文档关联索引

本包公共契约或行为变更时，对照下表更新 `docs/` 对应页面（路径相对仓库根），遵循根 AGENTS.md 的增量更新规则。

- `docs/output/protocol.md` — 自定义通信协议指南：适用场景、扩展契约、客户端/服务端装配与通信安全语义
- `docs/api/protocol.md` — 通信协议接口 API：ClientOptions、ServerOptions、默认预算、Node WebSocket 适配器与全部导出索引

间接关联：`docs/output/desktop-bridge.md` 与 `docs/api/bridge.md` 对连接、配对、重连行为的描述依赖本包实现；握手、退避、错误码等变更时复核这两页的相关表述（页面由 bridge 归口维护）。
