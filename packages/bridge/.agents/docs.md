# 文档关联索引

本包公共能力或契约变更时，对照下表更新 `docs/` 对应页面（路径相对仓库根），遵循根 AGENTS.md 的增量更新规则。

- `docs/output/desktop-bridge.md` — 桌面打印桥接接入指南：安装、配对授权、提交打印、任务追踪、幂等恢复与 Studio 集成；与 `apps/desktop` 共同影响，更新时复核桌面端行为
- `docs/api/bridge.md` — 桌面桥接接口 API：createPrintClient、SubmitOptions、PrintSettings、PrintJob、26 个错误码、Studio 插件与 registerPrintClient

间接关联：`docs/output/headless-printer.md`、`docs/api/output.md` 与 `docs/api/printer.md` 提及 `@printstack/bridge/studio` 的 `desktop` 打印目标；该插件类型面变更时复核这些页面的相关表述。
