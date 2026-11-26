# 架构约束

本文件是 [AGENTS.md](../AGENTS.md) 的架构细则，适用于 `apps/client`。

## 进程与目录

- `src/main/main.ts` 负责 Electron 启动和运行时装配，`src/main/application/lifecycle.ts` 按注册顺序启动服务并逆序释放。
- `src/main/core/` 放置与 Electron 无关的队列和领域接口；队列通过 `JobRepository`、`PrintExecutor` 注入存储和执行能力。
- `src/main/services/` 提供连接、打印执行、诊断、配对审批和打印机选择等服务；`src/main/storage/` 管理配置、任务和信任持久化。
- `src/main/interaction/` 管理窗口、IPC、对话框和系统通知；窗口角色和可打开的页面在 `window-registry.ts` 注册；`src/main/ipc.ts` 负责把主进程能力映射为受校验的 IPC 方法。
- `src/main/transport/server.ts` 装配 `@printstack/print-protocol/server` 与客户端服务。
- `src/preload/` 是 renderer 的唯一 Electron 桥接边界；`index.ts` 暴露 `desktop`、`interaction`，`dialog.ts` 暴露 `desktopDialog`，`page.ts` 暴露 `interactionPage`。
- `src/renderer/entries/` 和 `src/renderer/styles/` 分别存放渲染入口与公共样式；`src/renderer/workspace/` 按组件、组合函数和工作区逻辑组织主界面，`src/renderer/dialogs/` 负责客户端对话框，`src/renderer/ui/` 提供客户端组件；跨应用的基础界面能力位于 `packages/ui`。

## 状态与通信

- 工作区状态集中在 `useDesktopWorkspace`，组件消费 composable 返回的状态和操作。
- renderer 不直接读写文件、数据库、Electron 或 WebSocket；所有宿主操作通过 preload 暴露的最小接口完成。
- IPC 请求必须经过共享类型、主进程处理器和 preload API；受管页面消息使用 `interactionPage`。
- IPC 请求、单向消息和事件分别声明在 `src/shared/ipc.ts`，主进程校验发送者和请求数据。
- 主题偏好由主进程持久化并通知窗口；任务与连接变更通过事件通知工作区刷新。
- 网页打印请求经 WebSocket 进入连接服务，再由队列持久化并交给执行器；浏览器凭据与客户端信任由协议和 trust store 管理。
- 资源由创建方清理：连接切换关闭旧监听器，窗口或组件销毁解除各自订阅，应用退出停止队列并关闭存储。
- 退出清理期间拦截重复退出请求；窗口管理器先销毁窗口以中断页面加载，再等待打开请求结束。

## 错误与安全

- 业务失败通过既有结果类型、诊断日志或交互消息展示；异常不得在边界层被无理由吞掉。
- preload 使用 `contextBridge`，窗口启用 `contextIsolation` 和 `sandbox`；不得暴露 Electron 对象、原始 IPC 或任意函数执行能力。
- 外部来源、窗口 ID、文件路径和页面数据必须在主进程校验后使用。
