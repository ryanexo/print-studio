# 安装与环境配置

本页说明 Print Studio 的运行环境要求、包安装方式、无构建工具的浏览器直连部署，以及设计器与纯输出运行时的核心配置项与默认值。

## 环境要求

| 项目 | 要求与说明 |
| --- | --- |
| 浏览器 | Chrome / Edge / Firefox / Safari 现代版本；系统打印对话框行为由浏览器控制，建议按目标浏览器实际验收 |
| 模块格式 | npm 包提供 ESM 入口；同时提供 `dist/browser/` 下的浏览器 ESM 与 IIFE 产物 |
| 宿主框架 | 框架无关；Vue 是设计器视图的内部依赖，随 `@printstack/print-studio` 自动安装，React / Angular / 原生项目无需搭建 Vue 应用 |
| 移动端 | 可打开文档并输出；嵌入可视化设计器需要具备足够宽高的容器 |
| Node.js / SSR | 模板渲染依赖浏览器 DOM 与 Canvas，不在服务端直接运行；服务端输出需借助无头浏览器承载 |
| 跨域资源 | 远程图片与自定义字体受浏览器 CORS 和 CSP 策略影响，需使用实际业务资源验证 |

## 安装方式

### 使用包管理器安装（推荐）

::: code-group

```bash [pnpm]
pnpm add @printstack/print-studio
```

```bash [npm]
npm install @printstack/print-studio
```

```bash [yarn]
yarn add @printstack/print-studio
```

:::

若需连接本地桌面端执行静默打印，可按需安装桥接包（详见 [桌面打印桥接](/output/desktop-bridge)）：

```bash
pnpm add @printstack/bridge
```

### 包导出入口一览

| 导出路径 | 用途 |
| --- | --- |
| `@printstack/print-studio` | 主入口：设计器实例、挂载函数、插件、国际化、hiprint 迁移工具与核心类型 |
| `@printstack/print-studio/printer` | 纯输出运行时：`createPrinter()` 与 9 种内置元素定义（不含编辑 UI） |
| `@printstack/print-studio/core` | 框架无关文档模型、元素注册表、纯函数创建器与反序列化工具 |
| `@printstack/print-studio/vue` | Vue 3 集成：`useDesigner()`、`<PrintDesigner>` 与 `installDesigner()` |
| `@printstack/print-studio/ui` | 设计器内置 UI 基础件（`SForm`、按钮组等），面向扩展开发者在自定义面板中复用 |

### 直接使用浏览器产物（无构建工具）

不使用 Vite / Webpack 等构建工具时，可下载并解压 `@printstack/print-studio`，将整个 `dist/browser/` 目录部署到静态资源服务器，并保留其中的 `assets/` 相对路径：

- `print-studio.es.js`：浏览器原生 ESM 入口
- `print-studio.iife.js`：普通 `<script>` 入口，通过全局变量 `window.PrintStudio` 访问
- `print-studio.css`：预编译样式（可选，设计器挂载时亦可按需加载）

浏览器 ESM 接入示例：

```html
<link rel="stylesheet" href="./dist/browser/print-studio.css" />
<div id="print-designer" style="height: 80vh"></div>

<script type="module">
  import { createDesigner } from './dist/browser/print-studio.es.js'

  const studio = createDesigner()
  await studio.mount({ el: '#print-designer' })
</script>
```

普通 `<script>`（IIFE）接入示例：

```html
<link rel="stylesheet" href="./dist/browser/print-studio.css" />
<div id="print-designer" style="height: 80vh"></div>

<script src="./dist/browser/print-studio.iife.js"></script>
<script>
  const studio = window.PrintStudio.createDesigner()
  studio.mount({ el: '#print-designer' }).catch((error) => {
    console.error('设计器挂载失败：', error)
  })
</script>
```

## 核心配置项与默认值

调用 `createDesigner(options)` 或 `useDesigner(options)` 时，常用配置项及默认值如下（完整列表见 [设计器实例 API](/api/designer)）：

