# 扩展指南

本文件是 [AGENTS.md](../AGENTS.md) 的扩展细则，适用于 `apps/desktop`。

## 主进程能力

- 新增宿主能力先判断是否属于现有服务、interaction manager 或队列；通过接口注入并在对应的 `src/main/application/` 装配模块注册；声明直接依赖，并为资源注册释放函数。
- 新增 IPC：更新 `src/shared/ipc.ts` 和相关 API 类型；工作区与受管页面处理器在 `src/main/interaction/ipc/` 对应领域注册，在对应 preload 中暴露最小 API。
- 新增网页通信能力遵循 `@printstack/bridge` 的业务契约和 `@printstack/protocol` 的服务、权限和消息契约，不在客户端自定义平行协议。
- 新增持久化能力通过 storage 模块提供 repository/store 接口，服务和队列依赖接口而不是 SQLite 实例。

## 工作区与交互

- 新增 `t-table` 时从 `@/renderer/components/table-config` 引入 `commonTableConfig`，通过 `v-bind` 应用共享默认值；列和业务交互由各表格定义。

- 新增导航或快捷操作在 `src/renderer/services/commands.ts` 声明，工作区统一分发；不要在组件中散落全局 keydown 分支。
- 工作区状态、刷新与副作用放入 `src/renderer/composables/workspace/` 下对应领域的 Composable，订阅和定时器由同一模块清理。`useDesktopWorkspace` 仅注入依赖和装配能力；选择、校验、执行、反馈等有独立职责的步骤分别实现。工作区专属视图放入 `src/renderer/layouts/workspace/`。
- 新增对话框复用 `src/renderer/dialogs/` 的 TDesign 容器及队列；通过工作区 `useInteraction()` 使用 `dialog.open` / `dismiss` 和请求 ID 主动撤回请求。对话框面板挂载成功后才禁用背景；渲染失败按取消结算并提示，队列继续处理下一项。打印参数与预览使用已注册的独立模态打印窗口。
- 工作区背景中的 TDesign `Popup` 及基于它的控件沿用默认挂载配置，由 `WorkspaceBackground` 统一承载。对话框面板挂载成功或命令面板打开时，背景浮层隐藏并停止交互。工作区对话框及其遮罩位于背景外；对话框内部浮层仍可挂载到 `body`。
- 桌面端和 Print Studio 各自安装并使用 Vue 和 TDesign。桌面控件从本地 UI 入口或桌面依赖导入，不把 Print Studio 的 Vue 组件或 Composable 接入桌面组件树。跨包交互通过打印 API、独立挂载接口或样式入口。
- 新增窗口能力复用 `window-manager`、`interaction.window` 和受管页面 preload，不直接调用 `BrowserWindow`；可打开的页面在 `window-registry.ts` 注册。受管页面可复用 `mountManagedPageChrome` 挂载标题栏，Preload 只提供标题栏所需的白名单操作和状态。
- 新增文案放入 `src/renderer/locales/{locale}/{pathNamespace}.json` 对应的命名空间文件，并通过 `trans` 或响应式 i18n 使用。
- 新增设置区块从 `@/renderer/components` 引入 `SettingsSection`，正文用默认插槽，标题旁操作用 `actions` 插槽；正文不需要逐项分隔时传 `:divided="false"`；需要持续保留的区块级错误用 `error` 显示，监听 `dismiss-error` 清除；即时应用的设置回退无效修改时通过 `message.error` 提示。每个设置项统一使用 `SettingsItem`，通过默认插槽放入任意 TDesign 或自定义控件，并使用插槽提供的 `labelId`、`descriptionIds` 关联控件；标签旁的辅助操作放入 `label-actions` 插槽，不放在标签内部。区块可指定默认 `layout`，设置项可覆盖；`stacked` 让标签与控件上下排列。加载与重试可复用 `SettingsLoadState`；读取、校验和保存仍由调用方负责。

## 测试

- 队列、服务和 manager 优先使用依赖注入做单元测试；renderer 工作区行为使用现有 Vitest 配置。
- 新增 Electron 端到端测试时，复用 `tests/desktop-fixture.ts` 提供的独立客户端和用户数据目录。
- 涉及连接、配对、IPC、队列或窗口生命周期时，补充对应 `src/tests/` 测试，并覆盖失败和清理路径。
