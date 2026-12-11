# 扩展指南

本文件是 [AGENTS.md](../AGENTS.md) 的扩展细则，适用于 `packages/print-studio` 包。省略 `src/` 的包内源码路径相对于 `src/`。

## 扩展入口

- 修改前审视已有注册表、上下文和相似能力，优先复用或扩展现有机制。
- 一组相关扩展打包为插件，通过上下文访问事件、命令、状态及注册表；业务集成优先使用 `PluginDefinition` 和受权限约束的 `PluginContext`。
- 不得绕过事件、命令、插件系统另建直连。
- 分层、状态与异常传播边界见 [architecture.md](architecture.md)。

## 插件

- 设计器内置插件、插件管理器和扩展点位于 `designer/plugins/`；业务与外部服务集成插件位于独立 package。
- 每个业务插件集中放置其客户端、插件实现、类型和就近测试，并通过 package 入口暴露。
- 业务集成实现 `PluginDefinition`，通过 `manifest` 声明标识、版本、API 版本和权限，`setup(ctx)` 接收 `PluginContext`。`DesignerPlugin` 保留给需要完整 `EditorContext` 的内置插件。
- 使用 `ctx.plugins.use(...)` 安装插件。
- 在 `setup(ctx)` 中注册相关能力，并返回清理函数。
- 使用 `ctx.plugins.dispose(name)` 卸载插件；清理函数负责释放监听及其他插件持有的资源。
- `PluginContext` 通过 `ctx.document`、`ctx.events`、`ctx.commands` 等受权限约束的能力访问宿主，不提供 store 直连。
- 内置 `DesignerPlugin` 读取全局状态使用 `ctx.store()`，读取选中元素使用 `ctx.getSelection()`；store 按领域访问，如 `ctx.store().guide.add(...)`、`ctx.store().history.undo()`，文档模型从 `ctx.store().document.data` 读取。扩展不得直接实例化领域子 store。
- 组件内获取上下文使用 `useEditorContext()`。

## 命令、快捷键与菜单

- 一切快捷键、菜单、右键菜单动作都是命令。
- 命令目录：`designer/commands/`，内置命令见该目录的 `builtins.ts`。
- 新增或修改行为使用 `ctx.commands.register(...)`；同 id 注册可替换内置命令。
- 声明 `shortcut` 配置快捷键，使用 `group` / `order` 配置顶部菜单分组与顺序。
- 声明 `segment: { id, label, icon? }` 将同组相关命令合并为一行分段选择器；通过 `checked` 表达选中态，点击后保持菜单展开。
- 禁止在组件中硬编码 keydown 分支，禁止菜单回调直接调用 store。
- `designer-shell.vue` 通过 `useCommandShortcuts` 接入快捷键；按键状态统一使用 VueUse `useMagicKeys`，输入 / 弹窗守卫、空格平移及命令分发集中在该 composable 中。
- 按键匹配统一复用 `composables/use-keyboard-shortcuts` 的 `useKeyboardShortcuts`，全局命令由 `useCommandShortcuts` 适配；弹窗、菜单、内联编辑等局部键盘交互声明作用域和回调，不自行监听键盘事件。局部交互不得穿透到全局命令；通用组件不得依赖设计器上下文。

## 设计器对话框

- Schema 表单使用内置 `select` 控件；手写表单下拉框复用 `PopupLayerSelect`，使弹层挂载在当前设计器的样式作用域内并参与层级管理。需要自定义弹层行为的控件可通过 `usePopupLayer` 接入。
- 参与弹窗栈的组件通过 `DialogSessionHost` 按会话 ID 挂载，使用 `useDialogSession` 读取参数、判断可见性及确认或取消。筛选和未提交表单留在原会话组件中，不在返回时重新初始化。
- `store.ui.dialogs.open(name, props)` 在当前编辑上下文替换旧对话框链；`push(name, props)` 挂起父会话并返回结果 Promise。用 `confirm(sessionId, value)` 或 `cancel(sessionId)` 结束当前会话；异步操作须在等待前捕获会话 ID。Promise 在恢复有效父会话后完成，结果为 `confirmed`、`cancelled` 或带原因的 `aborted`，取消和中止均不抛异常。
- 命令若只负责打开对话框，不返回结果 Promise，以保持打开后的 `command:after` 时序。需要结果的流程可以直接 `await store.ui.dialogs.push(...)`。
- 跨画布编辑使用 `store.navigation.enterTemplate(id)`；返回的句柄可等待 `result`。关闭模板设置不会结束模板编辑；在模板编辑结束时才恢复画布、有效选区及仍有有效目标的父对话框。文档替换和编辑器销毁会中止待处理会话。可最小化的导出任务不进入此栈。

