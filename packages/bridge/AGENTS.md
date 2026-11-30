# AGENTS.md — Bridge 开发入口

本文件适用于 `packages/bridge`；通用规则见[根目录 AGENTS.md](../../AGENTS.md)。

- `src/contracts.ts` 声明打印扩展；客户端和宿主通过同一契约校验请求和结果，传输与协商交给 Protocol。
- 根入口提供网页 SDK、共享打印契约及宿主注册接口；`/studio` 通过 Studio 的公共类型和打印目标扩展点接入，保持 Studio 为可选依赖。
- 新增或修改公共能力时同步更新 README，运行 `pnpm test packages/bridge/tests` 和 `pnpm --filter @printstack/bridge typecheck`。
