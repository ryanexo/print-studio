# Print Studio

**框架无关的 Web 打印模板设计与输出工具包** —— 在原生 HTML / JavaScript、React、Vue、Angular 等任意前端项目中嵌入可视化设计器，或脱离设计器直接将模板 JSON 与业务数据渲染为预览、浏览器打印、HTML 或 PDF。

模板以 JSON 保存，业务数据在输出时注入，适用于商品标签、快递面单、订单、出入库单与报表批量打印等场景。**宿主项目不需要使用 Vue**，Vue 组件入口仅为可选的集成方式。

> **[官方文档](https://print-studio-docs.github.io)** · **[桌面客户端下载](https://github.com/ryanexo/print-studio/releases)** · **[在线设计器](https://print-studio-docs.github.io/designer/index.html)** · **[在线演练场](https://print-studio-docs.github.io/playground/index.html)** · **[官方QQ群1128218276](https://qm.qq.com/q/NZeGxPpT6C)**

---

## 核心特性

- **框架无关与样式隔离**：默认在隔离 `iframe` 中挂载设计器，加载页与内部样式由库自动管理，避免污染宿主页面；也支持 `mode: 'standalone'` 独立接管页面。
- **9 种内置打印元素**：文本（支持画布内联编辑与变量插入）、矩形、圆形、线条、钢笔路径、图片、条形码（10 种码制）、二维码（支持 Logo 与纠错级别）及表格（多级表头、跨页分页、动态合行与汇总行）。
- **数据驱动与自动分页**：支持 `{{ expr | formatter }}` 数据绑定、数据源 Schema、循环区块、跟随块、页面模板（含继承与奇偶页变体）及溢出延续页。
- **纯输出运行时（`/printer`）**：无需加载编辑界面，独立完成打印预览、浏览器打印、HTML 导出与 PDF 导出；npm ESM 入口按需加载 PDF 绘制库。
- **可扩展机制**：支持权限受控插件（`definePlugin` / `createSandboxedPlugin`）、自定义元素（`defineElement`）、自定义解析器（`DocumentParser`）、自定义打印目标（`PrintTarget`）与远程模板库。
- **平滑迁移 hiprint**：内置 `convertHiprintTemplate`，兼容 `getJson()` 与 `getJsonTid()` 模板转换，并输出结构化告警。

## 快速开始

### 安装

```bash
npm install @printstack/print-studio
# 或
pnpm add @printstack/print-studio
```

本包提供 ESM 入口，适用于现代浏览器。设计器挂载和模板渲染均依赖浏览器 DOM 环境，请在客户端执行，勿在 SSR 阶段调用。

### 方式一：嵌入可视化设计器（任意框架 / DOM 挂载）

确保容器元素具有明确高度，调用 `studio.mount({ el })` 即可挂载；组件卸载时调用 `studio.dispose()` 释放资源。

#### 原生 TypeScript / JavaScript

```ts
import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({
  onSave: async (document) => {
    await fetch('/api/templates/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(document),
    })
  },
})

await studio.mount({ el: '#print-designer' })

studio.toast('设计器已就绪', 'success')

// 不再使用时释放：
// studio.dispose()
```

#### React

```tsx
import { useEffect, useRef } from 'react'
import { createDesigner } from '@printstack/print-studio'

export function PrintDesigner() {
  const container = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const el = container.current
    if (!el) return

    const studio = createDesigner()
    let disposed = false

    studio.mount({ el }).catch((error) => {
      if (!disposed) {
        console.error('设计器挂载失败', error)
      }
    })

    return () => {
      disposed = true
      studio.dispose()
    }
  }, [])

  return <div ref={container} style={{ height: '80vh' }} />
}
```

### 方式二：Vue 3 集成

```vue
<script setup lang="ts">
import { onScopeDispose } from 'vue'
import { PrintDesigner, useDesigner } from '@printstack/print-studio/vue'

const studio = useDesigner()
onScopeDispose(() => studio.dispose())
</script>

<template>
  <div style="height: 80vh">
    <PrintDesigner :studio="studio" />
  </div>
</template>
```

### 方式三：不挂载设计器，直接打印与导出 PDF

已有模板时，任何前端项目都可以直接引入主入口的纯输出打印器：

```ts
import { createPrinter, type PrintDocument } from '@printstack/print-studio'

// 应用内复用实例，页面或组件卸载时再调用 printer.dispose()
const printer = createPrinter()

// 建议在「打印」按钮的点击回调中调用，避免被浏览器弹窗策略拦截
export async function printOrder(template: PrintDocument, orderNo: string) {
  await printer.print(template, { orderNo })
}

export async function exportOrderPdf(template: PrintDocument, orderNo: string) {
  const { blob } = await printer.toPDF(template, { orderNo })
  return blob
}
```

- 同一实例还提供 `printer.preview(template, data, options?)` 和 `printer.toHTML(template, data, options?)`。
- 请勿在调用 `print()` 后立即调用 `printer.dispose()`；`print()` 完成只表示打印任务已提交给浏览器或打印目标，不代表用户已确认或设备已出纸。

### 方式四：无构建工具直接使用浏览器产物

只需预览、打印或导出时，部署 `dist/browser/print-studio.printer.es.js` 或 `dist/browser/print-studio.printer.iife.js` 单文件即可。ESM 直接导入 `createPrinter`，IIFE 使用 `window.PrintStudioPrinter.createPrinter()`；两者均无需加载设计器或额外样式。

需要设计器时，部署整个 `dist/browser/` 目录并保留文件相对路径。推荐使用 ESM 轻入口：先显示加载页，再请求运行时；`mountDesigner` 返回就绪后的挂载句柄。

```html
<div id="print-designer" style="height: 80vh"></div>

<script type="module">
  import { mountDesigner } from './dist/browser/print-studio.loader.js'

  const mounted = await mountDesigner(document.querySelector('#print-designer'))
</script>
```

`print-studio.es.js` 直接暴露 SDK API。IIFE 单文件通过 `window.PrintStudio` 暴露同一套 API，不支持在脚本下载期间显示加载页：

```html
<link rel="stylesheet" href="./dist/browser/print-studio.css" />
<div id="print-designer" style="height: 80vh"></div>

<script src="./dist/browser/print-studio.iife.js"></script>
<script>
  const studio = PrintStudio.createDesigner()
  studio.mount({ el: '#print-designer' })
</script>
```

## 常见业务场景

### 1. 读取、保存与解析模板 JSON

```ts
import { createPrinter } from '@printstack/print-studio'

// 加载业务系统保存的模板 JSON
studio.document.loadJson(templateJson)

// 导出当前完整模板 JSON 交给后端存储
const updatedTemplateJson = studio.export.json()

// 不挂载设计器时，解析某页实际生效的页面模板（自动处理继承与奇偶页变体）
const printer = createPrinter()
const activeTemplate = printer.document.resolveTemplate(doc, doc.pages[0], 1)
printer.dispose()
```

在 `createDesigner({ onSave })` 中配置保存回调后，「文件 → 保存模板」会把当前文档交给宿主。「文件 → 另存为 JSON」始终下载模板文件，不调用保存回调。

### 2. 连接桌面客户端实现静默打印

安装 `@printstack/bridge` 后，可通过插件将设计器模板交给 Print Studio 桌面客户端渲染并提交系统打印队列：

```ts
import { createDesigner } from '@printstack/print-studio'
import { createPrintClient } from '@printstack/bridge'
import { createPrintPlugin } from '@printstack/bridge/studio'

const studio = createDesigner()
const client = createPrintClient({ account: '订单工作台' })

await studio.plugins.use(createPrintPlugin({ client }))
// 用户主动申请授权；配对码模式需传入六位码
await client.pair()
const job = await studio.print({ orderNo: '1001' }, { target: 'desktop' })
console.log(job.id)
```

- 打印目标共用 `signal` 选项。路由会在分派前检查取消状态，分派后由目标处理信号。
- `desktop` 类型由 `@printstack/bridge/studio` 声明。未设置默认插件目标时，省略 `target` 调起浏览器打印。
- 桌面端首次连接时需在桌面确认来源或完成配对；页面卸载时调用 `client.dispose()`。
- 无界面打印器可使用 `createPrinter({ printTargets: [createPrintTarget({ client })] })`。
- 更多接入说明见 [桌面打印桥接](https://print-studio-docs.github.io/output/desktop-bridge)。

### 3. 迁移 hiprint 模板

支持转换 hiprint 的 `getJson()` 与 `getJsonTid()` 输出：

```ts
import { convertHiprintTemplate } from '@printstack/print-studio'

const { document, warnings } = convertHiprintTemplate(hiprintJson)
if (warnings.length > 0) {
  console.warn('转换警告:', warnings)
}
studio.document.load(document)
```

导入前建议检查 `warnings`；自定义类型（`options.types`）与分页转换限制见 [模板格式与迁移](https://print-studio-docs.github.io/integration/hiprint-migration#hiprint-模板转换)。

## 核心 API 与配置说明

### `createDesigner(options?: DesignerOptions)`

| 配置项 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `initialDocument` | `PrintDocument` | 未配置 | 启动时加载的文档，优先于 `storage` 与 `createDocument` |
| `createDocument` | `() => PrintDocument` | 内置空白文档 | 用于新建文档，以及未提供初始文档且无草稿时的初始化 |
| `onSave` | `(document: PrintDocument) => Promise<void>` | `undefined` | 「文件 → 保存模板」和 `document.save()` 使用的持久化回调 |
| `storage` | `DocumentStorage \| false` | `false` | 文档草稿自动保存存储（默认关闭，不写 `localStorage`） |
| `persistPreferences` | `boolean` | `false` | 是否持久化主题、画布背景与面板布局等界面偏好；设为 `true` 时默认使用 `localStorage` |
| `preferenceStorage` | `PreferenceStorage` | `localStorage`（开启持久化时） | 自定义界面偏好存储，配合 `persistPreferences: true` 使用 |
| `classPrefix` | `string` | `'ps'` | BEM 与 TDesign 组件类名前缀（小写字母开头，仅含小写字母、数字和连字符段） |
| `defaultElementType` | `string` | `'text'` | 通过 `elements.add()` 省略 `type` 时的默认元素类型 |
| `strictInitialDocument` | `boolean` | `false` | `initialDocument` 包含未注册元素时是否抛 `DesignerException` |
| `elements` / `parsers` / `resources` | 扩展定义数组 | 内置 9 种元素与 HTML/PDF 解析器 | 注册自定义元素、解析器或共享资源包 |
| `rendering` | `{ fonts?: PrintFont[]; imageLoadTimeoutMs?: number }` | `imageLoadTimeoutMs: 15000` | 自定义字体与图片加载超时配置 |
| `pluginPolicy` | `{ permissions?: readonly PluginPermission[] }` | 不限制 | 限制业务插件允许声明的最大权限集合 |
| `errors` | `ErrorRuntime` | 自动创建 | 自定义宿主错误运行时 |

### `studio.mount(options: DesignerMountOptions)`

| 配置项 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `el` | `HTMLElement \| string` | **必填** | 挂载容器节点或 CSS 选择器（须具备明确高度） |
| `mode` | `'iframe' \| 'standalone'` | `'iframe'` | `'iframe'` 隔离渲染；`'standalone'` 接管整个文档流（同页仅限一个） |
| `setup` | `(host: Pick<Designer, 'use'>) => Promise<void> \| void` | `undefined` | 内置插件加载后、工作区初始化前执行，适合装配可选插件 |
| `plugins` | `PluginInput[]` | `undefined` | 启动时自动安装的插件列表 |
| `presets` | `{ dataSources?: DataSource[]; pageTemplates?: PageTemplate[] }` | `undefined` | 预置数据源与页面模板 |
| `settings` | `Partial<DesignerSettings>` | 见下方说明 | 初始视图设置（标尺、参考线、吸附、网格等） |
| `ui` | `{ menuBar?; optionsBar?; toolBar?; panels?; infoBar?: boolean }` | 全部显示 | 界面区块显隐开关 |
| `startup` | `{ showLoading?: boolean; onStageChange?; onRetry? }` | `showLoading: true` | 启动加载页控制与四阶段回调（`modules → designer → workspace → ready`） |
| `classPrefix` | `string` | 沿用 `createDesigner` 配置 | 覆盖当前视图的类名前缀（修改需重新挂载） |
| `zIndex` | `number` | `undefined` | 视图容器层级 |
| `onDirtyChange` / `onError` | 回调函数 | `undefined` | 文档脏状态变更与运行期错误回调 |

> `settings` 默认值：`showRulers: true`、`showGuides: true`、`showMargins: true`、`showGrid: false`、`gridSize: 5`、`snapToElements: true`、`snapToGuides: true`、`snapToMargins: true`、`snapToGrid: false`、`guidesLocked: false`、`clickToCreate: false`、`pageLayoutMode: 'vertical'`、`previewWithData: false`。

### `Designer` 实例核心能力速查

| 域 / 方法 | 常用能力 |
| --- | --- |
| 生命周期 | `mount(options)`、`unmount()`、`dispose()` |
| `document` | `data`、`dirty`、`create()`、`load(doc)`、`loadJson(json)`、`rename(name)`、`save()` |
| `page` | `active`、`list`、`create()`、`duplicate()`、`update()`、`remove()`、`setActive()`；每页含 `elements`（`add`/`update`/`updateProps`/`remove`/`move` 等） |
| `template` | 页面模板的 `list`、`create()`、`import()`、`update()`、`remove()`、`apply()`、`detach()` |
| `dataSource` / `repeatGroup` / `followBlock` | 数据源、循环区块与跟随块的增删改查 |
| `edit` / `selection` / `history` | 对齐分布、复制粘贴、微调层级、选区管理、`undo()` / `redo()` / `commit()` |
| 输出与预览 | `toHTML()`、`toPDF()`、`export.{html, pdf, json}()`、`preview(input?, { mode: 'iframe' \| 'designer' })`、`print(input?, options?)` |
| 扩展与状态订阅 | `use()`、`plugins.*`、`events.on()`、`state.{getSnapshot, subscribe}()`（适配 `useSyncExternalStore`）、`errors` |

### `createPrinter(options?: PrinterOptions)` 注意事项

- 支持 `elements`、`parsers`、`resources`、`rendering`、`printTargets` 与 `errors` 配置。
- **注意**：向 `createPrinter({ elements })` 传入 `elements` 会**替换**而非追加内置元素；若要在内置元素基础上扩展，请传入 `elements: [...builtinElements, myElement]` 或通过 `resources: [{ elements: () => [myElement] }]` 注册。
- PDF 使用原生旋转变换，条码与二维码的码图以矢量输出。

### 内置打印元素

| `type` | 名称 | 快捷键 | 默认尺寸 (mm) | 核心能力 |
| --- | --- | --- | --- | --- |
| `text` | 文本 | `T` | `80 × 12` | 画布内联编辑、变量插入、`autoHeight`、自定义字体（内容字段为 `props.text`） |
| `rect` | 矩形 | `R` | `60 × 40` | 填充、描边、圆角 `radius`、实/虚/点线 |
| `ellipse` | 圆形 | `E` | `40 × 40` | 椭圆/圆形、填充、描边与线型 |
| `line` | 线条 | `L` | `80 × 1` | 点驱动直线几何、线宽与虚线样式 |
| `pen-path` | 钢笔路径 | `P` | `40 × 20` | 贝塞尔曲线锚点与控制柄、闭合路径填充 |
| `image` | 图片 | `I` | `50 × 50` | `contain` / `cover` / `fill` 裁剪模式、支持文件拖放创建 |
| `barcode` | 条形码 | `B` | `50 × 18` | 基于 JsBarcode，支持 `CODE128`、`EAN13`、`EAN8`、`UPC`、`CODE39` 等 10 种码制 |
| `qrcode` | 二维码 | `Q` | `24 × 24` | 固定 `1:1` 比例、纠错级别 `L/M/Q/H`、自动/手动版本与中心 Logo |
| `table` | 表格 | `G` | `120 × 40` | 数组绑定 `bindings.rows`、多级表头、序号列、动态合行、汇总行、跨页分页与溢出延续 |

## 进阶配置与扩展

### 国际化与界面偏好

- **全局共享语言**（默认 `DEFAULT_LOCALE = 'zh-CN'`）：使用 `registerLocaleMessages(packs)` 注册自定义语言包，通过 `await setLocale(locale)` 切换；如需持久化语言，通过 `configureAppI18n({ storage, loaders })` 配置后显式调用 `await restoreLocale()` 恢复。
- **界面偏好持久化**：默认不持久化；开启 `createDesigner({ persistPreferences: true })` 后默认写入 `localStorage`，也可同时传入 `preferenceStorage` 替换存储介质。
- **文档草稿存储**：独立于偏好设置，需在 `createDesigner({ storage })` 中单独配置。

### 样式前缀与 UI 复用

- **类名前缀**：默认 `ps`，可通过 `createDesigner({ classPrefix: 'ps2' })`、`studio.mount({ el, classPrefix: 'ps2' })` 或 Vue 组件 `class-prefix` prop 定制（修改需重新挂载视图）。
- **Vue 宿主复用设计系统**：从 `@printstack/print-studio/ui` 导入 `SForm`、`ButtonGroup`、表单注册接口与 `useKeyboardShortcuts`，配合 `@printstack/print-studio/design-system.css`（无需宿主配置 Tailwind CSS）；若需自定义组件密度，可在 Tailwind CSS 4 入口引入 TDesign 基础样式与 `@printstack/print-studio/theme.css` 复用语义色。表单文案自动跟随 Print Studio 的全局语言设置。

### 运行时扩展能力

- **插件**：通过 `definePlugin({ manifest, setup })` 声明所需权限并在 `setup(ctx)` 中注册命令、面板、菜单、工具、打印目标或语言包；第三方不可信脚本可使用 `createSandboxedPlugin()` 在隔离沙箱中运行。
- **自定义元素**：通过 `@printstack/print-studio` 的 `defineElement()` 定义元素模型与 `toHtml` / `toPdf` 渲染逻辑，在初始化或插件 `ctx.canvas.registerElement()` 中注册。
- **自定义解析器与打印目标**：实现 `DocumentParser` 或 `PrintTarget` 即可扩展新的输出格式与打印通道；打印插件通过 `declare module '@printstack/print-studio'` 向 `PrintTargetTypes` 声明自己的目标类型。

## 文档导航

- **快速上手与设计器**：[快速开始](https://print-studio-docs.github.io/getting-started/quick-start) · [设计器实例 API](https://print-studio-docs.github.io/api/designer) · [Vue 集成接口](https://print-studio-docs.github.io/api/vue)
- **输出与数据绑定**：[纯输出运行时](https://print-studio-docs.github.io/output/headless-printer) · [数据源与动态绑定](https://print-studio-docs.github.io/guide/advanced/data-binding) · [导出与批量输出](https://print-studio-docs.github.io/output/export-and-batch)
- **扩展与实践**：[插件与自定义扩展](https://print-studio-docs.github.io/guide/advanced/plugins-and-extensions) · [桌面打印桥接](https://print-studio-docs.github.io/output/desktop-bridge) · [业务案例](https://print-studio-docs.github.io/examples/) · [常见问题与排查](https://print-studio-docs.github.io/guide/faq/)
- **在线体验与社区**：[官方文档](https://print-studio-docs.github.io) · [在线设计器](https://print-studio-docs.github.io/designer/index.html) · [在线演练场](https://print-studio-docs.github.io/playground/index.html) · [官方QQ群1128218276](https://qm.qq.com/q/NZeGxPpT6C)
