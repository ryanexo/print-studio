# 「模板(主页)」系统 + 页面面板 + 面板状态管理

## Context

本项目是打印模板设计器（Vue3 + Pinia + TDesign，core 层框架无关、注册表驱动）。用户需要类似 Adobe InDesign「主页」的能力：页面必须应用某个模板，模板统一样式/元素/页眉页脚/背景；配套页面面板、批量应用对话框、仿 Adobe 的面板折叠/悬浮/吸附。

现有可复用机制：`RepeatGroup`（文档级可选数组 + 宽容反序列化先例）、`page-store.copy`（克隆先例）、`document-expand` 静态元素跨页复制（模板元素随延续页自动重复的通道）、`ui-store` localStorage 持久化先例、`form-block` 面板标题条、命令/事件/插件扩展体系。用户已确认语义：**元素/参考线/背景全部实时引用**（改模板→所有应用页立即更新，模板元素渲染在页面元素下方、页面上不可交互）；**画布编辑模式**编辑模板；页面面板用**简洁列表行**；面板状态作用于**右侧三面板**。

术语约定：UI 文案「模板」，代码标识 `PageTemplate`/`template-*`（与既有"文档即打印模板"概念在注释中区分，不改既有 API 命名）。

## 一、核心层（core，禁止引入 Vue/designer）

**`src/core/types.ts`**
```ts
export interface PageTemplate {
  /** 模板背景；缺省 = 页面沿用自身背景（实时生效）。空白模板初始无背景 → 旧文档兼容 */
  background?: string
  /** 内置空白模板：不可删除 */
  builtin?: boolean
  id: string
  name: string
  /** 模板内容容器：元素/参考线/编辑画布尺寸。复用 PageNode 以复用全部元素编辑与反序列化能力 */
  page: PageNode
}
```
- `PrintDocument` 增加 `templates?: PageTemplate[]`；`PageNode` 增加可选 `templateId?: string`（缺省 = 空白模板）。

**`src/core/document-model.ts`**
- `BLANK_TEMPLATE_ID = 'template-blank'` 常量；`createBlankTemplate()`（builtin、空元素、无 background、画布 210×297）；`createTemplate(name, size?)`。
- 容器抽象：`findElementContainer(doc, pageId)`（先 pages 再 templates[].page，约定 template.page.id === template.id）、`iterateElementContainers(doc)`。
- `findElement` 扩展为搜索模板容器（元素编辑自动覆盖模板）。
- 新增 `resolveDocumentTemplate(doc, page)`（解析 templateId→模板，悬空/空白返回 undefined）与 `resolvePageTemplates(doc): PrintDocument`（物化：每页 `elements = [...模板元素深拷贝(新id), ...页面元素]`、background = `template.background ?? page.background`、剥离 templateId 保证幂等）。
- `createSeedDocument` 附带空白模板；`deserializeDocument` 新增 `deserializeTemplates`（宽容校验、容器 page 走 `deserializePage`、强制补空白模板、页面 templateId 缺省/悬空归空白）。

**`src/core/document-expand.ts`**：`expandDocument` 入口先 `resolvePageTemplates` —— 模板元素成为静态元素，延续页经既有 carryStatics 自动携带（页眉页脚每页重复免费获得）。

**`src/core/events.ts`**：`DesignerDialogName` 加 `'apply-template'`；新增事件 `template:added/updated/removed`、`template:applied {pageIds, templateId}`、`template:edit-changed {templateId: string|null}`；`page:updated` patch 类型加 `templateId`。

## 二、解析器

**`src/parser/index.ts`**：`parseToHtml`/`parseToPdfBlob` 入口先 `resolvePageTemplates`（expand 路径已在 expandDocument 处理，物化输出无 templateId 不会二次叠加）。

## 三、Store 层（`src/designer/stores/`）

- **新建 `template-store.ts`**（id `editor-template`，deps: document/history/page/ui）：`list`、`byId`、`editingId: ref<string|null>`、`editingPage`（编辑中的容器 PageNode）、`usageCount(id)`、`isContainer(id)`、`resolveFor(page)`；action：`create`(尺寸取当前活动页)、`createFromPage`(克隆当前页元素为初始内容)、`rename/update`、`remove`（builtin 拒绝 + `DesignerException`；引用页重置回空白）、`enterEdit/exitEdit`、`applyToPages(pageIds, templateId)`（builtin 模板不写背景，其余将 template.background 同步进页面一次；单条历史提交）。
- **`editor-store.ts`**：聚合 template store；`resetSession` 中 `template.exitEdit`；向 element/selection/clipboard 注入 `template` 的只读片段。
- **`element-store.ts`**：`deps.page.get` 改用 `findElementContainer`（getByPage/commitDraft/moveElementToSilent/addElement 显式 pageId 路径）；`addElement`/默认目标 = `template.editingPage ?? page.active`；`removeIds` 遍历 `iterateElementContainers`。其余（update/updateProps/duplicate/reorder/align 等）经 findElement 自动生效。
- **`selection-store.ts`**：`selectedNodes` 遍历容器集合；`getNodesOnPage` 用 `findElementContainer`；`selectAll` 目标 = `editingPage ?? activePage`。
- **`guide-store.ts`**：所有 pageId 解析改 `findElementContainer`；`findGuide` 遍历容器集合（模板编辑模式下参考线全功能）。
- **`clipboard-store.ts`**：粘贴目标 = `editingPage ?? activePage`。
- **`page-store.ts`**：`copyPage` 克隆 `templateId`；`updatePage` patch Pick 增加 `'templateId'`。
- **`history-store.ts`**：`snapshot()`/`applySnapshot` 增加 `templates` 字段（undo/redo 覆盖模板与页面 templateId）。
- **`ui-store.ts`**：新增 `panelStates: Record<'control'|'layers'|'pages', PanelState>`（`{ collapsed: boolean; floating: boolean; x: number; y: number }`），localStorage key `print-studio:panel-states`，仿 PANEL_WIDTH 模式 try/catch 兜底；action `setPanelCollapsed/setPanelFloating/setPanelPosition`。
- **`stores/types.ts`**：`DialogState['name']` 增加 `'apply-template'`；新增 `PanelState` 类型。
- **`events/store-event-bindings.ts`**：action 映射表增加 template 各 action → 新语义事件。

