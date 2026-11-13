# 事件 API

工作区通过 `studio.events.on` 订阅文档、页面、元素、历史等事件，用于刷新业务 UI、同步保存按钮状态或诊断调用。只需要核心状态刷新时优先用 `state.getSnapshot()` / `state.subscribe()`。

## 订阅 API

| 调用 | 回调参数 | 返回值 |
| --- | --- | --- |
| `studio.events.on(name, handler)` | 对应事件的 payload，类型由名称推导 | `() => void` 解绑函数 |
| `studio.events.on('*', handler)` | `(type, payload)`，收到所有事件 | `() => void` 解绑函数 |

- 只有 `'*'` 表示通配，不支持 `'element:*'` 前缀匹配。
- facade 只公开 `on`；单次监听可在回调中调用解绑函数。
- 订阅不回放当前值或历史事件；先读状态再监听后续变化。
- 回调保持轻量；总线不等待异步回调、不隔离回调异常。

```ts
const offDocument = studio.events.on('document:changed', () => {
  console.log('有修改：', studio.document.dirty)
})
const offSelection = studio.events.on('selection:changed', ({ ids, nodes }) => {
  console.log('选区：', ids)
})

function stopListening() {
  offDocument()
  offSelection()
}
```

## 常用事件速查

| 关注内容 | 事件 |
| --- | --- |
| 文档 | `document:changed/loaded/new/renamed` |
| 页面 | `page:activated/added/copied/removed/updated` |
| 元素 | `element:added/removed/updated/renamed/flags-changed/reordered`、`elements:changed` |
| 排版 | `element:aligned/distributed/nudged/duplicated` |
| 选区与历史 | `selection:changed`、`history:changed/pushed` |
| 剪贴板 | `clipboard:copied/cut/pasted` |
| 数据源 | `datasource:upserted/removed` |
| 页面模板 | `template:added/applied/removed/updated` |
| 循环/跟随区块 | `repeat-group:created/removed/updated`、`follow-block:created/removed/updated` |

表中 `/` 表示同域多个事件名。跟随区块等配置变化可统一监听 `document:changed`。

## 触发时机要点

- **动作事件**：store action 成功返回后先派发语义事件，再派发泛化 `action:<子域>.<动作>`；一次 facade 调用可能对应多个事件。
- **状态事件**（`document:changed`、`selection:changed` 等）由 Vue watch 派生、默认批处理，可能在同步 API 返回后触发；需要等待时用 `await nextTick()`。
- **`state:changed` 例外**：同步 watch，在活动页 / 历史可用性 / dirty / 选区变化时发出；用 `state.getSnapshot()` 读快照，无需等 `nextTick()`。
- **撤销 / 加载**不会逐个重放元素事件；维护完整文档镜像时监听 `document:changed` 并读取 `document.data`。
- payload 可能含内部响应式引用，只读使用；长期保存请经工作区查询快照。

## 完整事件目录

`{}` 表示无业务字段，`?` 表示可选字段。

### 文档与状态

| 事件 | payload | 说明 |
| --- | --- | --- |
| `document:changed` | `{}` | 文档数据变化（含中间态）；读 `document.data` 取快照 |
| `document:loaded` | `{ skippedTypes?: string[] }` | `loadJson` 成功后；不可依赖该字段取得跳过类型 |
| `document:new` | `{}` | 新建文档后 |
| `document:renamed` | `{ name: string }` | 重命名后；`name` 为入参 |
| `state:changed` | `{}` | 活动页 / 历史 / dirty / 选区变化时同步通知 |

### 页面

| 事件 | payload | 说明 |
| --- | --- | --- |
| `page:added` | `{ pageId: string }` | 添加页面后（携带活动页 ID） |
| `page:copied` | `{ newPageId; sourcePageId }` | 复制页面后 |
| `page:removed` | `{ pageId: string }` | 删除确认后 |
| `page:activated` | `{ pageId: string }` | `setActive` 完成后 |
| `page:updated` | `{ pageId; patch }` | 更新页面属性后 |

### 元素与排版

| 事件 | payload | 说明 |
| --- | --- | --- |
| `element:added` | `{ node: ElementNode; pageId: string }` | 添加元素后 |
| `element:removed` | `{ ids: string[]; nodes: ElementNode[] }` | 批量删除后（nodes 删除前捕获） |
| `element:updated` | `{ node: ElementNode \| null; patch; transient: boolean }` | 更新后；批量逐项通知 |
| `element:renamed` | `{ id; name }` | 重命名后 |
| `element:flags-changed` | `{ id; locked; visible }` | 锁定 / 显隐切换后 |
| `element:reordered` | `{ nodeId?; pageId? }` | 叠放顺序调整后 |
| `element:aligned` | `{ mode }` | 对齐后 |
| `element:distributed` | `{ axis: 'h' \| 'v' }` | 分布后 |
| `element:nudged` | `{ deltaX; deltaY }` | 微移后（mm） |
| `element:duplicated` | `{ sourceIds; sourceNodes }` | 副本创建后 |
| `elements:changed` | `{}` | **元素注册表**变化（非页面内容变化） |

