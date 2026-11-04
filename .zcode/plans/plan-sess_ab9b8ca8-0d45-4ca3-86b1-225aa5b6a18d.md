# 画布（页面外虚无区域）右键菜单 + PS 同款背景色预设

## Context

当前右键页面/元素有菜单，但右键页面外的灰色虚无区（pasteboard）弹出的是浏览器原生菜单。Photoshop 支持在 pasteboard 上右键切换背景色：默认/黑色/深灰色/中灰色/浅灰色/自定义颜色（带勾选态、跨会话记忆）。本任务在打印设计器中实现同等功能。

现状要点（已勘察）：

- 虚无区 = `canvas-stage.vue:2` 根 div 的 `bg-canvas`（`--color-canvas: #4d4d4d`，main.css:22）；滚动容器在 `canvas-stage.vue:51-60`，无 contextmenu 绑定。
- 页面表面自带菜单但**只 prevent 不 stop**（page-view.vue:30），事件会冒泡到滚动容器 → 画布菜单需用 `closest('.page-surface')` 守卫忽略。
- 右键菜单体系：`store.openContextMenu(x, y, items)` + 全局唯一 `context-menu.vue`（读 store，条目为闭包）；命令化菜单的范式见 `element-renderer.vue:217-240`（`toMenuItem(commands.get(id))`）。
- 每预设一条命令 + checked 勾选态的范式：`builtins.ts:286-298`（`view.pageLayout.${mode}` map）。
- 持久化非文档偏好的范式：`rightPanelWidth`（editor-store.ts:126-152，独立 localStorage key + try/catch）。
- `MenuItemAction.checked` 类型已有但 context-menu.vue 未渲染 ✓（menu-bar.vue:39 有现成渲染惯用法）。
- 颜色选择器可复用：`designer/components/fields/field-color.vue`（page-dialog 在用）。

## 改动清单

### 1. 新建 `src/designer/ui/canvas-background.ts`（预设单一数据源）

```ts
export interface CanvasBackgroundPreset {
  id: CanvasBackgroundId
  label: string
  color: string
}
export type CanvasBackgroundId =
  'default' | 'black' | 'dark-gray' | 'medium-gray' | 'light-gray' | 'custom'
export const CANVAS_BACKGROUND_PRESETS: readonly CanvasBackgroundPreset[] = [
  { id: 'default', label: '默认', color: 'var(--color-canvas)' }, // 保持主题 token 为准
  { id: 'black', label: '黑色', color: '#000000' },
  { id: 'dark-gray', label: '深灰色', color: '#333333' },
  { id: 'medium-gray', label: '中灰色', color: '#5e5e5e' },
  { id: 'light-gray', label: '浅灰色', color: '#a0a0a0' },
]
```

`custom` 不进固定表（颜色来自用户输入）。扩展 = 改这张表/注册同 id 命令替换。

### 2. `src/designer/stores/editor-store.ts`（全局状态唯一来源）

- `DialogState.name` 联合增加 `'canvas-color'`。
- 仿 `rightPanelWidth` 新增一段「画布背景（localStorage 记忆，与文档无关）」：
  - key `print-studio:canvas-background`，存 JSON `{ preset, customColor }`，load 用 try/catch + 校验 preset 合法（未知回退 `'default'`，颜色非法回退 `'#4d4d4d'`）。
  - `canvasBackgroundPreset = ref<CanvasBackgroundId>(...)`、`customCanvasColor = ref<string>(...)`
  - `canvasBackground = computed(...)`：custom → customColor；否则查表 `color`（含 `var(--color-canvas)`）。
  - `setCanvasBackground(preset, customColor?)`：赋值 + 写 localStorage（catch 吞掉）。
  - 全部加进 store 大 return。

### 3. `src/core/events.ts`

- `DesignerDialogName` 增加 `'canvas-color'`（与 DialogState 保持结构化兼容）。
- `DesignerEventMap` UI 区增加：`'canvas:background-changed': { preset: string, color: string }`。

