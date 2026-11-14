# 插件与扩展

库集成沿注册表扩展：自定义元素、解析器、命令与插件按注册机制接入，设计与输出实例分别装配。核心原则：**不硬编码元素类型分支，不绕过事件、命令、插件系统直连**。

## 扩展点选择

| 需求 | 扩展方式 |
| --- | --- |
| 新元素类型（HTML/PDF 输出 + 画布） | `ElementDefinition` 注册（`createPrintStudio({ elements })` 或插件 `ctx.canvas.registerElement`） |
| 新输出格式 | `DocumentParser` 注册（`createPrintStudio({ parsers })`） |
| 界面按钮 / 面板 / 命令 | 插件 `PluginDefinition` |
| 文案 | `createPluginLocale(id, messages)` |

## 自定义元素

```ts
import { defineElement } from '@printstack/print-studio/core'

const watermark = defineElement({
  type: 'watermark', // 全局唯一标识
  label: '水印',
  icon: 'app',
  order: 90,
  defaultSize: { width: 80, height: 20 },
  createProps: () => ({ text: 'WATERMARK', color: '#cccccc' }),
  toHtml(ctx) {
    // 必须返回合法 XHTML 片段
    const { text, color } = ctx.props as { text: string; color: string }
    return `<div style="color:${color}">${text}</div>`
  },
  toPdf(ctx) {
    /* jsPDF 绘制；返回 void */
  },
})
```

两种装配方式：

```ts
// 1. 实例级：创建时传入；附加元素与内置元素同 id 时覆盖内置定义
const studio = createPrintStudio({ elements: [watermark] })
const renderer = createPrintRenderer({ elements: [watermark] })

// 2. 插件内注册（可获得画布预览组件等视图能力）
const plugin = definePlugin({
  manifest: {
    apiVersion: '1.0',
    id: 'my-company:watermark',
    version: '1.0.0',
    permissions: ['canvas', 'document:write'],
  },
  setup(ctx) {
    ctx.canvas.registerElement(watermark, { replace: true })
  },
})
```

`ElementDefinition` 完整能力：`createProps / normalizeProps / inspectorSections / toHtml / toPdf / measureSize / paginate / overflow / pointBased / inlineEditable / fileDrop / resolveBindings / getMinSize / getResources / worker` 等。核心字段说明见 [table 元素页](./element-table) 的能力清单。

::: warning `toHtml` 返回值必须是合法 XHTML 片段（标签闭合、属性引号齐全）：PDF 解析器把该片段经 SVG foreignObject 光栅化以支持旋转元素。`toPdf` 仅在元素无旋转时调用，旋转由解析器统一处理。:::

## 自定义元素的字体资源

输出方法会按元素声明的字体请求准备资源并等待字体就绪，业务侧无需手工等待 `document.fonts.ready`：

- 元素侧：文本类元素实现 `getResources`，返回 `RenderResources`（`fonts?: FontRequest[]`，字段 `family / style? / text / weight?`），声明该元素渲染所需的字体：

```ts
getResources({ props }) {
  return {
    fonts: [
      {
        family: String(props.fontFamily),
        text: String(props.text),
        weight: String(props.fontWeight),
      },
    ],
  }
}
```

- 宿主侧：业务字体经 `createPrintStudio({ rendering: { fonts } })` 提供字体文件（`PrintFont`：`family / url` 必填，`weight?` 可选），或由页面可读取的 `@font-face` 提供。

## 插件 PluginDefinition

业务插件使用带清单的 `PluginDefinition`：

```ts
import { definePlugin } from '@printstack/print-studio'

const myPlugin = definePlugin({
  manifest: {
    apiVersion: '1.0',
    id: 'my-company:order-tools',
    version: '1.0.0',
    permissions: ['commands', 'events'], // 按需声明，未声明的能力访问会抛错
  },
  setup(ctx) {
    // ctx: PluginContext —— 命令、事件、画布、文档、模板库等扩展点
    const off = ctx.events.on('selection:changed', (payload) => {
      /* 业务逻辑 */
    })
    ctx.commands.register({
      id: 'order:export',
      title: '导出订单',
      run: (ctx) => {
        /* 业务逻辑 */
      },
    })
    return () => {
      off() // 清理监听与资源；卸载时按注册逆序自动调用
    }
  },
})

const studio = createPrintStudio({})
await studio.use(myPlugin) // 安装并启用；已安装时重新启用
```

运行时管理走 `studio.plugins`：

