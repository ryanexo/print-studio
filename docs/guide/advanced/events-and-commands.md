# 事件订阅与命令系统

当宿主系统需要响应设计器内的编辑动作（如同步外部工具栏按钮状态、触发自动保存、记录操作日志），或需要新增、替换菜单与快捷键动作时，应使用**状态快照**、**事件总线**和**命令系统**。

## 选型指南

| 需求 | 推荐机制 | 说明 |
| --- | --- | --- |
| 刷新外部按钮状态（撤销/重做、未保存标记、选区） | `studio.state.subscribe()` | 同步轻量，直接读取 `state.getSnapshot()` |
| 监听细粒度业务语义事件（新增元素、切换页面、拖拽结束） | `studio.events.on(name, handler)` | 类型安全，支持 `'*'` 通配调试 |
| 新增菜单项/快捷键，或替换内置动作（如自定义保存） | 插件 `ctx.commands.register()` / `ctx.overrides.command()` | 菜单、右键与快捷键共用同一命令定义 |

## 状态快照与事件订阅

### 订阅状态快照

```ts
import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })

// 先读取初始快照，再监听后续变更（订阅不会立即回放当前值）
const initial = studio.state.getSnapshot()
console.log('初始活动页：', initial.activePageId, '未保存：', initial.dirty)

const unsubscribeState = studio.state.subscribe(() => {
  const snapshot = studio.state.getSnapshot()
  console.log(
    '可撤销：',
    snapshot.canUndo,
    '选中数：',
    snapshot.selectionIds.length,
  )
})

// 页面或组件卸载时解除订阅
unsubscribeState()
studio.dispose()
```

### 订阅语义事件

事件名遵循 `<域>:<动作>` 约定；仅支持 `'*'` 全量通配，不支持前缀通配（如 `'element:*'`）。

```ts
import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })

const offSelection = studio.events.on(
  'selection:changed',
  ({ ids, nodes, targetIds }) => {
    console.log(
      '选中对象：',
      targetIds,
      '元素 ID：',
      ids,
      '节点数：',
      nodes.length,
    )
  },
)

const offWildcard = studio.events.on('*', (type, payload) => {
  console.debug('[event]', type, payload)
})

// 清理订阅与实例
offSelection()
offWildcard()
studio.dispose()
```

<CodeDemo id="events" title="事件日志实时监听演示" :height="520" />

<CodeDemo id="state" title="设计器状态快照联动外部 UI 演示" :height="600" />

## 常用事件目录

| 分类 | 核心事件 | 说明 |
| --- | --- | --- |
| 文档 | `document:changed`、`document:loaded`、`document:new`、`document:renamed` | `document:changed` 覆盖全部数据变化；`document:loaded` 仅在 `loadJson()` 后派发 |
| 页面 | `page:added`、`page:updated`、`page:copied`、`page:removed`、`page:activated` | 页面增删改与活动页切换 |
| 元素 | `element:added`、`element:removed`、`element:updated`、`element:renamed`、`element:flags-changed`、`element:reordered`、`elements:changed` | `element:updated` 含 `transient: boolean` 区分拖拽中间态；`elements:changed` 表示元素注册表变化 |
| 排版与分组 | `element:aligned`、`element:distributed`、`element:spacingDistributed`、`element-group:created/updated/removed` | 对齐分布与图层组变更 |
| 选区与历史 | `selection:changed`、`hover:changed`、`editing:changed`、`history:pushed`、`history:changed`、`clipboard:copied/cut/pasted` | 交互态、撤销重做与剪贴板 |
| 数据与布局 | `datasource:upserted/removed`、`template:added/updated/removed/applied/edit-changed`、`repeat-group:created/updated/removed`、`follow-block:created/updated/removed` | 数据源、页面模板、循环区块与跟随块 |
| 画布与界面 | `zoom:changed`、`tool:changed`、`settings:changed`、`drag:start/end`、`dialog:opened/closed`、`context-menu:opened/closed`、`toast:shown` | 视图交互、对话框与提示 |
| 状态与命令 | `state:changed`、`command:before/after/error/unknown`、`commands:changed`、`plugin:registered/disposed/state-changed` | 状态汇总、命令执行与插件生命周期 |
| 泛化 Action | `action:<子域>.<动作>`、`action:failed` | 底层 24 个 store 子域动作成功或失败后自动派发的通用兜底事件 |

### 触发时机与限制

- **批处理与同步性**：`document:changed`、`selection:changed` 等状态派生事件默认经微任务批处理，可能在同步 API 返回后触发；`state:changed` 为同步通知。
- **撤销与加载不逐条重放元素事件**：维护完整文档镜像时应监听 `document:changed` 并读取 `studio.document.data`。
- **挂载回调与事件**：用 `await studio.mount()` 等待视图就绪，通过挂载选项 `onDirtyChange` / `onError` 接收文档脏状态和视图异常。实例不提供 `document:saved` 事件；保存与输出后续逻辑应直接 `await` 对应方法。
- **回调约束**：事件总线不等待异步回调、不隔离回调异常，回调内应保持轻量且只读使用 payload。

## 命令系统

菜单项、右键菜单、快捷键与编程调用均指向同一条 `CommandDefinition`。设计器实例不直接暴露命令注册表，宿主通过**插件**调用、注册或覆盖命令。

