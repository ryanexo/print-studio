# 设计器实例

<ApiDoc name="createDesigner" kind="function">
  <code>@printstack/print-studio</code> 的核心入口函数：创建 <code>Designer</code> 实例，聚合文档、页面、元素、数据源、布局区块、输出渲染、事件总线、插件系统与视图挂载等全部业务能力。
</ApiDoc>

各宿主通过 DOM 容器挂载设计器，不需要安装宿主框架插件；已有模板只输出不编辑时使用 [纯输出打印器](./printer)。

## 签名与最小示例

`template.json` 可取自[快递面单](/examples/shipping-label)的示例文件。

```ts
import { createDesigner } from '@printstack/print-studio'
import type { Designer, DesignerOptions } from '@printstack/print-studio'

const options: DesignerOptions = {
  storage: false,
  defaultElementType: 'text',
  rendering: {
    imageLoadTimeoutMs: 15000,
  },
}

import template from './template.json'

const studio: Designer = createDesigner(options)

try {
  studio.document.loadJson(JSON.stringify(template))
  const { html, warnings } = await studio.toHTML({
    recipient: {
      name: '张女士',
      phone: '13800000000',
      address: '上海市浦东新区',
    },
    sender: { name: '发货仓', city: '苏州' },
    shipment: { tracking: 'SF102600118', service: '次日达', route: 'SHA-07' },
    rows: [],
  })
  console.log('HTML 长度：', html.length, '告警：', warnings)
} finally {
  studio.dispose()
}
```

## 创建选项 DesignerOptions

<ApiParams
  label="选项"
  :rows="[
    { name: 'classPrefix', type: 'string', default: &quot;'ps'&quot;, description: '设计器自有 BEM 类名前缀；以小写字母开头，允许小写字母、数字及单个连字符分隔的非空段' },
    { name: 'initialDocument', type: 'PrintDocument', description: '初始文档对象；优先于自动草稿，未提供时依次使用草稿、自定义文档工厂和空白文档' },
    { name: 'createDocument', type: '() => PrintDocument', description: '自定义新建文档工厂；用于新建文档与无 initialDocument 且无草稿时的初始化，返回的文档必须至少包含一页' },
    { name: 'storage', type: 'DocumentStorage | false', default: 'false', description: '自动草稿存储；默认关闭，传入 { get(): string | null; set(document: string): void } 启用' },
    { name: 'onSave', type: '(document: PrintDocument) => Promise<void>', description: '保存回调；配置后 document.save() 才会将当前文档交给宿主，未配置时调用 save() 抛错' },
    { name: 'defaultElementType', type: 'string', default: &quot;'text'&quot;, description: '画布点击创建的默认元素类型' },
    { name: 'defaultPreferences', type: 'DesignerPreferences', description: '未读取到有效界面偏好时使用的默认值' },
    { name: 'errors', type: 'ErrorRuntime', description: '自定义错误运行时；省略时自动创建独立实例' },
    { name: 'persistPreferences', type: 'boolean', default: 'false', description: '设为 true 后使用 localStorage（或 preferenceStorage）持久化主题、画布背景与面板布局' },
    { name: 'preferenceStorage', type: 'PreferenceStorage', description: '自定义偏好存储实现；仅在 persistPreferences 为 true 时生效' },
    { name: 'pluginPolicy', type: 'PluginPolicy', description: '插件装载策略；{ permissions? } 指定宿主授予业务插件的最大权限集合' },
    { name: 'strictInitialDocument', type: 'boolean', default: 'false', description: '为 true 时若初始文档包含未注册元素类型，直接抛出 document.unsupported-elements 异常' },
    { name: 'elements', type: 'ElementDefinition[]', description: '自定义元素定义列表；补充或覆盖同类型内置元素' },
    { name: 'parsers', type: 'DocumentParser[]', description: '自定义输出解析器列表；补充或覆盖同 ID 解析器' },
    { name: 'resources', type: 'PluginResources[]', description: '共享资源包；在初始文档反序列化前统一注册 elements 与 parsers，可与 createPrinter() 复用' },
    { name: 'rendering', type: '{ fonts?: PrintFont[]; imageLoadTimeoutMs?: number }', description: '渲染配置；imageLoadTimeoutMs 默认 15000 ms，fonts 配置自定义字体' },
  ]"
