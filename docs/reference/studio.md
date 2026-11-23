# createDesigner()

`createDesigner()` 是库集成的核心入口：创建 `Designer` 实例，聚合文档、页面、元素、数据、输出与事件等全部业务 API。

```ts
import { createDesigner } from '@printstack/print-studio'
import type { Designer, DesignerOptions } from '@printstack/print-studio'

const options: DesignerOptions = {
  storage: false,
  defaultElementType: 'text',
  rendering: {
    imageLoadTimeoutMs: 15000,
    worker: false,
    workerTimeoutMs: 60000,
  },
}
const studio: Designer = createDesigner(options)
```

Vue 项目可改用 `useDesigner()`（见 [Vue 集成](./vue-designer)）；已有模板只输出不编辑时用 [`createPrinter()`](./renderer)。

## 创建选项 DesignerOptions

<ApiParams
  label="选项"
  :rows="[
    { name: 'classPrefix', type: 'string', default: &quot;'ps'&quot;, description: '设计器自有 BEM 类名前缀；以小写字母开头，允许小写字母、数字及单个连字符分隔的非空段' },
    { name: 'initialDocument', type: 'PrintDocument', description: '初始文档；传入完整文档对象作为初始内容，优先于自动草稿，仅在未提供该选项时读取草稿' },
    { name: 'createDocument', type: '() => PrintDocument', description: '自定义新建文档工厂；用于「新建文档」与无 initialDocument 且无存储文档时的初始文档工厂，两个场景均缺省时，新建为种子文档、初始为内置欢迎模板，工厂返回的文档必须至少包含一页' },
    { name: 'storage', type: 'DocumentStorage | false', default: 'false', description: '自动草稿存储；默认 false 不启用，传入存储对象启用，形状为 { get(): string | null; set(document: string): void }，草稿以 JSON 字符串读写' },
    { name: 'onSave', type: '(document: PrintDocument) => Promise<void>', description: '保存回调；配置后 document.save() 把当前文档对象交给宿主处理（如 JSON.stringify 后上传服务端），未配置时 save() 抛错，见 [studio.document](./document)' },
    { name: 'defaultElementType', type: 'string', default: &quot;'text'&quot;, description: '默认元素类型；画布点击创建的元素类型' },
    { name: 'errors', type: 'ErrorRuntime', description: '错误运行时；不传时自动创建独立实例' },
    { name: 'persistPreferences', type: 'boolean', default: 'false', description: '设为 true 后使用 localStorage 持久化主题、画布背景和面板布局；关闭宿主配置的持久化时插件仍可注册自己的后端' },
    { name: 'preferenceStorage', type: 'PreferenceStorage', description: '偏好存储实现；自定义偏好读写位置，形状为 { get(key): string | null; set(key, value): void }，仅在 persistPreferences 启用时生效' },
    { name: 'pluginPolicy', type: 'PluginPolicy', description: '插件装载策略；{ permissions? } 为宿主授予业务插件的最大权限集合' },
    { name: 'strictInitialDocument', type: 'boolean', description: '严格校验初始文档；true 时初始文档含未注册元素类型直接抛 document.unsupported-elements 异常' },
    { name: 'elements', type: 'ElementDefinition[]', description: '自定义元素；补充或覆盖同类型内置元素，经注册表生效' },
    { name: 'parsers', type: 'DocumentParser[]', description: '自定义解析器；补充或覆盖同 ID 解析器' },
    { name: 'resources', type: 'PluginResources[]', description: '共享资源包；一次提供 elements、parsers，设计器与纯输出打印器都使用同一注册资源；资源在初始文档反序列化前注册' },
    { name: 'rendering', type: '{ fonts?; imageLoadTimeoutMs?; worker?; workerTimeoutMs? }', description: '渲染配置；imageLoadTimeoutMs 默认 15000（ms），控制单张图片加载与解码等待；worker 默认 false，workerTimeoutMs 默认 60000（ms），fonts 配置自定义字体，见[字体与资源](./output#字体与资源)' },
  ]"
/>

## Designer 成员总览