### 4. `src/designer/events/store-event-bindings.ts`（事件只在固定位置发射）

在 stopWatches 数组加一条 watch 派生（状态类事件机制）： `watch` `store.canvasBackground` → `bus.emit('canvas:background-changed', { preset: store.canvasBackgroundPreset, color })`。

### 5. `src/designer/commands/builtins.ts`（行为全是命令，可同 id 替换）

仿 `view.pageLayout.*` map，追加：

- `CANVAS_BACKGROUND_PRESETS.map(...)` → id `canvas.background.<presetId>`，`title` 用预设 label，`checked: () => store().canvasBackgroundPreset === preset.id`，`run: ctx_ => ctx_.store().setCanvasBackground(preset.id)`。**不带 group**（同 `guide.delete`，只进右键菜单不进顶栏）。
- `{ id: 'canvas.background.custom', title: '自定义颜色…', checked: () => preset === 'custom', run: ctx_ => ctx_.store().openDialog('canvas-color') }`。

### 6. `src/designer/components/stage/canvas-stage.vue`

- 根 div：去掉 `bg-canvas`，改 `:style="{ background: store.canvasBackground }"`。
- 滚动容器加 `@contextmenu="onStageContextMenu"`（标尺/定位按钮在根层，不受影响，保持原生行为）。
- 处理器（守卫先于 preventDefault，页面/参考线/元素菜单不受影响）：

```ts
function onStageContextMenu(event: MouseEvent): void {
  // 页面表面（含其内部参考线）自带右键菜单（只 prevent 不 stop，会冒泡至此），虚无区域才归画布菜单
  if (
    event.target instanceof Element &&
    event.target.closest('.page-surface')
  ) {
    return
  }
  event.preventDefault()
  store.openContextMenu(event.clientX, event.clientY, canvasMenuItems())
}
```

- `canvasMenuItems()`：仿 element-renderer 的 `cmd(id)` 范式 → 5 个预设条目、`divider()`、`canvas.background.custom`。

### 7. `src/designer/components/ui/context-menu.vue`（补勾选渲染）

照搬 menu-bar.vue:39-40 惯用法：`checked !== undefined` 时右侧显示 `✓`/空，否则显示 shortcut。现有菜单多数不传 checked，不受影响；元素菜单的锁定/可见性等命令从此可见勾选（与顶栏一致）。

### 8. 新建 `src/designer/components/dialogs/canvas-color-dialog.vue`

以 `guide-dialog.vue` 为模板（teleport + 遮罩 + `v-if="store.activeDialog.name === 'canvas-color'"`）：

- 内容：`<field-color v-model="form.color" />`（复用现有色板+hex 输入）；打开时 seed：preset 为 custom 用当前 customColor，否则用当前预设色（便于微调）。
- 确定 → `store.setCanvasBackground('custom', 规范化颜色)` + `store.closeDialog()`；取消/遮罩点击 → 仅关闭。

### 9. `src/designer/components/designer-shell.vue`

imports + `<canvas-color-dialog />`（挂在 `<guide-dialog />` 之后）。

## 约束对照（AGENTS.md）

- 状态进 store、行为全命令、事件只在 store-event-bindings 发射、无 `if type===` 分支、无 `as any`；模板 kebab-case、代码全展开不缩行。

## 验证

1. `pnpm build` 通过。
2. `pnpm dev` 手测：
   - 虚无区右键 → 出菜单：默认/黑色/深灰色/中灰色/浅灰色/分隔线/自定义颜色…，当前项带 ✓，点击立即生效；
   - 自定义颜色… → 对话框（field-color）→ 确定后画布变色且菜单「自定义颜色」带 ✓；
   - 刷新页面背景色保持（localStorage）；
   - 右键页面表面仍是页面菜单、右键元素仍是元素菜单、标尺/定位按钮区不弹画布菜单；
   - 控制台 `window.__designer.events.on('*', console.log)` 能看到 `canvas:background-changed`。
