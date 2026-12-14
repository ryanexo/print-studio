# 插件与扩展接口

<ApiDoc name="defineElement / definePlugin" kind="function">
  提供自定义打印元素注册（<code>defineElement</code>）、权限受控插件定义（<code>definePlugin</code> / <code>createSandboxedPlugin</code>）、设计器运行时插件管理（<code>studio.plugins</code>）以及远程模板库 Provider 契约。
</ApiDoc>

## 自定义元素 defineElement()

没有内置画布预览的元素在设计器中显示可编辑的轮廓；`toHtml` 和 `toPdf` 控制输出，不用于设计画布。

从 `@printstack/print-studio` 导入 `defineElement(definition)`。常用能力字段如下：

<ApiParams
  label="ElementDefinition 核心字段"
  :rows="[
    { name: 'type', type: 'string', required: true, description: '全局唯一元素类型标识' },
    { name: 'label', type: 'string', required: true, description: '工具栏与属性面板展示名（可用 getter 响应语言切换）' },
    { name: 'defaultSize', type: '{ width: number; height: number }', required: true, description: '默认尺寸（mm）' },
    { name: 'createProps()', type: '() => Record<string, unknown>', required: true, description: '返回该元素的默认属性对象' },
    { name: 'normalizeProps?(props)', type: '(props: Record<string, unknown>) => Record<string, unknown>', description: '幂等的属性补全与校验钩子，创建、加载与输出前统一执行' },
    { name: 'toHtml(ctx)', type: '(ctx: ElementHtmlContext) => string', description: '返回用于 HTML 输出的片段' },
    { name: 'toPdf?(ctx)', type: '(ctx: ElementPdfContext) => void | Promise<void>', description: '未旋转时的高清 PDF 绘制钩子；ctx.draw 使用 mm 坐标并自动乘以元素不透明度' },
    { name: 'getResources?(ctx)', type: '(ctx) => RenderResources', description: '声明渲染所需字体列表 fonts?: FontRequest[]，输出前自动加载就绪' },
    { name: 'settingsDialog?', type: 'object', description: '元素设置工作区配置；layout: workspace，groups 声明卡片导航，可选 sections、preview、reset 分别定制可编辑分区、预览和恢复默认值' },
    { name: 'inspectorSections?', type: 'InspectorSection[]', description: '属性检查器、元素设置与批量编辑的字段分区；卡片工作区使用 workspace 声明所属 group、搜索别名和预览区域；headerFields 将已声明在 fields 中的指定字段放到卡片标题栏；id 为 info 的卡片包含元素名称，未声明时由工作区生成' },
    { name: 'toolEnabled?', type: 'boolean', default: 'true', description: '设为 false 时不默认注册创建工具，由插件通过 ctx.canvas.registerElementTool(type) 启用' },
    { name: 'toolOptions?', type: 'string[]', description: '顶部工具选项栏快捷字段 key 顺序，空数组隐藏快捷设置' },
    { name: 'toolHints?', type: '{ create?: string; edit?: string }', description: '创建工具与单选编辑时的状态栏提示文案' },
    { name: 'getLayoutBounds?(node)', type: '(node: ElementNode) => Rect | undefined', description: '异形元素在页面坐标系中的轴对齐排版包围盒（mm）' },
    { name: 'useLayoutBoundsForSelection?', type: 'boolean', description: '启用后使用 rotation: 0 时的布局边界定位悬停框与缩放/旋转手柄' },
    { name: 'snapResizeHeight?(ctx)', type: '(ctx) => number | undefined', description: '未旋转单选元素自由缩放底边时的自定义高度吸附（mm）' },
    { name: 'canPaginate? / paginate? / recoverPagination?', type: '分页能力钩子', description: '控制实例分页能力与异常降级恢复' },
  ]"
/>

明细超限附页复用承接布局时，`paginate(ctx)` 的 `ctx.constrainToDesignHeight` 为 `true`，每个分页片段均受元素设计高度限制。该字段在普通跨页时省略。

`paginatePreview?(ctx)` 可为已声明 `paginate` 的元素提供可分段执行的等价分页实现。它返回 `Generator<void, ElementPaginateChunk[] | null>`，通过 `yield` 标记可让步的位置。`deferPreviewMeasure?(node)` 仅在该元素不会生成溢出续排、且预览分页能完成等价测量时返回 `true`；循环、跟随和续排页仍使用原有测量。

## 插件定义 definePlugin() 与沙箱插件

- `definePlugin(definition)`（`@printstack/print-studio`）：声明带 `manifest`（`apiVersion: '1.0'`、`id`、`version`、`permissions`、可选 `commands`）与 `setup(ctx)` 的业务插件。
- `createSandboxedPlugin({ manifest, url, timeoutMs? })`：在 opaque-origin iframe 中隔离执行不可信插件（`url` 必须为 HTTP(S) 模块地址），仅允许经结构化消息注册命令、执行授权命令与读取文档快照。
- **全量权限枚举（`PluginPermission`）**：`'canvas' | 'commands' | 'data' | 'document:read' | 'document:write' | 'events' | 'locales' | 'panels' | 'preferences' | 'printing' | 'rendering' | 'templates' | 'ui'`。

## 运行时插件管理 studio.plugins