### 选区 / 历史 / 剪贴板

| 事件 | payload | 说明 |
| --- | --- | --- |
| `selection:changed` | `{ ids: string[]; nodes: ElementNode[] }` | 选区变化；空数组即清空 |
| `hover:changed` | `{ id: string \| null }` | 悬停变化 |
| `editing:changed` | `{ id: string \| null }` | 内联编辑进出 |
| `history:pushed` | `{ canRedo; canUndo }` | `commit` 完成后 |
| `history:changed` | `{ canRedo; canUndo }` | 撤销 / 重做后 |
| `clipboard:copied/cut/pasted` | `{ nodes: ElementNode[] }` | 剪贴板动作后 |

### 数据 / 模板 / 区块

| 事件 | payload | 说明 |
| --- | --- | --- |
| `datasource:upserted` | `{ source: DataSource }` | 数据源新增 / 更新后 |
| `datasource:removed` | `{ key: string }` | 数据源删除后 |
| `template:added` | `{ template: PageTemplate }` | 模板创建后 |
| `template:updated` | `{ id; patch }` | 模板更新后 |
| `template:removed` | `{ id: string }` | 模板删除后 |
| `template:applied` | `{ pageIds: string[]; templateId }` | 批量应用后 |
| `template:edit-changed` | `{ templateId: string \| null }` | 进入 / 退出模板编辑 |
| `repeat-group:created/updated` | `{ group }` / `{ id; patch }` | 循环区块创建 / 更新后 |
| `repeat-group:removed` | `{ deleteElements; id }` | 循环区块清理后 |
| `follow-block:created/updated/removed` | `{ block }` / `{ id; patch }` / `{ id }` | 跟随区块生命周期 |

### 视图与交互

| 事件 | payload | 说明 |
| --- | --- | --- |
| `guide:added/moved/removed/cleared` | 见源码 `DesignerEventMap` | 参考线；位置 mm |
| `tool:changed` | `{ tool: string }` | 当前工具变化 |
| `zoom:changed` | `{ zoom: number }` | 缩放变化，1 = 100% |
| `settings:changed` | `{ settings: DesignerSettings }` | 编辑器设置变化（完整对象） |
| `canvas:background-changed` | `{ color; preset }` | 画布背景变化 |
| `drag:start` / `drag:end` | `{ tag }` / `{ moved; tag }` | 拖拽会话；`tag` 常见 `move/resize/rotate/marquee/create/guide` |
| `dialog:opened/closed` | `{ dialog }` / `{}` | 对话框开关 |
| `context-menu:opened/closed` | `{ x; y }` / `{}` | 右键菜单；坐标为视口 CSS px |
| `toast:shown` | `{ kind: 'error'\|'info'\|'success'; text }` | 提示展示 |

### 命令与泛化 action

| 事件 | payload | 说明 |
| --- | --- | --- |
| `command:before` / `command:after` | `{ id; args }` | 命令前后；成功顺序 before → 内部通知 → after |
| `command:error` | `{ id; error }` | 命令失败（原错误继续上抛） |
| `command:unknown` | `{ id }` | 未注册命令（随后派发 `command:error`） |
| `commands:changed` | `{}` | 命令注册表变化 |
| `action:<子域>.<动作>` | `{ name; args; result }` | 子 store action 成功后；如 `action:guide.add` |
| `action:failed` | `{ name; args; error; result: undefined }` | action 失败；不再派发成功事件 |

已订阅 action 的子域：`clipboard/config/dataSource/document/element/followBlock/guide/history/layout/page/panel/plugin/rendering/repeatGroup/scope/selection/template/ui/view/zIndex`。名称对应底层 action，不能拼 facade 方法名（如 `page.create()` 底层是 `action:page.add`）。

## 与 PrintDesigner 组件事件的区别

`<PrintDesigner>` 的 Vue 事件为 `ready(context)`、`dirty-change(boolean)`、`error(error)`（`@ready/@dirty-change/@error`），不属于 `DesignerEventMap`。工作区没有 `document:saved` / 打印完成事件——保存与输出的后续操作应等待对应 API 的 Promise。
