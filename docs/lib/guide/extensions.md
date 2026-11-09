<script setup>
import ExampleFrame from '../.vitepress/components/example-frame.vue'
</script>

# 事件

工作区通过 `studio.events.on` 订阅文档、页面、元素、历史等事件，用于刷新业务 UI、同步保存按钮状态或诊断调用。只需要核心状态快照时优先使用 `state` API，见[设计器状态与上下文](./designer-state)。

<ExampleFrame example="events" title="事件日志练习" />

`createPrintStudio()` 与 `usePrintStudio()` 返回的工作区通过 `studio.events.on` 订阅事件。独立创建的实例各有事件总线；复用同一个编辑器上下文的工作区共享事件。纯输出实例 `createPrintRenderer()` 不提供事件接口。

如果只需要刷新外部 UI 的核心状态，不必从多个事件自行合并字段，直接使用 `studio.state.getSnapshot()` 与 `studio.state.subscribe(listener)`；该 API 也适用于命令式挂载的设计器。事件总线仍适合需要动作 payload 和完整事件目录的场景。

## 订阅 API

| 调用 | 回调参数 | 返回值 |
| --- | --- | --- |
| `studio.events.on(name, handler)` | 对应事件的 payload，类型由名称推导 | `() => void`，取消本次订阅 |
| `studio.events.on('*', handler)` | `(type, payload)`，收到所有事件 | `() => void`，取消本次通配订阅 |

只有 `'*'` 表示通配，不支持 `'element:*'` 等前缀匹配。facade 只公开 `on`，没有 `emit/off/once/offAll`；单次监听可在回调中调用返回的解绑函数。插件的 `ctx.events` 提供底层总线接口，订阅同样需要在插件卸载时清理，见[插件与自定义元素](./customization)。

订阅不会立即回放当前值或历史事件。首次展示数据先读取工作区状态，再监听后续变化；创建实例时已完成的初始化不会在订阅后补发。

## Demo：同步保存按钮、页面列表和选区

```ts
const offDocument = studio.events.on('document:changed', () => {
  console.log('有修改：', studio.document.dirty)
})
const offSelection = studio.events.on('selection:changed', ({ ids, nodes }) => {
  console.log('选区：', ids, nodes)
})
const offHistory = studio.events.on(
  'history:changed',
  ({ canUndo, canRedo }) => {
    console.log('撤销：', canUndo, '重做：', canRedo)
  },
)
const offPages = studio.events.on('page:added', () => {
  console.log('页面：', studio.page.list)
})

function stopListening() {
  offDocument()
  offSelection()
  offHistory()
  offPages()
}
```

`on` 返回解绑函数，页面卸载或不再关注变化时调用。事件回调内使用 facade 查询当前结果，不修改事件携带的对象。频繁事件适合做轻量刷新，远端保存应由业务层防抖并处理并发。

## 常用事件

| 关注内容 | 事件 |
| --- | --- |
| 文档 | `document:changed/loaded/new/renamed` |
| 页面 | `page:activated/added/copied/removed/updated` |
| 元素 | `element:added/removed/updated/renamed/flags-changed/reordered`、`elements:changed` |
| 排版 | `element:aligned/distributed/nudged/duplicated` |
| 选区和历史 | `selection:changed`、`history:changed/pushed` |
| 核心 UI 状态 | `state:changed`；通常使用 `studio.state.subscribe` |
| 剪贴板 | `clipboard:copied/cut/pasted` |
| 数据源 | `datasource:upserted/removed` |
| 页面模板 | `template:added/applied/removed/updated` |
| 循环区块 | `repeat-group:created/removed/updated` |

表中 `/` 表示同域的多个事件名称，例如 `document:changed` 与 `document:loaded`。完整 payload 与触发条件见下方事件目录，调用时也可由 TypeScript 推导。跟随区块等文档配置变化可统一监听 `document:changed`。

## Demo：排查代码调用产生的变化

```ts
import { nextTick } from 'vue'

const off = studio.events.on('*', (type, payload) => {
  console.log(type, payload)
})
const page = studio.page.create({ name: '事件演示' })
page.elements.add({ type: 'text', props: { text: '测试' } })
await nextTick()
off()
```

上例通过 `nextTick()` 等待 Vue watch 派生的状态通知后再解绑，避免只捕获同步动作事件。

通配监听适合开发诊断；生产环境避免记录包含客户数据的完整 payload。这里只订阅通知，文档修改继续使用 facade 方法。

## 触发时机与使用边界