## 工具提示栏

- 工具提示栏由设计器统一渲染并固定预留高度；提示内容不得由画布覆盖层或外壳插槽另建提示条。
- 元素工具通过 `ElementDefinition.toolHints.create` / `toolHints.edit` 声明创建及单选编辑提示，由工具清单提供；未声明时使用通用提示。普通工具提示不使用插件覆盖扩展点。
- 插件临时接管提示使用 `designer.tool.hint` 扩展点（`apiVersion: '1.0'`，需要 `panels` 权限），贡献值为返回 `string | undefined` 的函数。按 `order` 从小到大取首个非 `undefined` 结果；返回 `undefined` 让出，空字符串清空提示，移除贡献或卸载插件后恢复后续贡献或默认提示。

## 模板库

- 「文件 > 模板库」由 `designer/plugins/template-library.ts` 注册命令 `file.templateLibrary`（打开对话框）与 `templateLibrary.apply`（加载并替换当前文档）；同 id 注册可替换行为。
- 模板按来源（`TemplateLibraryProvider`）聚合，契约见 `designer/template-library/types.ts`；通过 `ctx.templateLibrary.register(provider)` 注册，返回注销函数，纳入插件清理函数。同 id 后注册者覆盖前者。
- 条目 `TemplateLibraryEntry` 列表阶段只含元信息，文档在 `load()` 时惰性加载；加载失败抛 `DesignerException`。单个来源失败不影响其他来源，错误经 `ctx.errors.capture(...)` 统一上报。
- 远程来源使用 `createRemoteTemplateProvider({ id, title, manifestUrl, headers?, fetcher? })`，清单格式为 `{ templates: [{ id, name, description?, category?, document? | url? }] }`；`url` 相对清单地址解析，`fetcher` 可注入鉴权或代理。
- 内置模板在 `designer/template-library/builtin-templates.ts` 中以内置来源提供，日期等动态内容使用文档变量（如 `$document.now`），不硬编码。
- 模板库界面文案位于 `designer.templateLibrary.*`。

## 事件

- 新增事件先在 `core/events.ts` 的 `DesignerEventMap` 中声明类型，命名为 `<域>:<动作>`。
- store 派生事件在 `designer/events/store-event-bindings.ts` 扩展，不修改 store 发射事件。
- 新增领域子 store 时在聚合入口装配，并纳入事件绑定层的子 store 订阅目录。泛化事件使用 `action:<子域>.<动作>`，如 `action:history.undo`；现有语义事件名称保持稳定。
- 拖拽与命令事件分别由 `core/pointer-drag.ts`、`CommandRegistry` 发射，不得在组件中补发。
- 使用 `ctx.events.on(...)` 监听事件，保存返回的解绑函数，并纳入插件清理函数。
- 事件流验证：dev 控制台执行 `window.__designer.events.on('*', console.log)`。

## 元素与解析器