| 成员 | 类别 | 说明 |
| --- | --- | --- |
| `document` | 文档 | 新建 / 重命名 / 加载 / 保存，见 [studio.document](./document) |
| `page` | 页面 | 页面 CRUD 与活动页，见 [studio.page](./page) |
| `template` | 页面模板 | 母版创建 / 应用 / 解除，见 [页面模板与布局扩展](./template-page) |
| `page.elements` | 元素 | 元素增删改与图层，见 [元素操作 API](./element) |
| `edit` / `selection` | 编辑 | 对齐、分布、剪贴板、选区 |
| `history` | 历史 | 撤销 / 重做 / 提交 |
| `dataSource` | 数据 | 数据源 upsert / get / list / remove |
| `repeatGroup` | 布局 | 循环区块（标签平铺、批量） |
| `followBlock` | 布局 | 跟随块（签字区联动） |
| `preview` / `print` | 输出 | 浏览器预览与打印，见 [预览 / 打印 / 导出](./output) |
| `toHTML` / `toPDF` | 输出 | 生成 HTML 字符串 / PDF Blob |
| `export` | 输出 | JSON 序列化与 HTML / PDF 生成，见 [预览 / 打印 / 导出](./output) |
| `events` | 事件 | `events.on(type, handler)`，见 [事件](../guide/events) |
| `state` | 状态 | 快照订阅，见下文 |
| `errors` | 错误 | 统一错误运行时 |
| `plugins` / `use` | 扩展 | 插件安装与管理，见 [插件与扩展](./plugins) |
| `mount` / `unmount` | 视图 | 挂载 / 卸载可视化设计器 |
| `dispose` | 生命周期 | 销毁实例，联动卸载视图 |

## 通用实体句柄

页面、元素、页面模板、循环区块和跟随块的查询都返回**句柄**：只读 `id`、`data` 快照，以及 `update(patch)`、`remove()`。引用参数统一为 `EntityReference`（ID 字符串或带只读 `id` 的对象）。约定：

- 集合 `get(ref)` 查询句柄，`list` 返回句柄数组（属性，不是函数）。
- 删除后句柄的 `data` 为 `undefined`；加载另一份文档后应重新查询句柄。
- `data` 是快照，直接修改快照不会生效，更新必须走句柄或集合方法。

## 选区与编辑

<ApiParams
  label="调用"
  :rows="[
    { name: 'selection.ids / selection.nodes', type: 'string[] / ElementNode[]', description: '选区 ID / 元素快照' },
    { name: 'selection.set(refs)', type: '(refs: EntityReference[]) => void', description: '设置选区；接收元素引用数组' },
    { name: 'selection.all() / selection.clear()', type: '() => void', description: '全选 / 清空选区' },
    { name: 'edit.align(mode, options?)', type: &quot;(mode: AlignMode, options?: AlignOptions) => void&quot;, description: &quot;对齐选中元素；AlignMode 为 'left'|'right'|'top'|'bottom'|'hcenter'|'vcenter'，options 可指定选区 / 页面 / 关键对象基准&quot; },
    { name: 'edit.distribute(mode, options?)', type: &quot;(mode: AlignMode, options?: AlignOptions) => void&quot;, description: '等距分布；按边缘或中心点等距，首尾对象不动' },
    { name: 'edit.distributeSpacing(direction, options?)', type: &quot;(direction: 'h' | 'v', options?: DistributeSpacingOptions) => void&quot;, description: '按间距分布；按相邻对象间的实际空白等距，options.spacing 指定固定间距（mm，缺省自动计算）' },
    { name: 'edit.nudge(dx, dy)', type: '(dx: number, dy: number) => void', description: '按 mm 移动选中元素' },
    { name: 'edit.sendTo(edge)', type: &quot;edge: 'front'|'back'&quot;, description: '置顶 / 置底' },
    { name: 'edit.reorder(offset)', type: '(offset: number) => void', description: '叠放索引增量调整' },
    { name: 'edit.copy() / edit.cut()', type: '() => void', description: '复制或剪切到实例内剪贴板' },
    { name: 'edit.paste(position?)', type: '(position?: PastePosition) => void', description: '可选 viewport（默认，视口中心）、in-place（原始文档坐标）、cursor（鼠标位置）、same-page-position（当前页面相同相对位置）；目标位置不可用或越界时在当前页面居中' },
    { name: 'edit.duplicate() / edit.delete()', type: '() => void', description: '创建选区副本 / 删除选区' },
  ]"
/>

## 历史

<ApiParams
  label="调用"
  :rows="[
    { name: 'history.canUndo / history.canRedo', type: 'boolean', description: '当前可用性' },
    { name: 'history.commit()', type: '() => void', description: '提交连续编辑结果' },
    { name: 'history.undo() / history.redo()', type: '() => void', description: '撤销 / 重做' },
  ]"
/>

## 状态快照

<ApiParams
  label="调用"
  :rows="[
    { name: 'state.getSnapshot()', type: '() => DesignerSnapshot', description: '只读快照；包含活动页、历史可用性、dirty 与选区状态' },
    { name: 'state.subscribe(listener)', type: '(listener) => () => void', description: '订阅状态变化；同步通知，返回解绑函数，只需刷新外部 UI 时优先于事件总线' },
  ]"
/>

## 生命周期与挂载

<ApiParams
  label="调用"
  :rows="[
    { name: 'mount(options)', type: '(options: DesignerMountOptions) => Promise<void>', description: '挂载可视化设计器；resolve 即界面与插件就绪，同一实例同时只挂载一个设计器，重复挂载以异常拒绝' },
    { name: 'unmount()', type: '() => void', description: '卸载设计器视图；移除视图，实例与文档保留，可重复调用，在 mount() 挂起期间调用会使挂起中的 mount() Promise 以 AbortError 拒绝' },
    { name: 'dispose()', type: '() => void', description: '销毁实例；联动 unmount 并释放事件、插件与文档存储等资源，之后实例不可再用' },
  ]"