- 动作事件：store action 成功返回后，先派发该动作映射的语义事件，再派发 `action:<子域>.<动作>`；异步 action 等待成功完成。内部组合 action 会产生自己的通知，一次 facade 调用可能对应多个事件。动作成功返回也可能只是守卫提前退出，不能仅凭通知认定数据变化。
- 状态事件：`document:changed`、`selection:changed`、`hover:changed`、`editing:changed`、`template:edit-changed`、`tool:changed`、`zoom:changed`、`settings:changed`、`canvas:background-changed` 由 Vue `watch` 派生，默认批处理，可能在同步 API 返回后触发。同一轮多次修改不保证逐次通知；需要等待时使用 Vue 的 `await nextTick()`。
- `state:changed` 是例外：使用同步 watch，在当前页面 ID、撤销 / 重做可用性、dirty 或选区 ID 变化时发出 `{}`；一次操作可能多次触发。通过 `studio.state.getSnapshot()` 读取不可变快照，不需等待 `nextTick()`。
- 总线派发时，同名监听器同步运行，然后运行通配监听器。总线不等待异步回调，也不隔离回调抛出的异常。回调应保持轻量；独立异步失败使用 `studio.errors.capture` 汇入[统一错误处理](./errors)。
- `document:changed` 深度观察整个文档，含连续拖拽、输入中间态、加载和历史恢复；它不是历史提交通知、保存成功或 dirty 状态变化通知。保存后 dirty 可以改变而文档数据不变，保存按钮应使用 `studio.state.subscribe`、响应式 `studio.document.dirty` 或组件的 `dirty-change`。
- 撤销、重做和加载恢复整体状态，不会逐个重放所有元素、页面或区块操作事件。维护完整文档镜像时监听 `document:changed` 并读取 `studio.document.data`，不要仅靠增删事件拼接状态。
- payload 可能含内部响应式模型引用，不保证是深拷贝快照。只读使用；需长期保存时通过工作区查询快照，修改仍通过 facade 方法。

## 完整事件目录

本目录对照 `src/core/events.ts` 的 `DesignerEventMap` 及实际发射位置。`{}` 表示无业务字段的空对象，`?` 表示可选字段。`ElementNode/PageNode/PageTemplate/DataSource/RepeatGroup/FollowBlock/Guide` 是文档模型类型，可从 `print-studio/core` 导入。坐标和尺寸通常使用 mm，界面菜单坐标与缩放比例例外见各表。

### 文档

| 事件 | payload | 触发时机与说明 |
| --- | --- | --- |
| `document:changed` | `{}` | 文档数据变化，含中间态；从 `studio.document.data` 获取当前快照 |
| `document:loaded` | `{ skippedTypes?: string[] }` | `document.loadJson` 成功后；当前绑定层传入 `{}`，不可依赖此字段取得跳过的元素类型 |
| `document:new` | `{}` | 新建文档动作完成后 |
| `document:renamed` | `{ name: string }` | 重命名动作完成后；`name` 为动作入参，最终名称应查询文档 |

### 核心 UI 状态