<ApiTable
  label="成员"
  :defaults="false"
  :rows="[
    { name: 'plugins.install(plugin)', type: '(plugin: PluginInput | LazyPlugin) => string', summary: '安装插件（不启用），返回插件 id' },
    { name: 'plugins.enable(id)', type: '(id: string) => Promise<void> | void', summary: '启用插件' },
    { name: 'plugins.disable(id)', type: '(id: string) => boolean', summary: '停用插件' },
    { name: 'plugins.uninstall(id)', type: '(id: string) => boolean', summary: '卸载插件' },
    { name: 'plugins.dispose(id)', type: '(id: string) => boolean', summary: '卸载插件，与 uninstall 等价' },
    { name: 'plugins.has(id)', type: '(id: string) => boolean', summary: '插件是否已安装' },
    { name: 'plugins.list()', type: '() => string[]', summary: '已安装插件 id 列表' },
    { name: 'plugins.load(plugin)', type: '(plugin: LazyPlugin) => Promise<void>', summary: '安装并启用懒加载插件' },
    { name: 'plugins.status(id)', type: &quot;(id: string) =&gt; 'missing' | PluginStatus&quot;, summary: '查询插件状态' },
    { name: 'studio.use(plugin)', type: '(plugin: PluginInput) => Promise<void> | void', summary: '便捷入口：安装并启用' },
  ]"
/>

- 兼容形态：不带清单的 `{ name, setup }` 是 `DesignerPlugin` 兼容形态（setup 收编辑器上下文），仅供内置与既有插件使用；业务插件必须带 `manifest`。
- 权限：`ctx` 各能力按清单 `permissions` 放行，全集为 `canvas / commands / data / document:read / document:write / events / locales / panels / preferences / rendering / templates / ui`。例如 `ctx.canvas.registerElement` 需要 `canvas` + `document:write`。
- 沙箱：`createSandboxedPlugin({ manifest, url, timeoutMs? })` 把插件隔离到 opaque-origin iframe 执行（`url` 须为 HTTP(S) 模块地址），只通过结构化消息注册命令、执行授权命令和访问文档快照。
- 插件文案：`createPluginLocale(id, messages)` 创建语言包，`id` 必须与清单一致，在 `setup` 中经 `ctx.locales.register(resource)` 注册，作用域语言包随插件装载生效。
- 插件状态事件：`plugin:registered` / `plugin:disposed` / `plugin:state-changed`，payload 含插件名。

### PluginContext 能力

命令可声明 `segment: { id, label, icon? }`：同一菜单分组内相同 `id` 的命令合并为一行分段选择器，通过 `checked` 返回选中态，点击后菜单保持展开。主题内置命令为 `view.theme.light`、`view.theme.dark`、`view.theme.system`，可按相同 ID 覆盖。

<ApiTable
  label="成员"
  :defaults="false"
  :rows="[
    { name: 'canvas', type: 'PluginCanvas', summary: '画布扩展：注册元素等（需 canvas + document:write）' },
    { name: 'commands', type: '{ execute; get; register; registerScoped }', summary: '命令注册与执行；register 收 PluginCommand（id / title / run 必填，可声明 icon / shortcut / group / help）；执行宿主命令须在清单 commands 中声明该命令 id' },
    { name: 'data', type: '{ provide(point, id, value) }', summary: '向扩展点提供数据' },
    { name: 'document', type: '{ getDocument; getPersistentDocument; load; normalize; suspendPersistence }', summary: '读取需 document:read，写入与暂停持久化需 document:write' },
    { name: 'errors', type: '{ capture }', summary: '异常统一汇入' },
    { name: 'events / hooks', type: '{ on }', summary: '订阅设计器事件（需 events 权限）' },
    { name: 'extensions', type: '{ contribute }', summary: '向宿主扩展点投稿' },
    { name: 'locales', type: '{ register(resource) }', summary: '注册插件语言包，资源 id 必须与清单一致' },
    { name: 'menu', type: '{ add(definition) }', summary: '注册菜单命令' },
    { name: 'onDispose(dispose)', type: '(dispose: PluginDisposer) => PluginDisposer', summary: '登记卸载清理函数' },
    { name: 'output', type: '{ download(filename, blob) }', summary: '下载文件（需 ui 权限）' },
    { name: 'overrides', type: '{ command(definition) }', summary: '覆盖已有命令' },
    { name: 'panels / tabs', type: '{ register(definition) }', summary: '注册面板 / 页签（需 panels 权限）' },
    { name: 'pluginId', type: 'string', summary: '当前插件清单 id' },
    { name: 'preferences', type: '{ register(storage) }', summary: '注册偏好存储（需 preferences 权限）' },
    { name: 'rendering', type: '{ active; runExternal }', summary: '外部渲染执行（需 rendering 权限）' },
    { name: 'signal', type: 'AbortSignal', summary: '插件作用域信号，插件卸载时中止' },
    { name: 'slots', type: '{ add(point, id, view) }', summary: '向槽位投递视图' },
    { name: 'templateLibrary', type: '{ register(provider) }', summary: '注册模板库来源（需 templates 权限），见下文' },
    { name: 'tools', type: '{ register(definition) }', summary: '注册工具按钮命令' },
    { name: 'ui', type: '{ toast; openExportDialog; finishExportDialog; completeExportDialog; exportDialog }', summary: '提示与导出对话框（需 ui 权限）' },
  ]"
/>

## 远程模板库

