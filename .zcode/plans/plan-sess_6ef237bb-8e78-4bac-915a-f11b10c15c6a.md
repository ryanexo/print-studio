# 实施计划：大画布 + Photoshop 级参考线 + 菜单关闭修复

## Context（背景与现状）

探索发现，项目已有相当完整的参考线基础：`Guide` 类型（`core/types.ts:38`）、store CRUD（`editor-store.ts:767-796`）、标尺拖出参考线（`ruler.vue:128-151`）、拖动/拖出删除（`interactions/guides.ts`）、元素吸附参考线（`interactions/snap.ts:41-49`）、显示/清除命令、随文档序列化与 undo。**缺**：锁定、精确位置、新建对话框。滚动方面内容 div 尺寸 = 页面范围 + 40mm padding（`editor-store.ts:255-266`），只有溢出才能滚。菜单 BUG 根因已定位：`menu-bar.vue:77` 用 `closest('.relative')` 判断点击是否在菜单内，而画布容器 `canvas-stage.vue:2` 也是 `div.relative`，点击画布永不关闭。

---

## A. 修复菜单关闭 BUG — `menu-bar.vue`

- 给根 div（L2）加 `ref="rootRef"`；`onGlobalClick` 改为 `rootRef.value` + `contains(event.target)` 判断（参照 `context-menu.vue:62-72` 的正确写法），点击菜单栏外任意位置（画布、右面板、对话框遮罩）都关闭。
- 增加 `keydown` **capture** 监听：菜单打开时按 Esc 关闭并 `stopPropagation()`（阻止 `builtins.ts:142` 的全局 Escape 取消选中命令）。

## B. 天生巨大的可滚动画布

1. **`editor-store.ts`**
   - 新增导出常量 `STAGE_MARGIN_MM = 500`（画布四周留白，mm）。
   - `pageLayouts`：起始偏移由 `STAGE_PADDING_MM` 改为 `STAGE_MARGIN_MM`（三种排列模式同改）。
   - `contentSizeMm`：末端留白改用 `STAGE_MARGIN_MM` → 内容区天生 ≥ (500+页+500)mm，四侧均可滚动。
   - 新增 `pagesBoundsMm` computed：所有页面矩形的并集（内容 mm 坐标），加入 return。
2. **`canvas-stage.vue`** — `fitToViewport()` 重写：改用 `pagesBoundsMm`（加小边距）计算缩放；`nextTick` 后按内容中心滚动居中（滚动量 = `bounds 中心×pxPerMm + 标尺padding(20px，仅 showRulers 时) - 视口一半`）。Ctrl+wheel 锚定缩放（L95-102）基于内容坐标，天然不受影响。
3. **`ruler.vue`** — 允许负刻度（去掉 L71-73 `mmValue < 0` 跳过），使原点左侧 pasteboard 的标尺可用（PS 行为）。

## C. 参考线补齐到 PS 功能

1. **锁定参考线**（全局开关，PS = 锁定全部参考线）
   - `editor-store.ts` settings 加 `guidesLocked: false`；`core/events.ts` 的 `DesignerSettings`（L20-31）同步加字段（`settings:changed` 事件自动广播）。
   - `interactions/guides.ts`：`beginGuideDrag` 入口守卫 `guidesLocked` 时 return（同时覆盖「拖动已有」与「标尺拖出新建」）。
   - `guides-layer.vue`：锁定时去掉 resize 光标、`title="参考线已锁定"`、pointerdown 不启动拖拽。
   - `ruler.vue`：`onPointerDown` 开头锁定守卫。
   - `builtins.ts` 注册命令 `view.toggleGuidesLock`（标题「锁定参考线」，快捷键 `Ctrl+Alt+;` 同 PS，`checked` 反映状态，view 组 order 13 附近）。
   - `options-bar.vue` 吸附开关区加「锁定参考线」`check-toggle`（与现有 `snapToGuides` 开关同模式）。
2. **精确位置 + 新建参考线对话框**
   - `editor-store.ts` `DialogState.name` 联合加 `'guide'`、加 `guideId?: string`；`openDialog` 加第 4 参 `guideId`（沿用现有位置参数风格）。`core/events.ts` `DesignerDialogName`/`DesignerDialogState` 同步。
   - 新文件 `dialogs/guide-dialog.vue`（参照 `page-dialog.vue` 的 teleport + 遮罩 + `@pointerdown.self` 关闭 + watch 回填结构）：**新建模式** = 方向（水平/垂直 select）+ 位置（number mm，clamp 到页面范围）；**编辑模式**（`guideId` 存在）= 仅位置。apply 调 `store.addGuide(...)+pushHistory()` 或 `store.moveGuide(...)+pushHistory()`。
   - `designer-shell.vue` 挂载 `<guide-dialog />`。
   - `builtins.ts` 注册 `view.newGuide`（「新建参考线…」，run: `openDialog('guide', activePageId)`）。
   - `guides-layer.vue` 参考线命中区加 `@dblclick` → `store.openDialog('guide', page.id, undefined, guide.id)`（PS：双击参考线精确移动）。
3. **拖动参考线 Shift 吸附刻度**：`interactions/guides.ts` `onMove` 中 `session.event.shiftKey` 时按 `settings.gridSize` 取整（PS 的 Shift 吸附标尺刻度）。

不需要改 `document-model.ts`（`guidesLocked` 是会话设置不入文档；`Guide` 结构无变化），不需要改 `store-event-bindings.ts`（`guide:*` 映射与 `action:*` 兜底已覆盖，`settings:changed` 自动）。

## 文件清单

| 文件 | 改动 |
| --- | --- |
| `src/designer/components/bars/menu-bar.vue` | 修复关闭逻辑 + Esc |
| `src/designer/stores/editor-store.ts` | `STAGE_MARGIN_MM`、`pagesBoundsMm`、`guidesLocked`、DialogState 扩展 |
| `src/core/events.ts` | `DesignerSettings`/`DesignerDialogName`/`DesignerDialogState` 同步 |
| `src/designer/components/stage/canvas-stage.vue` | fitToViewport 用页面边界并居中滚动 |
| `src/designer/components/stage/ruler.vue` | 负刻度 + 锁定守卫 |
| `src/designer/interactions/guides.ts` | 锁定守卫 + Shift 吸附 |
| `src/designer/components/stage/guides-layer.vue` | 锁定 UI + 双击精确位置 |
| `src/designer/commands/builtins.ts` | 新增 2 个命令 |
| `src/designer/components/dialogs/guide-dialog.vue` | **新文件** |
| `src/designer/components/designer-shell.vue` | 挂载对话框 |
| `src/designer/components/bars/options-bar.vue` | 锁定开关 |

## 验证

1. `pnpm build` 必过。
2. `pnpm dev` + 浏览器（browser-use skill）验证：
   - 打开「文件/编辑」等菜单后点击画布、右面板、面板空白处 → 菜单立即关闭；Esc 也能关闭。
   - 初始加载：页面居中显示，四周（含上/左）有大量可滚动区域；标尺显示负刻度；Ctrl+0 适应窗口仍以页面为准；Ctrl+wheel 缩放锚定不漂移。
   - 参考线：标尺拖出 → 拖动 → 拖出页面删除；双击参考线弹出位置对话框改值；菜单「视图→新建参考线…」建线；Ctrl+Alt+; 锁定后拖动/新建均失效、再按解锁；勾选吸附后拖元素吸到参考线；Shift 拖参考线按网格取整；Ctrl+Z 撤销建线/移线正常。