## 四、UI（`src/designer/`）

- **新建 `ui/panel-frame.vue`**：面板统一外壳——标题 + `#actions` 插槽 + 折叠 chevron + 悬浮/吸附切换按钮；吸附时嵌在右栏（collapsed 仅标题条）；悬浮时 `position: fixed`（z 令牌 `--z-index-panel-float` 加进 `src/styles/main.css`，低于对话框），头部拖拽移动（仿 designer-shell 的 onPanelResizeDown 指针拖拽模式），位置持久化；宽度沿用 `rightPanelWidth`，高度 auto + max-height 内滚。
- **新建 `components/panels/pages-panel.vue`**：上半区「模板」区块（行：名称 + builtin 徽标 + 应用页数；行操作：编辑(enterEdit)/应用范围(打开对话框)/删除(非 builtin，二次确认)；区块操作：新建模板、从当前页新建模板）；下半区「页面」区块（行：序号+名称+尺寸+模板徽标；单击激活、双击页面设置；行操作：复制/应用模板/删除）。数据源 `store.page` + `store.template`。
- **新建 `components/dialogs/apply-template-dialog.vue`**：起始页/结束页(t-input-number, 1-based)/模板(t-select)；`openDialog('apply-template', pageId?)` 预设单页范围；应用前若范围内存在已应用非空白模板的页面 → 页脚切换为危险色「确认覆盖 N 页」二次确认步；执行 `template.applyToPages` 后 toast + 关闭。BaseDialog 外壳，仿 page-dialog。
- **`components/designer-shell.vue`**：右栏三面板包 `panel-frame`（control-panel 内部已有分区块标题，属性面板外壳标题新增；layers-panel 现有 form-block 外壳标题上移到 panel-frame，避免双标题）；挂载 pages-panel（属性与图层之间）、apply-template-dialog、悬浮面板容器。
- **`components/stage/canvas-stage.vue`**：`template.editingPage` 存在时切换单页渲染（local layout = STAGE_MARGIN），顶部横幅组件「正在编辑模板：{name} + [完成]」；fit/center 在编辑态以模板画布为界。
- **`components/stage/page-view.vue`**：① 模板垫层——`resolveDocumentTemplate` 非空时在元素层下方渲染 `pointer-events-none` 容器 + element-renderer 列表（数据预览开启时与 displayElements 同管线解析）；② 编辑态识别：active 高亮与 `setActive` 对模板容器走 `template` 分支；③ 右键菜单对模板容器隐藏 pageSetup/copy/remove。
- **`panels/control-panel.vue` / `layers-panel.vue`**：外壳改造适配 panel-frame（去重复标题）；layers-panel 元素列表取 `editingPage ?? activePage`。
- **`ui/icons.ts`**：新增 `template`、`panel-float`、`panel-dock` 图标（chevron-down/right 已有）。
- **`panels/info-bar.vue`**：编辑态显示模板名徽标（小改动）。

## 五、命令与对话框注册

**`commands/builtins.ts`**：新增 `page.applyTemplate`（group 'page'，打开 apply-template 对话框，自动进菜单）；无快捷键。对话框名注册进 shell 挂载即可，无需新服务。

## 六、i18n（copy-contract 测试强制）

- `zh-CN/designer.json` 新增 `pagesPanel` / `applyTemplateDialog` / `templateBanner` / `panelFrame` 小节。
- `zh-CN/core.json` 新增 `documentModel.blankTemplateName`、`defaultTemplateName` 等。

## 七、验证

1. `pnpm build`（vue-tsc + vite）必须通过；`pnpm test`（vitest，含 copy-contract 契约）。
2. 新增 `src/core/__tests__/page-template.test.ts`：resolvePageTemplates 物化/幂等、deserialize 旧文档迁移（无 templates → 自动补空白模板、悬空 templateId 归空白）、expand 延续页携带模板元素。
3. dev 手动链路：新建/编辑模板（画布模式加页眉元素）→ 页面面板批量应用 → 改模板背景与元素实时刷新 → 导出 HTML/PDF 每页含页眉 → undo/redo 覆盖模板操作 → `window.__designer.events.on('*', console.log)` 观察 template:* 事件 → 面板折叠/悬浮/吸附/刷新持久化。