| 事件 | payload | 触发时机与说明 |
| --- | --- | --- |
| `state:changed` | `{}` | 当前页面 ID、历史可用性、dirty 或选区 ID 变化时同步通知；使用 `studio.state.getSnapshot()` 读取当前快照，详见[状态订阅](./designer-state#在-vue-中响应状态) |

### 页面

| 事件 | payload | 触发时机与说明 |
| --- | --- | --- |
| `page:added` | `{ pageId: string }` | 添加页面后，携带当前活动页面 ID |
| `page:copied` | `{ newPageId: string; sourcePageId: string }` | 复制页面后，区分新页面与源页面 |
| `page:removed` | `{ pageId: string }` | 确认页面已删除后；还会通知其中元素及被清理区块的移除 |
| `page:activated` | `{ pageId: string }` | `page.setActive` 动作完成后；不是活动页状态的通用 watch |
| `page:updated` | `{ pageId: string; patch: Partial<Pick<PageNode, 'background' \| 'height' \| 'margins' \| 'name' \| 'templateId' \| 'width'>> }` | 更新页面属性动作完成后 |

### 元素与排版

| 事件 | payload | 触发时机与说明 |
| --- | --- | --- |
| `element:added` | `{ node: ElementNode; pageId: string }` | 添加元素或提交草稿成功产生节点后；模板编辑态的容器 ID 也会放入 `pageId` |
| `element:removed` | `{ ids: string[]; nodes: ElementNode[] }` | 批量删除元素或删除页面中的元素；`nodes` 在删除前捕获，缺失 ID 不产生对应节点 |
| `element:updated` | `{ node: ElementNode \| null; patch: Record<string, unknown>; transient: boolean }` | `update/updateProps/updateMany` 等更新后；批量更新逐项通知，布局 `apply` 使用 `transient: true`；节点不存在时为 `null` |
| `element:renamed` | `{ id: string; name: string }` | 重命名动作完成后 |
| `element:flags-changed` | `{ id: string; locked: boolean; visible: boolean }` | 切换锁定或显隐后，节点仍存在时携带最终标记 |
| `element:reordered` | `{ nodeId?: string; pageId?: string }` | 调整叠放顺序后；按显示索引移动时提供 ID，其他排序动作可能只携带 `{}` |
| `element:aligned` | `{ mode: 'bottom' \| 'hcenter' \| 'left' \| 'right' \| 'top' \| 'vcenter' }` | 对齐动作完成后 |
| `element:distributed` | `{ axis: 'h' \| 'v' }` | 分布动作完成后，`h` 为水平、`v` 为垂直 |
| `element:nudged` | `{ deltaX: number; deltaY: number }` | 微移动作完成后，位移单位 mm |
| `element:duplicated` | `{ sourceIds: string[]; sourceNodes: ElementNode[] }` | 创建副本动作完成后；携带源元素，新增节点应重新查询 |
| `elements:changed` | `{}` | **元素定义注册表**变化，用于更新可用元素类型；不表示页面元素内容变化 |

`transient: true` 表示该次更新作为连续操作中间态处理，不代表完整操作不会提交历史。不要按 `transient: false` 过滤来代替文档变化订阅。

### 选区、悬停与内联编辑

| 事件 | payload | 触发时机与说明 |
| --- | --- | --- |
| `selection:changed` | `{ ids: string[]; nodes: ElementNode[] }` | 选中 ID 列表变化，空数组表示清空选择；不用于观察选中节点属性更新 |
| `hover:changed` | `{ id: string \| null }` | 悬停元素 ID 变化 |
| `editing:changed` | `{ id: string \| null }` | 内联编辑元素 ID 变化，`null` 表示退出 |

### 历史与剪贴板

| 事件 | payload | 触发时机与说明 |
| --- | --- | --- |
| `history:pushed` | `{ canRedo: boolean; canUndo: boolean }` | `history.commit` 完成后；不保证实际增加新历史项 |
| `history:changed` | `{ canRedo: boolean; canUndo: boolean }` | 撤销或重做动作完成后；并非所有历史变化的统一通知 |
| `clipboard:copied` | `{ nodes: ElementNode[] }` | 复制动作完成后，携带动作前选中的节点 |
| `clipboard:cut` | `{ nodes: ElementNode[] }` | 剪切动作完成后，携带动作前选中的节点 |
| `clipboard:pasted` | `{ nodes: ElementNode[] }` | 粘贴动作完成后，携带此时选中的节点 |

刷新撤销、重做按钮时同时关注 `history:pushed` 与 `history:changed`；加载会重置历史，可结合 `document:loaded` 刷新，或直接读取响应式 `studio.history.canUndo/canRedo`。

### 数据源

| 事件 | payload | 触发时机与说明 |
| --- | --- | --- |
| `datasource:upserted` | `{ source: DataSource }` | 新增或更新数据源动作完成后 |
| `datasource:removed` | `{ key: string }` | 删除数据源动作完成后；标识为数据源 `key` |

### 页面模板

| 事件 | payload | 触发时机与说明 |
| --- | --- | --- |
| `template:added` | `{ template: PageTemplate }` | 创建模板或从页面创建模板，成功返回模板后 |
| `template:updated` | `{ id: string; patch: Partial<Pick<PageTemplate, 'background' \| 'baseTemplateId' \| 'evenPages' \| 'facingPages' \| 'name' \| 'oddPages'>> }` | 更新或重命名模板动作完成后 |
| `template:removed` | `{ id: string }` | 删除模板动作完成后 |
| `template:applied` | `{ pageIds: string[]; templateId: string }` | 批量应用模板动作完成后，携带目标页面 ID 列表 |
| `template:edit-changed` | `{ templateId: string \| null }` | 模板编辑 ID 变化，`null` 表示退出模板编辑 |

### 循环区块与跟随区块

| 事件 | payload | 触发时机与说明 |
| --- | --- | --- |
| `repeat-group:created` | `{ group: RepeatGroup }` | 成功创建循环区块后 |
| `repeat-group:updated` | `{ id: string; patch: Partial<Omit<RepeatGroup, 'id' \| 'pageId'>> }` | 更新循环区块动作完成后 |
| `repeat-group:removed` | `{ deleteElements: boolean; id: string }` | 检测到循环区块被删除后，含删除元素或页面引起的清理；`deleteElements` 为本次清理的删除元素策略 |
| `follow-block:created` | `{ block: FollowBlock }` | 成功创建跟随区块后 |
| `follow-block:updated` | `{ id: string; patch: Partial<FollowBlock> }` | 成功更新跟随区块后；`syncGaps` 检测到间距改变、界面加入成员也会逐项通知（后者携带 `patch.elementIds`） |
| `follow-block:removed` | `{ id: string }` | 检测到跟随区块被删除后，含关联对象移除引起的清理 |

整体加载和历史恢复仍以 `document:changed` 为准。区块概念与配置见[页面模板与区块布局](./layout)。

### 参考线

| 事件 | payload | 触发时机与说明 |
| --- | --- | --- |
| `guide:added` | `{ guide: Guide; pageId: string }` | 成功添加参考线后 |
| `guide:moved` | `{ guideId: string; pageId: string; position: number }` | 移动参考线动作完成后，位置单位 mm |
| `guide:removed` | `{ guideId: string; pageId: string }` | 删除参考线动作完成后 |
| `guide:cleared` | `{ pageId?: string }` | 清空参考线动作完成后，可能不指定页面 |

### 工具、视图与拖拽

| 事件 | payload | 触发时机与说明 |
| --- | --- | --- |
| `tool:changed` | `{ tool: string }` | 当前工具变化 |
| `zoom:changed` | `{ zoom: number }` | 缩放比例变化，`1` 表示 100% |
| `settings:changed` | `{ settings: DesignerSettings }` | 编辑器设置变化，携带完整设置对象，字段见下表 |
| `canvas:background-changed` | `{ color: string; preset: string }` | 页面外画布背景颜色变化，`color` 为 CSS 颜色，`preset` 为预设 ID，自定义为 `'custom'` |
| `drag:start` | `{ tag: string }` | 指针移动达到拖拽阈值时；按下指针本身不会触发 |
| `drag:end` | `{ moved: boolean; tag: string }` | 已开始的会话结束时，含取消；当前实现派发时 `moved` 为 `true`，不能据此判断成功提交 |

`tag` 常见值为 `move/resize/rotate/marquee/create/guide`，契约允许其他字符串。`drag:end` 在交互结束或取消回调之前派发，不表示历史已经提交。未达到阈值的点击既不发 `drag:start`，也不发 `drag:end`。

`DesignerSettings` 结构如下，直接由回调参数推导类型即可：

| 字段 | 类型 / 含义 |
| --- | --- |
| `clickToCreate` | `boolean`，点击创建元素 |
| `gridSize` | `number`，网格间距 |
| `guidesLocked` | `boolean`，锁定参考线 |
| `pageLayoutMode` | `'grid' \| 'horizontal' \| 'vertical'`，多页面排列方式 |
| `previewWithData` | `boolean`，数据预览 |
| `showGrid/showGuides/showMargins/showRulers` | 各为 `boolean`，显示网格、参考线、边距、标尺 |
| `snapToElements/snapToGrid/snapToGuides/snapToMargins` | 各为 `boolean`，对应吸附开关 |

### 对话框、右键菜单与提示

| 事件 | payload | 触发时机与说明 |
| --- | --- | --- |
| `dialog:opened` | `{ dialog: DesignerDialogState }` | 打开对话框动作完成后，携带当前对话框状态浅拷贝 |
| `dialog:closed` | `{}` | 关闭对话框动作完成后 |
| `context-menu:opened` | `{ x: number; y: number }` | 打开右键菜单动作完成后，坐标为浏览器视口 CSS px |
| `context-menu:closed` | `{}` | 关闭右键菜单动作完成后 |
| `toast:shown` | `{ kind: 'error' \| 'info' \| 'success'; text: string }` | 提示动作完成后，未指定种类时为 `info`；不等同于所有错误通知 |

`DesignerDialogState` 包含 `name`，以及可选的 `groupId/guideId/pageId` 与 `returnDialog`。`name` 可为 `'apply-template'/'canvas-color'/'datasource'/'element'/'follow'/'follow-join'/'follow-manager'/'guide'/'page'/'preview'/'repeat'/'repeat-manager'` 或 `null`；`returnDialog` 可为 `'follow-manager'` 或 `'repeat-manager'`。字段按具体对话框使用，不保证每个对话框都有页面或区块 ID。

### 命令、注册表与插件

| 事件 | payload | 触发时机与说明 |
| --- | --- | --- |
| `command:before` | `{ args: unknown[]; id: string }` | 找到命令后、运行命令前 |
| `command:after` | `{ args: unknown[]; id: string }` | 命令同步返回或 Promise 成功完成后；不携带返回值 |
| `command:error` | `{ error: unknown; id: string }` | 命令失败后，原错误继续上抛；内置错误插件将其汇入 `ctx.errors` |
| `command:unknown` | `{ id: string }` | 调用未注册命令时，随后还会派发 `command:error` 并抛错 |
| `commands:changed` | `{}` | 命令注册、替换或有效注销后；不是命令执行通知 |
| `plugin:registered` | `{ name: string }` | 插件状态 `plugin.add` 动作完成后 |
| `plugin:disposed` | `{ name: string }` | 插件状态 `plugin.remove` 动作完成后 |

成功命令顺序为 `command:before` → 命令内部通知 → `command:after`；运行失败为 `command:before` → `command:error`，不发对应的 `command:after`。嵌套命令各自通知，不保证相邻。`command:after` 不表示浏览器打印交互或其他脱离返回 Promise 的任务已经结束。

### 泛化 action 事件与失败

| 事件 | payload | 触发时机与说明 |
| --- | --- | --- |
| `action:<子域>.<动作>` | `{ args: unknown[]; name: string; result: unknown }` | 子 store action 成功完成后，`name` 如 `'guide.add'`，不含 `action:` 前缀；`result` 为该 action 返回值 |
| `action:failed` | `{ args: unknown[]; error: unknown; name: string; result: undefined }` | 子 store action 抛错或 Promise 拒绝时；该次调用不再派发成功的 `action:<子域>.<动作>` |

已订阅的子域为 `clipboard/config/dataSource/document/element/followBlock/guide/history/layout/page/panel/plugin/rendering/repeatGroup/scope/selection/template/ui/view/zIndex`。大小写按 store 子域名称：数据源语义事件为 `datasource:upserted`，action 为 `action:dataSource.upsert`；循环区块 action 为 `action:repeatGroup.create`。

名称对应底层 action，不能直接把 facade 方法名拼到 `action:` 后。例如 `studio.page.create()` 底层添加页面的 action 为 `action:page.add`。computed 查询及其返回的查询函数（如 `element.get/getMany/find`）不产生 action 事件。

泛化通知适合诊断和观察没有专用语义事件的动作。它不是事务提交日志，内部组合调用可能先后产生多个 action 事件，外层失败时已发生的内部通知不会撤回。`action:failed` 与 `command:error` 可能描述同一次失败，统一错误展示仍使用 `studio.errors`，不要重复弹出提示。输出 API 的异步失败不保证产生 action 或 command 事件，应处理其返回的 Promise。

```ts
const offAction = studio.events.on(
  'action:guide.add',
  ({ name, args, result }) => {
    console.log(name, args, result)
  },
)
const offFailure = studio.events.on('action:failed', ({ name, error }) => {
  console.log('动作失败：', name, error)
})

offAction()
offFailure()
```

## Vue 生命周期与单次订阅

在组件 `setup` 中同步调用以下 `useWorkspaceEvents()`，使用返回的 `studio` 接入设计器，`dirty/canUndo/canRedo` 用于按钮状态。示例包含首次读取、单次监听、卸载清理；`traceChanges()` 可绑定按钮观察新增页面的事件流。

<<< ../examples/events.ts

订阅方应主动清理监听。复用外部上下文时，`studio.dispose()` 不会移除共享总线上单独注册的业务监听；独立实例整体销毁虽会清空总线，仍建议按订阅生命周期解绑。防抖定时器、请求和预览句柄也需单独清理，见[错误与生命周期](./errors#清理资源)。

仓库 dev 页面可在控制台执行 `const off = window.__designer.events.on('*', console.log)`，操作后调用 `off()`。`window.__designer` 是开发调试入口，业务项目通过自己的 `studio` 或插件上下文订阅。

## 与 PrintDesigner 组件事件的区别

`<PrintDesigner>` 的 Vue 事件为 `ready(context)`、`dirty-change(boolean)` 与 `error(error)`，通过 `@ready/@dirty-change/@error` 监听，不属于 `DesignerEventMap`，不能写成 `studio.events.on('ready', ...)`。时机与覆盖范围见[组件事件](./print-designer#事件)。

工作区没有专用的 `document:saved`、导出完成或打印完成事件。保存和输出的后续操作应等待对应 API 的 Promise；浏览器打印返回与交互结束的区别见[预览与打印](./integration-print#结果语义)。
