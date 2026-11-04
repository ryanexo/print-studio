# AGENTS.md — 开发约束

核心要求：**高度抽象、高度可插拔、可替换、可扩展**。新功能 = 注册新东西（开闭原则），不修改现有文件。详细架构见 README「扩展架构」章节。

语法要求：

1. `if` 语句必须使用 `{}`，禁止省略花括号或将条件与执行语句写在同一行。
2. 禁止箭头函数隐式返回对象，必须使用函数体和显式 `return`。
3. 不同逻辑块之间必须适当增加空行，保持代码结构清晰。
4. 变量、函数及参数必须语义明确，尤其是动作类函数和条件类变量；遵循社区通用命名规范。
5. 禁止嵌套三元表达式，复杂条件使用 `if/else` 或 `switch`。
6. 禁止直接访问 `(await expr).prop` 或调用其方法。必须先将 `await` 结果保存到变量或常量，再访问其属性或调用方法。

## 分层

`core`（框架无关）← `elements` / `designer` / `parser`。依赖只许自上而下，core/parser 禁止引入 designer 或 Vue 组件。

## 状态

`designer/stores/editor-store.ts` 是全局状态唯一来源。新全局状态必须进 store，不藏在组件里；组件只调 action 修改。扩展经 `context.store()` 读取。

## 事件（mitt）

- 事件类型统一声明在 `core/events.ts` 的 `DesignerEventMap`，命名 `<域>:<动作>`。
- 发射只在固定位置：`designer/events/store-event-bindings.ts`（store 状态与动作的派生，store 自身零改动）、`core/pointer-drag.ts`（drag:_）、`CommandRegistry`（command:_）。禁止在 store/组件里直接 emit。
- 监听用 `ctx.events.on(...)`，必须保存返回的解绑函数。

## 命令

一切快捷键、菜单、右键菜单动作都是命令（`designer/commands/`，内置命令见 `builtins.ts`）。新增/修改行为 → `ctx.commands.register(...)`，同 id 替换内置。**禁止**在组件里硬编码 keydown 分支或菜单回调直调 store；`designer-shell.vue` 只保留 typing/空格守卫 + 命令分发。

## 插件

一组相关扩展打包为 `DesignerPlugin`（`designer/plugins/`），`setup(ctx)` 返回清理函数，可 `plugins.dispose(name)` 卸载。需要全局读取选中元素用 `ctx.getSelection()`；组件内取 context 用 `useEditorContext()`。

## 禁止

绕过事件/命令/插件系统另搞直连；`if (type === 'xxx')` 硬编码元素分支；`as any` 绕过契约类型。

## 验证

`pnpm build` 必过；dev 控制台 `window.__designer.events.on('*', console.log)` 观察事件流。