/>

### 主题偏好

`DesignerPreferences` 和 `ThemeMode` 可从包的主入口或 `/vue` 子入口导入。`defaultPreferences.themeMode` 可设为 `'light'`（浅色）、`'dark'`（深色）或 `'system'`（跟随系统），缺省为 `'system'`。默认值在创建工作区时生效，用户可在界面切换主题。

开启 `persistPreferences` 后，设计器优先读取存储中的有效主题。自定义 `preferenceStorage` 时，`get(key)` 返回存储的字符串或 `null`，`set(key, value)` 保存字符串。主题使用 `print-studio:theme-mode` 作为键，值为 `ThemeMode` 中的一个字符串。主题缺失、无效或读取失败时使用 `defaultPreferences.themeMode` 或其缺省值。

## Designer 实例成员总览

| 成员 | 类别 | 说明 |
| --- | --- | --- |
| `document` | 文档 | 新建 / 重命名 / 加载 / 保存，见 [文档管理](./document) |
| `page` | 页面 | 页面增删改、复制与活动页，见 [页面管理](./page) |
| `template` | 页面模板 | 母版创建 / 应用 / 解除，见 [数据与布局](./data-and-layout) |
| `templateLibrary` | 模板库 | 无需挂载即可注册来源、加载模板并应用到当前文档；`create` 和 `update` 未指定文档时保存当前快照 |
| `view` / `guide` | 画布 | 缩放、视图设置与参考线；适应视口和居中操作需要已挂载的画布 |
| `page.active.elements` | 元素 | 当前页元素增删改与图层，见 [元素通用操作](./element) |
| `edit` / `selection` | 编辑 | 对齐、分布、剪贴板、选区 |
| `history` | 历史 | 撤销 / 重做 / 提交 |
| `dataSource` | 数据 | 数据源管理，见 [数据与布局](./data-and-layout) |
| `repeatGroup` / `followBlock` | 布局 | 循环区块与跟随块，见 [数据与布局](./data-and-layout) |
| `preview` / `print` / `toHTML` / `toPDF` / `export` | 输出 | 预览、打印与 HTML/PDF/JSON 导出，见 [输出与渲染](./output) |
| `events` | 事件 | `events.on(type, handler)`，见 [事件订阅与命令系统](/guide/advanced/events-and-commands) |
| `toast` | 提示 | `toast(text, kind?)`，在设计器视图中显示提示 |
| `state` | 状态 | 同步只读状态快照与订阅 |
| `errors` | 错误 | 统一错误运行时 |
| `plugins` / `use` | 扩展 | 插件安装与管理，见 [插件与扩展接口](./plugins) |
| `mount` / `unmount` | 视图 | 挂载 / 卸载可视化设计器界面 |
| `dispose` | 生命周期 | 销毁实例并联动卸载视图，之后实例不可再用 |

## 提示 API

视图挂载后，调用 `studio.toast('模板已保存', 'success')` 显示提示。`kind` 类型为 `DesignerToastKind`，支持 `info`（默认）、`success` 和 `error`；前两种显示为消息，`error` 显示为通知。提示会自动消失，可通过 `studio.events.on('toast:shown', handler)` 监听。

## 选区与编辑 API