/>

```ts
// DesignerMountOptions（extends DesignerViewOptions）
interface DesignerMountOptions {
  /** 挂载容器元素或 CSS 选择器；容器需要有明确高度 */
  el: HTMLElement | string
  classPrefix?: string
  mode?: 'iframe' | 'standalone'
  plugins?: PluginInput[]
  presets?: DesignerPresets // { dataSources?; pageTemplates? }
  settings?: Partial<DesignerSettings>
  setup?: (host: Pick<Designer, 'use'>) => void | Promise<void>
  startup?: DesignerStartupOptions
  ui?: { infoBar?; menuBar?; optionsBar?; panels?; toolBar? } // 全 boolean
  zIndex?: number
  onDirtyChange?: (dirty: boolean) => void
  onError?: (error: unknown) => void
}
```

设计器视图按需加载。`mount()` 会先显示库内置的加载页，宿主无需使用 Vue、手动导入样式或接管加载页。仅使用输出 API 时不会加载设计器视图。

`classPrefix` 默认沿用创建实例时的配置，挂载时可覆盖当前视图，例如 `studio.mount({ el, classPrefix: 'ps2' })`。该配置仅影响设计器自有 BEM 类名；TDesign 组件保留 `t-` 前缀。独立设计器预览沿用当前视图的前缀；修改前缀需重新挂载视图。

默认在 iframe 内挂载工作区，加载页覆盖挂载容器。独立部署可指定 `mode: 'standalone'` 显示全屏加载页，并由设计器接管页面主题、标题与语言，卸载时恢复原值。每个页面只能同时挂载一个独立设计器。两种模式共用启动流水线：`modules`（载入界面，10%）、`designer`（装配内置及宿主插件，60%）、`workspace`（挂载工作区，95%）、`ready`（完成，100%）。`mount()` 在加载页关闭后完成；浏览器启用减少动态效果时直接关闭，无淡出动画。`startup.onStageChange` 可观察进度，`startup.showLoading: false` 可隐藏内置加载页。

在 `setup({ use })` 中注册的插件按调用顺序安装，库会等待安装完成再挂载工作区；卸载或启动失败会释放此次启动安装的插件。运行中可通过 `studio.use(...)` 安装插件。`mount()` 启动失败时拒绝 Promise；默认清理视图，配置 `startup.onRetry` 且未隐藏加载页时保留加载失败界面以便宿主接管重试。工作区发生根级渲染错误时可重置界面，当前文档和历史保留。

## 国际化

库共享一套语言状态，默认简体中文（`zh-CN`）。通过 `registerLocaleMessages()` 注册全局语言包，通过 `await setLocale(locale)` 切换所有设计器和打印器的语言。注册返回的函数可移除该贡献；同一 key 按注册顺序覆盖。实例创建、挂载和销毁不改变语言，也不移除通过 `registerLocaleMessages()` 直接注册的语言包；插件注册的语言包随插件生命周期释放。iframe 模式不修改宿主页面的 `<html lang>`。

```ts
import { registerLocaleMessages, setLocale } from '@printstack/print-studio'

const unregister = registerLocaleMessages({
  'en-US': { app: { app: { browserTitle: 'Print Studio' } } },
})
await setLocale('en-US')
// 不再需要该语言包时调用 unregister()
```

需要加载器、语言存储或错误处理时，通过 `configureAppI18n({ loaders, storage, onError })` 配置；调用 `restoreLocale()` 显式恢复存储的语言。语言存储与设计器的 `persistPreferences` / `preferenceStorage` 独立。并发切换时最后一次请求生效，被后续请求覆盖的调用返回 `false`；仅由插件提供译文的语言也可切换；未获取到任何译文或语言代码无效时，回退至默认语言。加载器出错时会报告或抛出错误；若仍有可用译文，则应用这些译文。

## 输出 API 签名

`studio.toHTML(input?, options?, execution?)` / `studio.toPDF(input?, options?, execution?)` / `studio.preview(input?, options?)` / `studio.print(input?, options?)` 的参数与结果类型详见 [预览 / 打印 / 导出](./output)。

## 使用示例

```ts
import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })
try {
  studio.document.rename('示例')
  const page = studio.page.active
  page.elements.add({
    type: 'text',
    x: 20,
    y: 30,
    width: 170,
    height: 12,
    props: { text: '你好，Print Studio' },
  })
  const { html, warnings } = await studio.toHTML({
    customer: { name: '张女士' },
  })
  console.log(warnings, html.length)
} finally {
  studio.dispose()
}
```

在线运行：<PlaygroundEmbed example="quick-start" title="createDesigner 快速体验" :height="680" />