| 配置项 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `storage` | `DocumentStorage \| false` | `false` | 自动草稿存储；默认关闭，传入 `{ get(), set() }` 后自动保存与恢复本地草稿 |
| `onSave` | `(document: PrintDocument) => Promise<void>` | 未配置 | 业务保存回调；配置后界面「保存」按钮与 `studio.document.save()` 才可用 |
| `initialDocument` | `PrintDocument` | 未配置 | 初始文档对象；优先于自动草稿，省略且无草稿时打开内置欢迎模板 |
| `persistPreferences` | `boolean` | `false` | 界面偏好持久化（主题、画布背景、面板布局）；设为 `true` 后默认使用 `localStorage` |
| `preferenceStorage` | `PreferenceStorage` | `localStorage` 实现 | 自定义偏好存储位置，仅在 `persistPreferences: true` 时生效 |
| `defaultPreferences` | `DesignerPreferences` | `{}` | 默认界面偏好。`themeMode` 可选 `'light'`、`'dark'` 或 `'system'`，省略时使用 `'system'` |
| `defaultElementType` | `string` | `'text'` | 点击画布默认创建的元素类型 |
| `classPrefix` | `string` | `'ps'` | 设计器自有 BEM 类名前缀（TDesign 组件保留 `t-` 前缀） |
| `rendering.imageLoadTimeoutMs` | `number` | `15000` | 单张图片从开始加载到解码完成的超时上限（ms） |
| `rendering.fonts` | `PrintFont[]` | `[]` | 输出与测量所需的自定义字体文件声明 |

### 设置默认主题

将设计器嵌入浅色容器时，可以在创建实例时指定浅色主题。

```ts
import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({
  defaultPreferences: { themeMode: 'light' },
})
await studio.mount({ el: '#designer' })
```

开启 `persistPreferences` 后，用户保存的有效主题优先于 `defaultPreferences.themeMode`。`useDesigner` 和 `attachDesigner` 创建工作区时也接受 `defaultPreferences`。

### 草稿与偏好配置示例

业务系统统一由服务端管理模板时，建议保持 `storage: false`，配置 `onSave` 持久化模板 JSON，并按需开启界面偏好持久化：

```ts
import { createDesigner } from '@printstack/print-studio'
import type { DesignerOptions, PrintDocument } from '@printstack/print-studio'

async function saveTemplateToServer(
  templateId: string,
  document: PrintDocument,
): Promise<void> {
  const response = await fetch(`/api/templates/${templateId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(document),
  })
  if (!response.ok) {
    throw new Error(`模板保存失败：HTTP ${response.status}`)
  }
}

const options: DesignerOptions = {
  storage: false,
  persistPreferences: true,
  onSave: (document) => saveTemplateToServer('order-a4', document),
  rendering: {
    imageLoadTimeoutMs: 15000,
  },
}

const studio = createDesigner(options)
```

## 常见安装问题

- **样式丢失或界面错乱**：确认项目能解析包内 CSS 入口（`design-system.css`）；无构建工具场景直接部署 `dist/browser/` 并保留 `assets/` 相对路径。
- **配套包版本**：`@printstack/bridge`、`@printstack/protocol` 与主包同期发布、配套演进，建议统一升级；协议细节见[自定义通信协议](/output/protocol)。
- **内网 / 离线环境**：包不含字体与业务图片资源；自定义字体通过 `rendering.fonts` 声明，远程图片需允许 CORS。
- **模块格式报错**：npm 入口仅支持 ESM，要求宿主支持 `export` 与顶层 `await` 的现代打包配置；无构建工具场景使用 `dist/browser/` 下的浏览器 ESM 或 IIFE 产物。

更多排查见 [FAQ：安装与初始化](/guide/faq/install-init)。

## 下一步

- 跑通第一个可运行示例：[快速开始](./quick-start)
- 理解核心对象、坐标系与生命周期：[核心概念与架构](./concepts)
