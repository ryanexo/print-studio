# AGENTS.md — Print Protocol v2 开发入口

本文件适用于 `packages/print-protocol-v2`；通用约束见根目录 AGENTS.md。

修改前阅读 [.agents/architecture.md](.agents/architecture.md)、[.agents/rules.md](.agents/rules.md) 和 [.agents/extension.md](.agents/extension.md)。

- 协议只管理连接、请求、会话及其他有界临时通信状态；打印机、任务、业务队列、历史和持久化由宿主负责。
- 信任边界、资源预算和扩展注册规则必须保持一致。
- 运行 `pnpm test packages/print-protocol-v2/tests`、`pnpm --filter @printstack/print-protocol-v2 typecheck` 和受影响范围构建；公共契约变更同步更新 README 和 `docs/`。