- 复合属性包含多个子字段时，使用 `InspectorField.presentation: 'group'`，由通用 `designer-field-group.vue` 渲染分组标题，子项沿用 `DesignerField` 默认标签宽度；需要独立内部布局时使用 `'inset'`，以带边界的容器分隔。手写表单复用同一组件，使用 `variant="plain"` / `"inset"`，不另写局部标题、缩进或标签宽度补丁。
- 表单区块通过 `FormBlock` 的 `actions` 插槽放置标题栏操作。操作逻辑由区块内的控件持有时，用 `form-block-action.vue` 将按钮挂到最近的区块标题栏。
- 复合表单控件通过 `registerInspectorControl` 的可选搜索回调贡献子页结果；工作区只分发字段键及路径，由对应控件解析。
- 可展开的表单子区标题统一复用 `designer/components/ui/section-disclosure.vue`。摘要通过 `summary` 传入，删除等独立操作放在 `actions` 插槽中；需要协调多个子区的展开状态时，绑定 `open`。
- `DesignerForm` 的数字、下拉和单行文本控件默认分别使用 `short`、`long`、`text` 宽度档位；`DesignerField` 中通过控件的 `data-control-width` 选择 `short`、`medium`、`long`、`text` 或 `full`，带操作按钮的字段可使用 `control-width` 控制输入和按钮的整体排列。表单或字段宽度不超过 240px 时控件占满可用空间；表达式、长文本等需要空间的场景可保留满宽，组合控件可复用对应的 `--designer-control-width-*` 变量。
- 新元素复用 `ElementDefinition` 契约，参考 `elements/definitions/rect-element.ts`，在 `elements/index.ts` 注册。
- 内置元素定义不导入 Vue 预览组件，设计器预览由 `designer/plugins/element-previews.ts` 装配到各工作区的内部预览注册表，保证元素定义和解析器不暴露 Vue 组件。未绑定内部预览的元素由画布显示通用轮廓。依赖插件创建的元素通过 `toolEnabled: false` 关闭默认创建工具，由插件在作用域内调用 `ctx.canvas.registerElementTool(type)` 启用。
- 内置元素的专用创建与编辑覆盖层在 `designer/components/stage/use-element-surfaces.ts` 按元素类型装配，由页面组件挂载。
- 预览组件只定义图形及几何命中区；锁定、草稿及工具模式下的交互权限由 `element-renderer.vue` 统一控制，覆盖子级显式声明的 `pointer-events`，各预览不得重复实现权限判断。
- 锚定在画布对象上方、需要随画布同比例缩放的控件，统一复用 `designer/components/stage/canvas-control-style.ts` 的 `canvasControlStyle`，以 `pxPerMm` 计算缩放比例，并指定左侧或右侧锚点。控件的基准尺寸及与锚点的间距按 100% 缩放时的 CSS 像素定义；不对设计器面板或固定屏幕尺寸的操作柄应用该规则。
- 元素专属结构化绑定通过 `ElementDefinition.resolveBindings` 声明，返回求值后的 `props` 与可选 `skipKeys`，避免通用表达式解析重复处理已生成的数据。
- 节点矩形不足以表达排版边界时，在元素定义中实现 `getLayoutBounds(node)`，返回页面毫米坐标中的轴对齐包围盒。循环区块、跟随块、对齐、吸附和多选整体包围盒共用核心排版边界计算。局部绘制边界随节点宽高同步缩放的元素，可声明 `useLayoutBoundsForSelection: true` 供悬停框和单选框复用。
- 元素差异通过定义及能力钩子表达，禁止添加 `if (type === 'xxx')` 分支。
- 元素属性统一通过 `core/element-props.ts` 合并 `createProps()` 默认值并执行 `normalizeProps`；创建、导入与输出共用。缺失及 `undefined` 使用默认值，嵌套配置由元素的幂等 `normalizeProps` 补全；输出必须在资源收集、尺寸测量与 worker 分发之前归一化，不在组件或字体处理器中另设默认值。
- 内置解析器按完整版本号放在 `parser/v<版本号>/`；初始版本的 HTML、PDF 和文档准备逻辑位于 `parser/v1.0.0/`。归一化、资源准备及核心渲染能力仍为共享逻辑，修改时须评估对各版本的影响。
- 内置解析器统一在 `parser/registry.ts` 装配；自定义解析器实现 `DocumentParser` 接口，通过 `DesignerOptions` / `PrinterOptions` 的 `parsers` 或共享 `resources` 注册。国际化统一复用 `src/locales/runtime.ts` 的全局 vue-i18n 实例；该依赖不要求挂载 Vue 应用。
- 解析器只依赖核心契约与渲染能力，不依赖设计器或 Vue 组件。
- 注册机制、能力说明和使用示例见官方文档「插件与扩展」章节（`/studio/plugins-and-extensions`）。

## 异常展示策略

- 新增异常类型采用「新异常类 + 新展示规则」，不修改错误处理内核。
- 领域异常类定义在 `core/errors.ts`，`SilentException` 定义在 `components/error-fallback/exceptions/`；由 designer 注册展示策略。
- 展示规则通过 `errorHandlingPlugin`（`designer/plugins/error-handling.ts`）统一生效。
- 新增命令沿用 `command:error` 自动汇入机制；独立异步任务显式调用 `ctx.errors.capture(...)`。
- 分类、预期分支及 `SilentException` 的使用遵循 [architecture.md](architecture.md)「异常处理」。
