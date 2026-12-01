# 文档关联索引

本包公共能力或契约变更时，对照下表更新 `docs/` 对应页面（路径相对仓库根），遵循根 AGENTS.md 的增量更新规则。

- `docs/reference/bridge.md` — 网页 SDK、打印契约、宿主注册接口、配对授权流程、错误码、TLS
- `docs/reference/client.md` — createPrintClient / createPrintPlugin、凭据与授权；与 apps/desktop 共同影响，更新时复核桌面端行为

间接关联：`docs/reference/output.md` 与 `docs/reference/renderer.md` 提及 `@printstack/bridge/studio` 的 desktop 打印目标；该插件类型面变更时复核这两页的相关表述。
