# 架构约束

本文件是 [AGENTS.md](../AGENTS.md) 的架构细则，适用于整个项目。下述源码路径均相对于 `../packages/print-studio/src`。

## 分层与依赖

`apps/*` 与 `packages/*` 的 `@/*` 指向各自的 `src/*`；跨包功能通过包的公开入口访问。包内长相对导入使用包级别名。

`core`（框架无关）← `elements` / `designer` / `parser` / `plugins`。依赖只许自上而下：

- `core` 提供框架无关的模型、契约和通用能力。
- `elements` / `designer` / `parser` 复用核心能力，不得将上层实现反向引入核心层。
- `core` / `parser` 禁止引入 `designer` 或 Vue 组件，解析器必须能够脱离设计器使用。
- 可选业务与外部服务集成以独立 package 组织，通过公开插件契约访问宿主能力；主包不得反向依赖业务插件。
- `designer/plugins` 仅存放设计器内置插件、插件管理器和扩展点实现；业务集成插件不得混入该目录。
- 国际化统一通过 `packages/print-studio/src/locales/runtime.ts` 使用全局唯一的 vue-i18n 实例；该共享运行时可在未挂载 Vue 应用时使用，不引入设计器或组件依赖。宿主应用独立管理其 vue-i18n 实例和文案。
- 元素差异通过注册表和能力契约表达，禁止用 `if (type === 'xxx')` 硬编码元素分支。

## 桌面打印客户端

- `packages/print-protocol` 的 `protocol` 定义线上契约，`rpc` 在文本连接上关联请求和分派方法，`sdk` 管理桌面打印会话，`adapters` 接入浏览器和 Node WebSocket。根入口提供契约，`/web` 与 `/server` 装配各自的默认传输。方法声明访问级别，服务端分派时统一校验。
- `apps/client` 的主进程入口负责装配。队列通过注入的接口访问存储和打印执行器，连接服务负责监听器切换与退出，IPC 和 WebSocket 分别适配桌面与网页调用。
- `apps/client/src/preload/` 集中预加载脚本；渲染进程按工作区和对话框组织，共用界面组件位于 `apps/client/src/renderer/ui/`。
- 桌面渲染进程通过受限的 preload API 执行宿主操作。工作区 composable 负责状态和操作编排，界面组件消费其状态和操作。
- 桌面窗口共用设计系统、主题偏好和 `WindowTitlebar`；`interaction.window.open` 创建的受管页面由 preload 装配设计系统和标题栏。客户端界面颜色使用主题语义变量，开发者工具使用原生界面。
- 桌面客户端通过 `@printstack/print-studio/ui` 和 `@printstack/print-studio/design-system.css` 复用表单、按钮组和主题样式；卡片、标题、状态和提示由客户端通用组件提供。对话框原生窗口底色跟随当前主题。
- 网页通过 `@printstack/print-studio/client` 选择独立连接界面或安装设计器插件，插件通过公开面板契约接入。

## 状态管理