`@printstack/print-studio/designer` 提供 `createRemoteTemplateProvider(options)`，把自建模板服务接入模板库；在插件 `setup` 中经 `ctx.templateLibrary.register(provider)` 注册（清单需 `templates` 权限）：

```ts
import { definePlugin } from '@printstack/print-studio'
import { createRemoteTemplateProvider } from '@printstack/print-studio/designer'

const remoteTemplates = definePlugin({
  manifest: {
    apiVersion: '1.0',
    id: 'my-company:remote-templates',
    version: '1.0.0',
    permissions: ['templates'],
  },
  setup(ctx) {
    return ctx.templateLibrary.register(
      createRemoteTemplateProvider({
        id: 'my-company:remote',
        title: () => '公司模板库',
        manifestUrl: 'https://cdn.example.com/templates/manifest.json',
        headers: { Authorization: 'Bearer <token>' },
      }),
    )
  },
})
```

`RemoteTemplateProviderOptions` 选项：

<ApiTable
  label="选项"
  :defaults="false"
  :rows="[
    { name: 'id', type: 'string', summary: '来源唯一标识', required: true },
    { name: 'title', type: '() => string', summary: '来源展示名（分组标题）', required: true },
    { name: 'manifestUrl', type: 'string', summary: '清单地址，返回 RemoteTemplateManifest JSON；相对地址基于 location.href 解析', required: true },
    { name: 'headers', type: 'Record<string, string>', summary: '请求头（鉴权等）' },
    { name: 'fetcher', type: '(url, init?) => Promise<Response>', summary: '自定义请求实现（代理、测试替身）；缺省全局 fetch' },
  ]"
/>

清单 JSON 示例：

```json
{
  "templates": [
    {
      "id": "invoice-a4",
      "name": "标准发票",
      "category": "财务",
      "description": "A4 发票，含延续清单页",
      "url": "./invoice-a4.json"
    },
    {
      "id": "receipt-80",
      "name": "80mm 小票",
      "category": "零售",
      "description": "门店小票模板",
      "url": "./receipt-80.json"
    }
  ]
}
```

条目字段（`RemoteTemplateManifestItem`）：

<ApiTable
  label="条目字段"
  :defaults="false"
  :rows="[
    { name: 'id', type: 'string', summary: '模板标识', required: true },
    { name: 'name', type: 'string', summary: '模板名称', required: true },
    { name: 'category', type: 'string', summary: '分类' },
    { name: 'description', type: 'string', summary: '描述' },
    { name: 'url', type: 'string', summary: '文档 JSON 地址，相对清单地址解析；选用时才拉取（惰性加载）' },
    { name: 'document', type: 'PrintDocument', summary: '内联文档；存在时直接使用，不再请求 url；与 url 至少提供其一' },
  ]"
/>

自建来源亦可直接实现 `TemplateLibraryProvider` 契约：

```ts
interface TemplateLibraryProvider {
  id: string
  title: () => string // 来源展示名（分组标题）
  list(): TemplateLibraryEntry[] | Promise<TemplateLibraryEntry[]>
  create?(document: PrintDocument): Promise<void> // 支持把当前文档保存到该来源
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

清单或文档请求失败时，该来源在模板库面板显示加载失败，不影响其他来源。

## SaaS 集成

`createSaasClient / createSaasPlugin / createSaasTemplateProvider / SaasHttpError` 从主入口导出：

```ts
import { createSaasClient, createSaasPlugin } from '@printstack/print-studio'

const client = createSaasClient({/* SaasClientOptions */})
const plugin = createSaasPlugin(client, {
  workspace: true, // 实例文档持久化（自动保存 + 下载 JSON 命令）
  templates: true, // 接入 SaaS 模板库（布尔开关）
})
```

`createSaasPlugin` 选项（全部可选，缺省值见表）：

<ApiTable
  label="选项"
  :defaults="false"
  :rows="[
    { name: 'workspace', type: 'boolean', summary: '启用实例文档持久化' },
    { name: 'templates', type: 'boolean', summary: '启用 SaaS 模板库（经 createSaasTemplateProvider 接入）' },
    { name: 'exports', type: 'boolean', summary: '启用导出命令（导出作业轮询）' },
    { name: 'preferences', type: 'boolean', summary: '启用偏好持久化' },
    { name: 'logout', type: 'boolean', summary: '注册退出登录命令，缺省启用' },
    { name: 'saveDelayMs', type: 'number', summary: '自动保存防抖延迟（ms），缺省 800' },
    { name: 'initialSnapshot', type: 'PrintDocument', summary: '实例初始文档快照；传入后跳过远端初始化，以其为基线' },
    { name: 'initialRevision', type: 'number', summary: '实例初始版本号，缺省 0' },
  ]"
/>

`createSaasTemplateProvider` 供模板库来源使用；`SaasHttpError` 为 HTTP 失败异常类型。渲染管线依赖浏览器环境 API，不支持 Node SSR。