```ts
import { createDesigner, definePlugin } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })

const commandPlugin = definePlugin({
  manifest: {
    apiVersion: '1.0',
    id: 'my-company:commands',
    version: '1.0.0',
    commands: ['edit.undo'],
    permissions: ['commands', 'document:read', 'ui'],
  },
  async setup(ctx) {
    // 1. 编程触发内置命令（需在 manifest.commands 中声明）
    await ctx.commands.execute('edit.undo')

    // 2. 注册新命令（自动进入导出菜单并绑定快捷键）
    ctx.commands.register({
      id: 'my-company.export.json',
      title: '导出业务模板 JSON',
      group: 'export',
      order: 90,
      shortcut: 'Ctrl+Alt+E',
      run: () => {
        const json = JSON.stringify(ctx.document.getDocument())
        ctx.output.download(
          'template.json',
          new Blob([json], { type: 'application/json' }),
        )
      },
    })

    // 3. 整条覆盖内置保存命令（需显式保留菜单分组与快捷键）
    ctx.overrides.command({
      id: 'file.save',
      title: '保存到系统',
      group: 'file',
      order: 3,
      shortcut: 'Ctrl+S',
      async run() {
        const response = await fetch('/api/templates/current', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(ctx.document.getDocument()),
        })
        if (!response.ok) {
          throw new Error(`保存失败：HTTP ${response.status}`)
        }
      },
    })
  },
})

await studio.use(commandPlugin)
```

### 常用内置菜单命令速查

默认情况下，`Ctrl+S` 在配置 `onSave` 时触发 `file.save`，否则触发 `file.saveAsJson`。覆盖 `file.save` 时，可在替换命令中声明自己的保存快捷键。

| 分组 | 命令 ID | 默认快捷键 | 说明 |
| --- | --- | --- | --- |
| 文件 | `file.new`、`file.open`、`file.save`、`file.saveAsJson`、`file.pageSetup`、`file.templateLibrary` | `Ctrl+O` / `Ctrl+S` | 新建（有内容时确认）、打开、保存模板（只在配置 `onSave` 时显示）、另存为 JSON、页面设置、模板库 |
| 编辑 | `edit.undo`、`edit.redo`、`edit.copy`、`edit.cut`、`edit.paste`、`edit.pasteInPlace`、`edit.pasteAtCursor`、`edit.pasteSamePagePosition`、`edit.duplicate`、`edit.delete`、`edit.selectAll`、`edit.cancel`、`edit.clearPage` | `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+C` / `Ctrl+V` / `Ctrl+D` / `Ctrl+A` / `Esc` | 撤销重做、四种粘贴策略与选区操作 |
| 页面 | `page.add`、`page.copy`、`page.remove`、`page.applyTemplate`、`page.detachTemplate` | — | 页面增删与页面模板关联 |
| 布局 | `element.align.{mode}`、`element.distribute.{mode}`、`element.distributeSpacing.{h\|v}`、`element.group`、`element.ungroup`、`element.bringFront`、`element.sendBack`、`element.toggleLock`、`element.toggleVisibility` | — | 对齐、分布、成组、图层与锁定显隐 |
| 图层面板 | `elementGroup.toggleSelectionLock` | — | 锁定或解锁选中的图层和组；不改写未选中的组成员各自的锁定标志 |
| 画布隔离 | `elementGroup.toggleIsolation`、`elementGroup.clearIsolation` | — | `toggleIsolation(id)` 切换活动容器内单个元素或组的隔离（普通组、跟随块、循环区块分别使用 `elementGroup:<id>`、`followBlock:<id>`、`repeatGroup:<id>`）；`clearIsolation()` 退出隔离。两者均不改写文档。 |
| 数据 | `data.manage`、`data.createRepeat`、`data.createFollow`、`data.manageRepeatGroups`、`data.manageFollowBlocks` | — | 数据源、循环区块与跟随块管理 |
| 数据 | `data.selectFollow` | — | 将指定跟随块作为一个对象选中，不主动滚动画布；省略 ID 时使用当前选中的跟随块 |
| 视图 | `view.zoomIn`、`view.zoomOut`、`view.zoomFit`、`view.zoomActual`、`view.centerPages`、`view.toggleRulers/Grid/Guides/Margins`、`view.theme.light/dark/system`、`view.resetPanels` | — | 画布缩放、辅助线、主题切换与面板复位 |
| 输出 | `export.preview`、`export.print`、`export.html`、`export.pdf`、`export.pause/resume/cancel` | — | 预览、打印、HTML/PDF 导出与批量进度控制 |
| 工具切换 | `tool.use.<toolId>`（如 `tool.use.select`、`tool.use.element:text`） | 各元素快捷键 | 切换交互工具或元素创建工具 |

- 执行命令时会依次派发 `command:before` → 内部通知 → `command:after`；失败时派发 `command:error` 并继续上抛原错误。
- 未挂载设计器的纯输出场景直接调用实例方法（`studio.print()` / `studio.toPDF()` 等），无需经过命令层。
- 完整插件契约见 [插件与自定义扩展](./plugins-and-extensions) 与 [插件与扩展 API](/api/plugins)。
