# AGENTS.md — Print Protocol 开发入口

本文件适用于 `packages/print-protocol`。仓库通用约束见[根目录 AGENTS.md](../../AGENTS.md)。

## 规则目录

修改前阅读以下规则：

- [architecture.md](.agents/architecture.md)：分层与依赖、公开入口、信任边界和资源归属。
- [rules.md](.agents/rules.md)：运行时校验、错误处理和 TypeScript 注释约定。
- [extension.md](.agents/extension.md)：方法、事件和适配器的扩展与验证。

细则中，**MUST** 表示必须遵守，**MUST NOT** 表示禁止，**SHOULD** 表示默认遵循，偏离时应在变更说明中说明理由，**MAY** 表示可选。

## 验证与文档

- 从仓库根目录用 `pnpm test packages/print-protocol/tests` 运行包内测试，可进一步指定受影响的测试文件。公开契约变更按实际影响补验直接调用方。
- 包内类型检查使用 `pnpm --filter @printstack/print-protocol typecheck`；构建使用 `pnpm --filter @printstack/print-protocol build`。检查范围遵循仓库执行要求。
- SDK 公开入口、选项或接入行为变更更新 [README.md](README.md)；线上信封、方法、事件、版本和错误码变更更新[桌面打印连接 API](../../apps/client/api.md#websocket-协议)。默认值、方法表和现行行为不另抄到规则细则。
