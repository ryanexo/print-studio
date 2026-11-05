# 全局异常兜底接入 + 异常化改造方案

## Context

项目错误处理全靠调用点 `catch + store.toast` 样板层层吞错：`command:error` 事件发射后**无人监听**（命令失败止步于 console.error），`document-actions.ts` 4 处 try/catch+toast，`main.ts`/`app.vue` **零全局处理**，自动保存文档损坏时静默重置用户毫无感知。core/parser 其实已在 throw，但被上层 catch 吃掉。

`src/components/error-fallback` 包（`createErrorRuntime` 规则引擎 / Vue errorHandler 适配 / 浏览器全局适配 / `ErrorBoundary` / `SilentException`）恰好补上这条断链。改造思路：**core 抛异常、外壳做展示**——展示策略（toast 规则、降级 UI）是可插拔规则，与项目开闭原则一致；零新增事件发射点（完全符合 AGENTS「发射只在固定位置」）。

## 错误流向（改造后）

```
core/parser: throw DesignerException（领域失败）/ Error（契约违反）
  ↓ 上抛、不再 catch
commands / document-actions / dialogs: 零 try/catch 样板
  ↓
CommandRegistry.execute（已有）catch → emit('command:error')
  ↓
errorHandlingPlugin 桥接监听 → runtime.capture
  ↓ 规则链（可插拔、可替换）
① DesignerException → store.toast(userMessage)（复用现有 toast:shown 管道）
② 意外错误 → 同文案限流通用 toast「操作失败」+ dev console.error 堆栈
其余入口（Vue errorHandler / window error / unhandledrejection / ErrorBoundary）→ 同一 runtime
```

## 改动清单

### 新增

1. **`src/core/errors.ts`** — `DesignerException extends Error`（`userMessage` 用户文案 + `code?` 机器码 + cause）与 `isDesignerException` 类型守卫。纯 TS 零依赖（core 层合规：parser 可 import）。
2. **`src/designer/plugins/error-handling.ts`** —
   - `getErrorRuntime()`：模块单例，`createErrorRuntime({ report })`，report 策略 = dev 下 console.error 保留堆栈、prod 静默（未来接上报零改动）；
   - `errorHandlingPlugin: DesignerPlugin`：setup(ctx) 注册 ① toast 规则（`isDesignerException` → `ctx.store().toast(userMessage, 'error')`，同文案 2s 限流，dev 附 console.warn 现场）② 意外错误兜底规则（限流通用 toast）③ `ctx.events.on('command:error', …)` → `ctx.errors.capture` 桥接；返回解绑函数。
3. **`src/designer/components/ui/fallback-block.vue`** — 边界降级 UI（标题/详情/重试按钮），深色风格对齐现有组件。

### 修改

4. **`designer/context/editor-context.ts`** — `EditorContext` 增 `readonly errors: ErrorRuntime`（类型 import 自 `@/components/error-fallback/core`，纯 TS 入口）；`installDesigner(app)` 中 `installVueErrors(app, ctx.errors)` + `installBrowserErrors(ctx.errors)`（main.ts 不动）。
5. **`designer/plugins/builtins.ts`** — `installBuiltinPlugins` 首位安装 `errorHandlingPlugin`。
6. **`designer/services/document-actions.ts`** — 删除 exportHtml / exportPdf / printDocument / openJson 4 处 try/catch+toast；异常沿命令通道流转（用户可见行为不变，文案由异常携带）；openJson 补 `reader.onerror` → throw `DesignerException('文件读取失败…')`；`warnOnce` 保留（警告非异常）。
7. **`core/document-model.ts`** — 「不是有效的文档 JSON」「文档缺少页面数据」→ throw `DesignerException`（userMessage 面向用户，原信息留 message/cause）。
8. **`parser/html/html-parser.ts`、`parser/pdf/pdf-parser.ts`** — 「文档没有任何页面」→ `DesignerException`。
9. **`designer/stores/editor-store.ts`** — `loadInitialDocument` 的静默 console.warn → `runtime.capture`（自动保存损坏终于有用户提示；capture 是微任务，toast 时 toasts ref 已就绪）。其余 localStorage 偏好类静默 catch **保留**。
10. **`designer/plugins/plugin-manager.ts`** — dispose 清理失败 console.error → `capture`（经 `getContext().errors`）。
11. **`app.vue`** — 根 `<error-boundary>` + 全屏 fallback（错误摘要 + 重载按钮）。
12. **`designer-shell.vue`** — `<canvas-stage>` 与右列（control-panel + layers-panel）各包一层 `<error-boundary>`，fallback 用 fallback-block（例：图层面板渲染抛错 → 面板降级 + 重试恢复，而非白屏）。
13. **`AGENTS.md`** — 事件节后补「异常」约束段：三分类决策树（契约违反→裸 throw / 领域失败→DesignerException / 预期分支→guard+toast 就地处理）、禁止组件内 catch+toast 吞错（有就地 UI 的除外）、异常类定义在 core 策略注册在 designer。⚠️ 此步动约束文件，可否决。

## 明确不动（防过度异常化）

- 引导类 toast（「请先选中…」「至少选 3 个元素」）— 正常交互，非异常；
- 对话框就地表单错误（data-source-dialog `sampleError`、preview-dialog `jsonError` 等）— 有就地展示位，属合理局部处理；
- `pointer-drag` / `core/render/*` 的 catch — 元素级局部降级（占位图优于整块画布崩溃）；
- `CommandRegistry.execute` 返回 boolean + `command:unknown` — 对外契约已收敛，不改为 throw；
- `SilentException` — 只接约定不制造用例（当前代码库无「深 async 链已提示需静默」的真实场景，类型就位按需使用）。

## 约束自查（AGENTS 合规）

- 零新增事件发射点（只监听既有 `command:error`）；错误展示复用 `store.toast` action → 自动派生 `toast:shown`；core 不引 designer/Vue（core/errors.ts 纯 TS）；`if` 带花括号、无隐式返回对象、无 `(await expr).prop` 直接访问。

## 验证

1. `pnpm build` 必过；现有测试（s-form 等）不受影响。
2. dev 手测（控制台）：
   - `window.__designer.errors.capture(new Error('x'))` → 限流通用 toast + dev 堆栈；
   - 打开一个坏 JSON 文件 → toast「文档无法打开…」（走命令通道，无局部 catch）；
   - 临时在 layers-panel 渲染中 throw → 右列面板降级 UI，点重试恢复；
   - `window.__designer.events.on('toast:shown', console.log)` 确认事件流正常派生。
