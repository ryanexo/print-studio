# 术语目录

本文件是 [AGENTS.md](../AGENTS.md) 的术语细则，约束 `apps/desktop` 的需求、界面文案、文档和代码命名。代码路径相对于 `apps/desktop`。

| 标准术语 | 英文 / 代码映射 | 含义与边界 |
| --- | --- | --- |
| 桌面客户端 | Desktop Client / `src/main`、`src/renderer` | Electron 应用本体，不指网页设计器或协议包。 |
| 工作区 | Workspace / `src/renderer/layouts`、`src/renderer/pages` | 客户端主窗口的连接、打印机、任务、日志和配置界面。 |
| 主进程 | Main Process / `src/main/` | 负责窗口、IPC、连接、存储和系统打印。 |
| 预加载脚本 | Preload / `src/preload` | 使用 `contextBridge` 暴露受限 API 的安全边界。 |
| 受管页面 | Managed Page / `interaction.window.open` | 由客户端窗口管理器创建并装配主题、标题栏和 preload 的页面。 |
| 连接服务 | Connection Service / `manageConnection`、`createConnectionServer` | 管理本地 WebSocket 监听、协议服务和连接生命周期。 |
| 配对 | Pairing / `pairing-approval`、`trust` | 网页来源获得客户端信任的交互流程。 |
| 打印任务 | Print Job / `PrintJob`、`JobRecord` | 从持久化、渲染到系统打印提交的任务记录。 |
| 执行尝试 | Print Attempt / `DesktopJobAttempt` | 任务每次从渲染开始到结束的一次执行记录。 |
| 任务事件 | Job Event / `DesktopJobEvent` | 任务阶段变化及暂停、恢复、取消请求等操作记录。 |
| 内容快照 | Print Snapshot / `print_snapshots` | 按内容哈希共享的模板、直接打印内容或业务数据，用于重印。 |
| 打印队列 | Print Queue / `createJobQueue` | 串行协调任务持久化、执行、重启恢复和状态更新的服务。 |
| 打印执行器 | Print Executor / `PrintExecutor`、`createElectronExecutor` | 把渲染内容交给 Electron 系统打印能力的适配器。 |
| 工作区命令 | Workspace Command / `workspaceCommands` | 工作区导航和动作的统一描述，不等同于协议方法或 IPC channel。 |
| 诊断日志 | Diagnostic Log / `createDiagnosticLog` | 客户端运行期可展示和记录的诊断信息。 |

客户端界面使用上述标准术语；协议方法、IPC 标识和已有 JSON key 不因文案调整而重命名。
