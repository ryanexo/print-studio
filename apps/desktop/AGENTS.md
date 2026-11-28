# AGENTS.md — 桌面客户端开发入口

本文件用于 Electron 主进程、preload、渲染进程和客户端测试的开发约束。仓库通用约束见[根目录 AGENTS.md](/AGENTS.md)。共享打印文档、设计器与协议能力通过各包公开入口使用。

## 规则目录

修改前阅读以下规则：

- [architecture.md](.agents/architecture.md)：进程分层、服务装配、通信、状态和安全边界。
- [rules.md](.agents/rules.md)：TypeScript、Vue、样式和客户端文案约束。
- [ux.md](.agents/ux.md)：UI / UX 开发规范，覆盖组件选型、界面与交互实现及体验验收。
- [extension.md](.agents/extension.md)：新增 IPC、服务、工作区命令、对话框和协议适配的扩展方式。
- [glossary.md](.agents/glossary.md)：客户端标准术语及代码映射。
- [comment.md](.agents/comment.md)：函数、类型、Vue 组件和 composable 注释约束。

## 核心约束

- 队列通过注入的 `JobStore` 与 `PrintExecutor` 工作；不要在队列中直接绑定 SQLite 或 Electron。任务、尝试和事件的状态写入经 `JobStore.update` 在同一事务内提交。
- `src/main/infrastructure/transport/server.ts` 将信任、配对审批、打印机选择和队列接入协议服务；监听器切换由连接服务管理。
- IPC 方法在共享契约、主进程注册和对应 preload 三处保持一致，并校验发送者。
- 工作区通过 `useDesktopWorkspace` 装配领域 Composable，状态和操作由所属模块管理，宿主操作经由 preload；命令在 `src/renderer/services/commands.ts` 声明。
- 错误记录到诊断日志或通过既有交互状态展示；不得静默吞掉主进程服务错误。

## 验证与文档

- 从仓库根目录用 `pnpm test apps/desktop/src/tests` 运行客户端测试，可进一步指定受影响的测试文件。
- 客户端类型检查使用 `pnpm --filter @printstack/desktop typecheck`；构建及 Electron 冒烟测试使用根目录的 `pnpm desktop:build` 和 `pnpm desktop:smoke`，两者会先构建依赖。
- 客户端用法变更更新 [README.md](README.md)，网页通信契约变更更新 [api.md](api.md)。
