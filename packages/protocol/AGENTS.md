# AGENTS.md — Print Protocol v1 开发入口

本文件适用于 `packages/protocol`；通用约束见根目录 AGENTS.md。

修改前阅读 [.agents/architecture.md](.agents/architecture.md)、[.agents/rules.md](.agents/rules.md)、[.agents/extension.md](.agents/extension.md) 和 [.agents/docs.md](.agents/docs.md)。

- 协议只管理连接、请求、会话及其他有界临时通信状态；业务实体、队列、历史和持久化由宿主负责。
- 信任边界、资源预算和扩展注册规则必须保持一致。
- 运行 `pnpm test packages/protocol/tests`、`pnpm --filter @printstack/protocol typecheck` 和受影响范围构建；公共契约变更同步更新 README 和 `docs/`（对照 `.agents/docs.md`）。