- `designer/stores/editor-store.ts` 是编辑器状态的统一聚合入口，各领域子 store 共同构成唯一状态来源。
- 文档数据只存放于 `store.document.data`，页面、元素、参考线、数据源与循环区块不得另存副本；全部文档编辑共享 `store.history`。
- 有效文档至少包含一页，文档工厂与临时文档入口同样校验此约束。`page.active`、`activeId` 与 `activeIndex` 从同一有效活动页派生；无效活动 ID 不写入状态，读取不创建页面。
- 子 store 的依赖通过明确的接口注入，由聚合入口装配；不得在子 store 内调用聚合入口或自行获取其他子 store。文档替换和历史恢复的交互状态清理由聚合入口协调。
- 外部使用命名空间 API，如 `store.guide.add()`、`store.history.undo()`，不保留平铺兼容方法。领域类型与布局常量放在 `designer/stores/types.ts`。
- 持久化编辑默认提交历史；拖拽和连续输入使用 `{ transient: true }`，操作完成后统一调用 `store.history.commit()`；文档加载重置历史，新建文档保留可撤销语义。
- 自动保存监听与延迟任务随所属 store 销毁而清理，聚合 store 销毁时同时销毁所有子 store。
- 新全局状态必须进入 store，不得藏在组件内。
- 组件只通过 action 修改全局状态。
- store 状态保持公开；语义查询用于复用领域规则、提高可读性，不作为访问控制层，不要求所有读取经过查询 API。
- 无参派生值使用 computed；带参查询使用返回函数的 computed getter，不进入 Pinia action 链，不派发 `action:*` 事件。既有 `element.find`、`repeatGroup.find` / `findByElement` 同样属于查询，不再产生查询 action 事件；修改动作的事件保持不变。
- `element.add` 返回文档中的响应式元素引用，与 `element.get(id)` 一致。
- 查询返回当前模型引用，不克隆、不另存业务状态。新查询单项缺失返回 `undefined`，集合缺失返回 `[]`；返回所属页面的 `element.find`、`guide.find` 定位查询使用 `null`。批量元素查询按输入 ID 顺序保留重复项并跳过缺失项；页面查询按文档元素顺序；批量区块查询按输入元素首次遇到的区块顺序去重。
- 扩展通过 `context.store()` 读取状态；读取当前选中元素使用 `ctx.getSelection()`。
- 组件内通过 `useEditorContext()` 获取上下文，避免绕过上下文另建全局直连。

## 事件机制

事件总线使用 mitt，事件类型统一声明在 `core/events.ts` 的 `DesignerEventMap`，命名为 `<域>:<动作>`。

事件发射只允许在以下固定位置：

| 位置 | 职责 |
| --- | --- |
| `designer/events/store-event-bindings.ts` | 从 store 状态与动作派生事件，store 自身零改动 |
| `core/pointer-drag.ts` | 发射 `drag:*` 事件 |
| `CommandRegistry` | 发射 `command:*` 事件 |

禁止在 store 或组件里直接 emit，也不得为扩展另建直连通道。监听使用 `ctx.events.on(...)`，必须保存返回的解绑函数并在卸载时清理。扩展步骤见 [extension-guide.md](extension.md)。

插件生命周期由 `store.plugin.add` / `store.plugin.remove` action 派生；插件管理器不直接发射事件。事件绑定层统一订阅各子 store 的 `$onAction`，泛化动作名称使用 `<子域>.<动作>`，如 `action:guide.add`。子 store 内部需要被观察的组合调用通过 Pinia 的 action 包装保持可观察性。命令插件卸载时清理自身仍持有的命令，保留后续扩展覆盖项并恢复安装前被替换的定义。

## 异常处理

### 分类

先判断错误性质，再选择处理方式：

| 分类 | 处理方式 |
| --- | --- |
| 契约违反 / 编程错误，如未注册的类型 | 裸 `throw new Error`，fail fast |
| 领域操作失败，如文档无效、解析或导出失败，用户需要知道结果 | `throw new DesignerException(userMessage)` |
| 预期分支，如未选中、用户取消、表单校验失败 | 守卫 + `store.ui.toast` 或就地提示，不抛异常 |

领域异常类定义在 `core/errors.ts`，`SilentException` 定义在 `components/error-fallback/exceptions/`；展示策略由 designer 注册，核心层不得依赖展示实现。

### 传播与展示

- 失败统一上抛，由 `errorHandlingPlugin`（`designer/plugins/error-handling.ts`）的规则统一展示。
- 禁止在组件或服务中通过 `catch + toast` 吞错；有就地展示位的表单校验、元素级渲染降级除外。
- 全局错误出口唯一：`ctx.errors`（`ErrorRuntime`）。
- 命令异常经 `command:error` 自动汇入。
- 组件树错误经 ErrorBoundary / Vue errorHandler 汇入。
- 独立异步任务，如定时器、回调，显式调用 `ctx.errors.capture(...)`。
- 深异步链中已提示过、无需上报的中止使用 `SilentException`。
- 展示策略通过规则扩展，不修改内核，具体方式见 [extension-guide.md](extension.md)。