<ApiParams
  label="成员"
  :rows="[
    { name: 'selection.ids / selection.nodes', type: 'string[] / ElementNode[]', description: '选中元素或组成员的 ID 与元素快照数组' },
    { name: 'selection.targetIds / selection.setTargets(ids)', type: 'string[] / (ids: string[]) => void', description: '读写当前容器中直接选中的对象键；元素用原 ID，组用 elementGroup:<id>、followBlock:<id> 或 repeatGroup:<id>' },
    { name: 'selection.set(refs)', type: '(refs: EntityReference[]) => void', description: '设置选区，接收元素引用数组' },
    { name: 'selection.all() / selection.clear()', type: '() => void', description: '全选当前页元素 / 清空选区' },
    { name: 'edit.align(mode, options?)', type: &quot;(mode: AlignMode, options?: AlignOptions) => void&quot;, description: &quot;对齐选中元素；mode 为 'left' | 'right' | 'top' | 'bottom' | 'hcenter' | 'vcenter'，options 可选选区 / 页面 / 关键对象基准&quot; },
    { name: 'edit.distribute(mode, options?)', type: &quot;(mode: AlignMode, options?: AlignOptions) => void&quot;, description: '按边缘或中心等距分布选区（首尾元素不动）' },
    { name: 'edit.distributeSpacing(direction, options?)', type: &quot;(direction: 'h' | 'v', options?: DistributeSpacingOptions) => void&quot;, description: '按相邻元素实际空白等距分布；options.spacing 可指定固定间距（mm）' },
    { name: 'edit.nudge(dx, dy)', type: '(dx: number, dy: number) => void', description: '按毫米增量微移选中元素' },
    { name: 'edit.sendTo(edge)', type: &quot;(edge: 'front' | 'back') => void&quot;, description: '置顶或置底' },
    { name: 'edit.reorder(offset)', type: '(offset: number) => void', description: '按叠放索引偏移量调整层级' },
    { name: 'edit.copy() / edit.cut()', type: '() => void', description: '复制或剪切选区到实例内剪贴板' },
    { name: 'edit.paste(position?)', type: '(position?: PastePosition) => void', description: '可选 viewport（默认）、in-place、cursor、same-page-position；位置不可用或越界时在当前页居中' },
    { name: 'edit.duplicate() / edit.delete()', type: '() => void', description: '创建选区副本 / 删除选区元素' },
  ]"
/>

## 历史与状态快照 API

<ApiParams
  label="成员"
  :rows="[
    { name: 'history.canUndo / history.canRedo', type: 'boolean', description: '当前是否可撤销 / 重做' },
    { name: 'history.commit()', type: '() => void', description: '显式提交连续编辑结果至历史栈' },
    { name: 'history.undo() / history.redo()', type: '() => void', description: '执行撤销 / 重做，保留画布缩放比例' },
    { name: 'state.getSnapshot()', type: '() => DesignerSnapshot', description: '同步读取只读快照；selectionIds 是元素投影，selectionTargetIds 是直接选中的对象键' },
    { name: 'state.subscribe(listener)', type: '(listener: () => void) => () => void', description: '订阅状态变化（同步触发），返回解绑函数' },
  ]"
/>

## 生命周期与视图挂载

<ApiParams
  label="方法"
  :rows="[
    { name: 'mount(options)', type: '(options: DesignerMountOptions) => Promise<void>', description: '挂载可视化设计器；resolve 时界面与插件均已就绪；同一实例重复挂载以异常拒绝' },
    { name: 'unmount()', type: '() => void', description: '卸载设计器视图并保留实例与文档；在 mount() 挂起期间调用会使 mount() 以 AbortError 拒绝' },
    { name: 'dispose()', type: '() => void', description: '销毁实例并联动 unmount()，释放事件、插件与存储资源；销毁后再次调用操作方法会抛错' },
  ]"
/>