<ApiParams
  label="成员"
  :rows="[
    { name: 'studio.use(plugin)', type: '(plugin: PluginInput) => Promise<void> | void', description: '安装并启用插件（便捷入口）；已安装时重新启用' },
    { name: 'plugins.install(plugin)', type: '(plugin: PluginInput | LazyPlugin) => string', description: '仅安装插件不立即启用，返回插件 ID' },
    { name: 'plugins.enable(id)', type: '(id: string) => Promise<void> | void', description: '启用已安装插件' },
    { name: 'plugins.disable(id)', type: '(id: string) => boolean', description: '停用插件并触发清理回调' },
    { name: 'plugins.uninstall(id) / dispose(id)', type: '(id: string) => boolean', description: '卸载插件（两者等价）' },
    { name: 'plugins.load(plugin)', type: '(plugin: LazyPlugin) => Promise<void>', description: '安装并启用懒加载插件' },
    { name: 'plugins.has(id) / list() / status(id)', type: &quot;boolean / string[] / PluginStatus | 'missing'&quot;, description: '查询插件安装状态与清单列表' },
  ]"
/>

## PluginContext 能力清单

<ApiParams
  label="ctx 成员"
  :rows="[
    { name: 'canvas', type: 'PluginCanvas', description: 'registerElement / registerElementTool / getToolProps / add（需 canvas，写操作另需 document:write）' },
    { name: 'commands', type: '{ execute; get; register; registerScoped }', description: '注册与执行命令（需 commands；调用宿主命令须在 manifest.commands 中声明）' },
    { name: 'data', type: '{ provide(point, id, value) }', description: '向指定数据扩展点提供数据（需 data）' },
    { name: 'document', type: '{ getDocument; getPersistentDocument; load; normalize; suspendPersistence }', description: '读取需 document:read，写入与暂停持久化需 document:write' },
    { name: 'errors', type: '{ capture }', description: '向统一错误运行时上报异常' },
    { name: 'events / hooks', type: '{ on }', description: '订阅设计器语义事件（需 events）' },
    { name: 'extensions', type: '{ contribute }', description: '向宿主扩展点投稿（如 designer.print.targets、designer.tool.hint、designer.guide.target）' },
    { name: 'locales', type: '{ register(resource) }', description: '注册插件命名空间语言包（需 locales，resource.id 须与插件 id 一致）' },
    { name: 'menu / tools', type: '{ add } / { register }', description: '注册菜单命令与工具栏按钮' },
    { name: 'overrides', type: '{ command(definition) }', description: '整条覆盖已有内置命令' },
    { name: 'preferences', type: '{ register(storage) }', description: '注册自定义偏好存储后端（需 preferences）' },
    { name: 'rendering', type: '{ active; runExternal }', description: '接入外部渲染任务进度管理（需 rendering）' },
    { name: 'templateLibrary', type: '{ register(provider) }', description: '注册模板库来源（需 templates）' },
    { name: 'ui / output', type: '{ toast; openExportDialog; ... } / { download }', description: '提示框、导出进度弹窗与文件下载（需 ui）' },
    { name: 'onDispose(fn) / signal / pluginId', type: '生命周期与标识', description: '登记卸载清理函数、监听插件中止 AbortSignal 与读取清单 ID' },
  ]"
/>

### 常用内置扩展点

| 扩展点 ID | 所需权限 | 说明 |
| --- | --- | --- |
| `designer.print.targets` | `printing` | 注册 `PrintTarget { id, default?, print({ document, input, options }) }`，每实例最多一个默认目标 |
| `designer.tool.hint` | `panels` | 临时覆盖底部状态栏工具提示（按 `order` 从小到大取首个非 `undefined` 字符串） |
| `designer.guide.target` | `panels` | 注册教程引导目标元素及其异步挂载/可见性恢复逻辑 |

## 远程模板库

### createRemoteTemplateProvider(options)

<ApiParams
  label="RemoteTemplateProviderOptions"
  :rows="[
    { name: 'id', type: 'string', required: true, description: '来源唯一标识' },
    { name: 'title', type: '() => string', required: true, description: '模板库面板中的分组展示名' },
    { name: 'manifestUrl', type: 'string', required: true, description: '返回 RemoteTemplateManifest JSON 的清单地址（相对路径基于 location.href 解析）' },
    { name: 'headers', type: 'Record<string, string>', description: '自定义请求头（如 Authorization）' },
    { name: 'fetcher', type: '(url: string, init?: RequestInit) => Promise<Response>', description: '自定义请求实现；缺省使用全局 fetch' },
  ]"
/>

清单 JSON 条目（`RemoteTemplateManifestItem`）支持 `id`（必填）、`name`（必填）、`category?`、`description?`，以及 `url`（相对清单地址惰性拉取）或 `document`（内联 `PrintDocument`，两者至少提供其一）。

### 自定义读写 Provider（TemplateLibraryProvider）

```ts
interface TemplateLibraryProvider {
  id: string
  title: () => string
  list(): TemplateLibraryEntry[] | Promise<TemplateLibraryEntry[]>
  create?(document: PrintDocument): Promise<void>
}

interface TemplateLibraryEntry {
  id: string
  name: string
  load(): PrintDocument | Promise<PrintDocument>
  category?: string
  description?: string
  update?(document: PrintDocument): Promise<void>
  remove?(): Promise<void>
}
```

清单或文档拉取失败仅在对应来源分组内显示加载失败，不影响其他模板来源。
