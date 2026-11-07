# print-studio

可嵌入 Vue 3 后台管理项目的打印模板设计器，以及可独立调用的 HTML、PDF、打印预览和浏览器打印运行时。

模板以 `PrintDocument` JSON 保存。宿主项目负责模板列表、接口请求、权限和持久化；设计器负责编辑模板，运行时负责注入实际业务数据并输出。

## 目录

- [安装与运行环境](#安装与运行环境)
- [快速开始：独立输出](#快速开始独立输出)
- [后台管理项目接入](#后台管理项目接入)
- [预设数据源与页面模板](#预设数据源与页面模板)
- [设计器 API](#设计器-api)
- [运行时 API](#运行时-api)
- [存储与保存语义](#存储与保存语义)
- [插件、元素和解析器扩展](#插件元素和解析器扩展)
- [资源、打印与部署说明](#资源打印与部署说明)
- [构建与发布](#构建与发布)

## 安装与运行环境

```bash
npm install print-studio vue
```

需要 Vue `^3.5.0` 和支持 ES Modules 的现代浏览器，推荐使用 Vite 构建。包为 ESM，不提供 CommonJS `require()` 入口。TypeScript 类型随包提供。

设计器不要求宿主安装 Pinia 插件、配置组件自动导入或注册 TDesign 组件。样式需要显式引入一次，设计器容器必须具有明确的高度。

| 入口 | 用途 |
| --- | --- |
| `print-studio` | `createPrintStudio`、错误运行时、常用文档类型 |
| `print-studio/vue` | `PrintDesigner`、`createEditorContext`、设计器相关类型 |
| `print-studio/core` | 文档工厂、注册表、元素与解析器契约 |
| `print-studio/style.css` | 设计器完整样式，限定在 `.print-studio` 内 |

输出运行时无需挂载设计器。当前产品面向浏览器；PDF 的部分绘制、预览和打印依赖 DOM、Canvas 或 iframe，不承诺 Node.js 服务端渲染。SSR 项目请在客户端按需加载。

## 快速开始：独立输出

```ts
import { createPrintStudio } from 'print-studio'
import type { PrintDocument } from 'print-studio'
import { createElement, createPage, DOCUMENT_VERSION } from 'print-studio/core'

const page = createPage(210, 297, '订单')
page.elements.push(
  createElement('text', {
    x: 20,
    y: 20,
    width: 100,
    height: 10,
    props: { text: '订单号：{{ order.number }}' },
  }),
)

const template: PrintDocument = {
  name: '订单打印模板',
  version: DOCUMENT_VERSION,
  pages: [page],
}
const data = { order: { number: 'SO-20261107' } }
const instance = createPrintStudio()

const { html, warnings } = await instance.toHTML(template, data)
const { blob } = await instance.toPDF(template, data)
console.log(html, blob, warnings)

const preview = await instance.preview(template, data)
// 不再需要预览时调用：preview.close()

// 建议在用户点击打印按钮的事件中调用：
// await instance.print(template, data)

// 页面卸载时释放 Worker、预览及待处理任务：
// instance.dispose()
```

坐标、页面和元素尺寸使用毫米，旋转使用度。工厂会补齐文档节点需要的字段，推荐使用工厂创建节点，而不是手写不完整的节点对象。

`toHTML()` 返回完整 HTML 字符串；`toPDF()` 返回 PDF Blob。二者不会自动下载文件，也不会修改传入的模板和数据。

下载 PDF 示例：

```ts
const { blob } = await instance.toPDF(template, data)
const url = URL.createObjectURL(blob)
const anchor = document.createElement('a')
anchor.href = url
anchor.download = '订单.pdf'
anchor.click()
setTimeout(() => URL.revokeObjectURL(url), 4000)
```

## 后台管理项目接入

下面的 Vue 单文件组件演示：点击「设计模板」请求上次保存的模板，挂载设计器，保存到业务接口，在其他按钮中调用打印运行时。

接口约定：`GET /api/print-templates/:id` 直接返回 `PrintDocument` JSON；`PUT` 接收相同 JSON。请按实际后台响应结构调整。

```vue
<script setup lang="ts">
import { onBeforeUnmount, ref, shallowRef } from 'vue'
import { createPrintStudio } from 'print-studio'
import type { PrintDocument } from 'print-studio'
import { PrintDesigner } from 'print-studio/vue'
import 'print-studio/style.css'

const templateId = 'order'
const opened = ref(false)
const dirty = ref(false)
const template = shallowRef<PrintDocument>()
const designer = ref<InstanceType<typeof PrintDesigner>>()
const studio = createPrintStudio()

async function fetchTemplate(): Promise<PrintDocument> {
  const response = await fetch(`/api/print-templates/${templateId}`)
  if (!response.ok) {
    throw new Error('加载模板失败')
  }
  return response.json()
}

async function openDesigner(): Promise<void> {
  template.value = await fetchTemplate()
  dirty.value = false
  opened.value = true
}

async function saveTemplate(document: PrintDocument): Promise<void> {
  const response = await fetch(`/api/print-templates/${templateId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(document),
  })
  if (!response.ok) {
    throw new Error('保存模板失败')
  }
}

async function saveDesigner(): Promise<void> {
  await designer.value?.save()
}

function closeDesigner(): void {
  if (dirty.value && !window.confirm('存在未保存修改，确定关闭？')) {
    return
  }
  opened.value = false
}

async function previewOrder(): Promise<void> {
  const savedTemplate = await fetchTemplate()
  await studio.preview(savedTemplate, { order: { number: 'SO-001' } })
}

function handleError(error: unknown): void {
  console.error(error)
}

onBeforeUnmount(() => studio.dispose())
</script>

<template>
  <button @click="openDesigner">设计模板</button>
  <button @click="previewOrder">预览订单</button>
  <section v-if="opened && template" class="template-editor">
    <header>
      <button @click="saveDesigner">保存</button>
      <button @click="closeDesigner">关闭</button>
      <span v-if="dirty">存在未保存修改</span>
    </header>
    <print-designer
      ref="designer"
      :initial-document="template"
      :on-save="saveTemplate"
      @dirty-change="dirty = $event"
      @error="handleError"
    />
  </section>
</template>

<style scoped>
.template-editor {
  height: 800px;
  display: flex;
  flex-direction: column;
}
.template-editor > .print-studio {
  flex: 1;
  min-height: 0;
}
</style>
```

接口异常应由宿主统一展示或上报；设计器保存异常会保留未保存状态。外部「保存」按钮应调用 `save()`，仅调用 `getDocument()` 并自行发请求不会更新设计器的已保存标记。

需要减小后台页面的首次加载开销时，可延迟加载设计器：

```ts
import { defineAsyncComponent } from 'vue'

const PrintDesigner = defineAsyncComponent(async () => {
  const module = await import('print-studio/vue')
  return module.PrintDesigner
})
```

## 预设数据源与页面模板

```ts
import type { DesignerPresets } from 'print-studio/vue'
import { createElement, createTemplate } from 'print-studio/core'

const header = createTemplate('公司抬头')
header.id = 'company-header'
header.page.id = header.id
header.page.elements.push(
  createElement('text', {
    x: 20,
    y: 5,
    props: { text: '{{ company.name }}' },
  }),
)

const presets: DesignerPresets = {
  dataSources: [
    {
      key: 'company',
      label: '公司',
      schema: [{ name: 'name', type: 'string' }],
      sampleData: { name: '示例公司' },
    },
  ],
  pageTemplates: [header],
}
```

通过 `<print-designer :presets="presets" />` 传入：

- 未传 `initialDocument` 时，新文档自动带入预设数据源。
- 加载已保存文档时，不覆盖文档中的数据源；预设数据源以「数据」菜单命令提供，选择后仅导入尚不存在的 key。
- 预设页面模板通过「页面」菜单选择，导入后应用到当前页面；相同 ID 已存在时沿用文档中的定义。
- 页面模板是页眉、页脚或背景等复用内容，区别于保存到后台的整份打印文档。
- 具有 `baseTemplateId` 的页面模板要求基础模板已存在于当前文档中；请先导入基础模板。
- 预设是初始化配置，运行时修改预设数组不会重新注册菜单。切换配置时使用 Vue `key` 重新挂载设计器。

数据源声明用于字段选择和设计时数据预览，不会自动请求业务接口。真实打印时显式传入数据：

```ts
await instance.preview(template, { company: { name: '实际公司' } })
```

输入顶层键对应数据源 `key`；字符串属性可使用 `{{ company.name }}`。表格、循环区块等结构化数据应使用设计器配置绑定，保存整个 JSON 模型，避免只持久化 `pages` 而丢失数据源、页面模板和循环配置。

## 设计器 API

### Props

| 属性 | 类型 | 默认及行为 |
| --- | --- | --- |
| `initialDocument` | `PrintDocument` | 不传则创建空白文档；替换对象引用会加载新文档并重置历史 |
| `onSave` | `(document: PrintDocument) => Promise<void>` | 宿主保存回调；成功 resolve 后更新已保存标记，失败请 reject |
| `presets` | `DesignerPresets` | 数据源和页面模板候选项 |
| `storage` | `DocumentStorage \| false` | 默认 `false`，不访问宿主 localStorage |
| `rendering` | `{ worker?: boolean; workerTimeoutMs?: number }` | 默认关闭 Worker，超时默认 60000 ms |
| `settings` | `Partial<DesignerSettings>` | 初始画布设置，见下方 |
| `ui` | 可选布尔字段对象 | `menuBar / toolBar / optionsBar / panels / infoBar`，默认显示 |
| `zIndex` | `number` | 组件弹层层级配置，嵌入宿主弹窗时可调整 |
| `elements` | `ElementDefinition[]` | 自定义元素；同 type 覆盖内置定义 |
| `parsers` | `DocumentParser<unknown, unknown>[]` | 自定义解析器；同 id 覆盖内置实现 |
| `plugins` | `DesignerPlugin[]` | 初始化时安装的插件 |

`settings` 支持 `gridSize`（mm）、`guidesLocked`、`pageLayoutMode`（`vertical / horizontal / grid`）、`previewWithData`、`showGrid`、`showGuides`、`showMargins`、`showRulers`、`snapToElements`、`snapToGrid`、`snapToGuides`、`snapToMargins`。

除 `initialDocument` 的对象引用及 `onSave` 回调外，配置应视为初始化选项；修改配置后需要重新挂载，或在 `ready` 返回的上下文中调用对应领域 action。传入 `initialDocument` 后不要通过深层修改对象同步编辑状态；使用 `loadDocument()` 显式切换。

### Events

| 事件           | 参数            | 说明                                 |
| -------------- | --------------- | ------------------------------------ |
| `ready`        | `EditorContext` | 挂载完成，可订阅事件或安装扩展       |
| `dirty-change` | `boolean`       | 文档相对已保存快照的修改状态发生变化 |
| `error`        | `unknown`       | 命令、组件树或公开保存调用发生异常   |

`dirty-change` 不保证挂载时立即派发，宿主初始值可设为 `false`。错误经上下文错误运行时处理；`error` 事件不是所有内部异步错误的完整上报通道，需要统一上报时通过插件配置 `ctx.errors`。

### 组件实例方法

通过 Vue template ref 调用：

| 方法/属性 | 返回值 | 说明 |
| --- | --- | --- |
| `getDocument()` | `PrintDocument` | 当前文档的深拷贝 |
| `loadDocument(document)` | `void` | 加载文档，重置会话、历史和已保存基线 |
| `save()` | `Promise<void>` | 调用宿主保存回调 |
| `isDirty()` | `boolean` | 当前是否有未保存修改 |
| `context` | `EditorContext` | 状态、事件、命令、插件、注册表和错误运行时入口 |

`PrintDesigner` 卸载时会自动释放自己的上下文，不要提前手动销毁仍在使用的上下文。`createEditorContext()` 供高级集成使用，本身不创建完整 UI；自行创建时需要在结束后调用 `ctx.dispose?.()`。

## 运行时 API

### 创建和配置

```ts
const instance = createPrintStudio({
  rendering: { worker: true, workerTimeoutMs: 60000 },
  // elements: customElements,
  // parsers: customParsers,
  // errors: customErrorRuntime,
})
```

每个实例有独立的元素和解析器注册表。运行时不依赖设计器的当前编辑状态，应显式传入模板；如需输出尚未保存的内容，可使用 `designer.getDocument()`。

### 输出方法

| 方法 | 返回值 |
| --- | --- |
| `toHTML(template, data, options?, execution?)` | `Promise<{ html, warnings, execution }>` |
| `toPDF(template, data, options?, execution?)` | `Promise<{ blob, warnings, execution }>` |
| `preview(template, data, options?)` | `Promise<{ element, close, warnings }>` |
| `print(template, data, options?)` | `Promise<{ warnings }>` |
| `dispose()` | `void`，幂等；释放后实例不可继续调用 |

`data` 类型为 `Record<string, unknown>`，无业务数据时传 `{}`。`warnings` 为 `string[]`，包含绑定或资源降级告警，调用方应检查并决定是否继续业务流程。

HTML options：`{ title?: string }`。PDF options：`{ rasterPxPerMm?: number }`，默认光栅化密度为 300 dpi 对应的每毫米像素数，仅影响走光栅化路径的内容。

`execution` 参数为 `{ signal?: AbortSignal }`：

```ts
const controller = new AbortController()
const pending = instance.toHTML(
  template,
  data,
  { title: '订单' },
  {
    signal: controller.signal,
  },
)
// 取消：controller.abort()
const result = await pending
console.log(result.execution.backend, result.execution.durationMs)
```

返回的 `execution` 包含 `backend: 'main' | 'worker' | 'hybrid'`、`durationMs` 和可选 `reason`。Worker 默认关闭；启用后会依据浏览器支持、元素能力和自定义解析器决定执行位置。PDF 可采用 Worker 展开文档、主线程绘制的混合模式。取消不会保证立即抢占已开始的主线程同步绘制。

### 预览与打印选项

`BrowserOutputOptions` 支持：

| 字段                      | 说明                                         |
| ------------------------- | -------------------------------------------- |
| `container?: HTMLElement` | 预览 iframe 的挂载节点；不传则创建全屏预览层 |
| `signal?: AbortSignal`    | 中止加载中的输出任务                         |
| `timeoutMs?: number`      | iframe 及资源等待超时，默认 60000 ms         |

```ts
const container = document.querySelector<HTMLElement>('#print-preview')
if (container) {
  const handle = await instance.preview(template, data, { container })
  console.log(handle.element, handle.warnings)
  // 关闭宿主弹窗时：handle.close()
}
```

自定义容器必须有宽高，宿主负责关闭按钮。任务完成后的预览使用 `close()` 关闭；`signal` 主要用于取消加载过程。`print()` 调起浏览器打印界面，其 Promise 完成不代表纸张打印成功，也不区分用户确认与取消；浏览器不能据此进行静默打印或指定物理打印机。

### 异常处理

输出失败会先汇入 `instance.errors`，随后 Promise reject，调用方仍应捕获。

```ts
import { createErrorRuntime, createPrintStudio } from 'print-studio'

const errors = createErrorRuntime({
  report(event) {
    console.error(event.context.source, event.error)
  },
})
const studio = createPrintStudio({ errors })
try {
  await studio.toPDF(template, data)
} catch (error) {
  // 在此更新宿主界面的错误状态。
  console.error(error)
}
```

## 存储与保存语义

默认不自动写入 localStorage，模板的正式保存由 `onSave` 完成。一次保存使用当前文档的独立快照；保存期间继续编辑会保留未保存标记，并发保存请求会合并为当前进行中的请求。

可选的同步存储适配器用于本地草稿恢复及变更后的延迟写入：

```ts
import type { DocumentStorage } from 'print-studio/vue'

const storage: DocumentStorage = {
  get() {
    return localStorage.getItem('my-admin:order-template:draft')
  },
  set(json) {
    localStorage.setItem('my-admin:order-template:draft', json)
  },
}
```

通过 `:storage="storage"` 传入。`get()` 返回 JSON 字符串或 `null`，`set()` 接收 JSON 字符串。适配器不是异步后台 API；传入 `initialDocument` 时其内容优先于草稿。草稿写入不等于业务保存成功，不会替代 `onSave` 或重置未保存标记。

## 插件、元素和解析器扩展

插件通过 `ctx.commands` 注册菜单动作，通过 `ctx.events` 订阅事件，通过 `ctx.store()` 的命名空间 action 修改状态。返回清理函数释放自己注册的能力。

```ts
import type { DesignerPlugin } from 'print-studio/vue'

const plugin: DesignerPlugin = {
  name: 'host:document-observer',
  setup(ctx) {
    const off = ctx.events.on('document:changed', () => {
      console.log('文档发生变化', ctx.store().document.dirty)
    })
    return () => off()
  },
}
```

将插件传入 `:plugins="[plugin]"`。调试时可在 `ready` 回调中执行 `ctx.events.on('*', console.log)`，保存其返回的解绑函数并在结束时调用。

自定义元素遵循 `print-studio/core` 导出的 `ElementDefinition` 契约，传入设计器与输出实例的 `elements` 选项。类型标识必须稳定，保存的 JSON 通过该标识恢复；使用同一套元素定义保证设计与输出一致。运行时元素定义不应依赖 Vue 组件；设计器专用预览可通过插件注册。

自定义解析器遵循 `DocumentParser`，可通过 `parsers` 初始化选项替换 `html` 或 `pdf`。其 `parse(document, options)` 接收展开和绑定后的文档；HTML 解析器必须返回字符串，PDF 解析器必须返回 Blob。使用其他 ID 注册的解析器需要通过 `instance.parsers.get(id)` 自行调用，其 `parse()` 不自动执行公开输出方法的文档展开流程。

高级调用可访问 `instance.elements`、`instance.parsers` 注册表；`.register()` 不允许重复标识，替换前先 `.unregister()`。仅向运行时注册元素不会自动更新另一个设计器实例。

## 资源、打印与部署说明

- 图片、字体等资源应使用宿主可访问的 URL；需要鉴权的资源可由宿主转换为可访问地址或 data URL。iframe 和 Canvas 仍受浏览器跨域策略限制。
- 预览和打印会等待 iframe 资源，并返回资源加载告警；PDF 部分内容使用 Canvas，外链图片及字体效果应在目标浏览器验证。
- HTML 与 PDF 使用不同输出路径，字体、复杂样式或光栅化内容可能存在差异，请分别验收实际模板。默认 PDF 字体对中文等字符的支持受字体资源与绘制路径影响，应使用实际中文内容验证。
- 浏览器打印设置会影响缩放、页边距、页眉页脚等效果，建议使用实际纸张尺寸并在目标打印机验证。
- CSP 应允许应用实际使用的 iframe、图片、字体及 Worker 资源；开启 Worker 时需保留构建产物中的 Worker asset，不要只复制入口 JS。
- 设计器弹层挂载在组件内部；嵌入弹窗时应保证宿主容器尺寸、overflow 和层级设置合理。
- 模板保存接口应使用完整 JSON。模板、数据源 key、自定义元素 type 和页面模板 ID 需要由宿主保持兼容。

## 构建与发布

在源码仓库中执行：

```bash
pnpm install
pnpm build:lib
```

`../lib` 是完整包根目录，包含 `package.json`、本 README、入口 JS、类型声明、样式及 Worker 等资源。`pnpm build` 同样生成完整包，并额外构建独立演示应用。

生成的清单从仓库根 `../package.json` 继承包名、版本、依赖及发布元信息，将 `./lib/` 入口改为当前目录路径，移除开发依赖、开发脚本、private 和源码仓库的 files 限制。不要手改 `lib/package.json`，下次构建会重建。

本 README 的维护源文件为仓库中的 `LIBRARY-README.md`，每次库构建自动复制到 `lib/README.md`。

检查与打包：

```bash
cd lib
npm pack --dry-run
npm pack
```

可将生成的 `.tgz` 安装到宿主项目验证，再发布：

```bash
npm login --registry https://registry.npmjs.org
npm publish --access public --registry https://registry.npmjs.org
```

发布前在源码根目录调整版本及所需的 license、repository、author、publishConfig 等元信息，再重新构建。实际发布要求 npm 账号具有目标包名权限；构建不执行登录或上传。生成目录不携带 `prepack` 构建脚本，可单独复制到其他目录后直接 `npm pack` 或 `npm publish`，无需源码和构建工具。