```ts
interface DesignerMountOptions {
  /** 挂载容器元素或 CSS 选择器；容器必须具有明确高度 */
  el: HTMLElement | string
  classPrefix?: string
  mode?: 'iframe' | 'standalone'
  plugins?: PluginInput[]
  presets?: DesignerPresets
  settings?: Partial<DesignerSettings>
  setup?: (host: Pick<Designer, 'use'>) => void | Promise<void>
  startup?: DesignerStartupOptions
  ui?: {
    infoBar?: boolean
    menuBar?: boolean
    optionsBar?: boolean
    panels?: boolean
    toolBar?: boolean
  }
  zIndex?: number
  onDirtyChange?: (dirty: boolean) => void
  onError?: (error: unknown) => void
}
```

- 设计器界面按需加载，默认在隔离 iframe 中挂载工作区；独立部署可指定 `mode: 'standalone'` 接管整页主题、标题与语言（卸载时自动恢复，每页最多挂载一个独立设计器）。
- 两种模式共用启动阶段：`modules`（10%）→ `designer`（60%）→ `workspace`（95%）→ `ready`（100%）；可通过 `startup.onStageChange` 监听进度、`startup.showLoading: false` 隐藏内置加载页、`startup.onRetry` 接管失败重试。
- `setup({ use })` 中注册的插件在挂载工作区前依次完成安装，并在卸载或启动失败时自动释放。
- iframe 与独立模式均通过 `onError` 转发工作区窗口的未捕获脚本异常和未处理的 Promise 拒绝。只有消息而无异常对象的事件（包括浏览器的 `ResizeObserver` 循环诊断）以 `Error` 转发，并保留浏览器的默认报告。

### attachDesigner()

`attachDesigner(container, options?)` 同步返回 `{ studio, ready, unmount }`。`ready` 在启动完成时 resolve，启动失败时 reject。未传 `options.studio` 时会创建实例并在 `unmount()` 时释放；传入已有实例时只卸载视图，实例由持有方销毁。

## 国际化 API

全库共享一套语言状态（默认 `DEFAULT_LOCALE = 'zh-CN'`），支持全局切换并同步所有设计器与打印器：

<ApiParams
  label="函数"
  :rows="[
    { name: 'registerLocaleMessages(messages)', type: '(messages: Record<string, LocaleMessages>) => () => void', description: '注册全局语言包，同一 key 按注册顺序覆盖；返回注销函数' },
    { name: 'setLocale(locale)', type: '(locale: string) => Promise<boolean>', description: '切换全局语言；被后续并发请求覆盖时返回 false；无可用译文时回退默认语言' },
    { name: 'configureAppI18n(options)', type: '(options: AppI18nOptions) => void', description: '配置异步加载器（createLocalLocaleLoader / createRemoteLocaleLoader）、语言存储与错误处理' },
    { name: 'restoreLocale()', type: '() => Promise<boolean>', description: '从已配置的语言存储显式恢复上次语言（与 persistPreferences 独立）' },
    { name: 'createPluginLocale(id, messages)', type: '(id: string, messages: Record<string, LocaleMessages>) => PluginLocaleResource', description: '创建插件命名空间语言包，可通过 ctx.locales.register() 或 registerPluginLocale() 注册' },
  ]"
/>

## 在线演示

<CodeDemo id="quick-start" title="设计器实例快速体验" :height="620" />

<CodeDemo id="mount-designer" title="命令式挂载与卸载演示" :height="600" />

### 宿主启动页

使用 `@printstack/print-studio/startup` 的 `startWithLoading(container, start, options?)`，可在加载宿主模块前先显示加载页。`start(showStage)` 可将 `showStage` 传给设计器的 `startup.onStageChange`，并通过 `startup.showLoading: false` 避免叠加第二张加载页。任务成功时返回任务结果；失败时拒绝 Promise 并保留重试界面。默认重试会重新加载页面，也可传入 `onRetry`，通过 `onRetryError` 接收重试失败。

同一容器一次只能运行一个 `startWithLoading()` 任务。`options.signal` 取消等待并移除加载页；已启动的任务须自行响应同一个信号。无构建工具的设计器挂载见[浏览器接入](/getting-started/installation#直接使用浏览器产物无构建工具)。
