# Print Studio

浏览器端打印模板设计器与输出运行时。可视化设计打印文档，注入业务数据后生成 HTML / PDF，或调用浏览器预览与打印。既可作为独立 Web 应用运行，也可嵌入任意前端项目，还提供不挂设计器界面的纯输出运行时。

项目没有服务端程序、数据库或内置业务数据接口：文档模型、数据绑定和布局计算全部在浏览器内完成，实际打印数据由调用方传入。

## 功能特性

- **可视化设计器**：Vue 组件或命令式挂载；多页管理、页面模板、标尺参考线、网格吸附、框选对齐、撤销重做、面板停靠；界面渲染在库自管的隔离 iframe 中，宿主零样式接入。
- **内置元素**：文本、矩形、圆形、线条、图片、条形码、二维码、表格（支持跨页、表头重复、合并与汇总）。
- **数据绑定**：数据源声明结构，字符串属性 `{{ 路径 | 格式化器 }}` 表达式与结构化绑定注入业务数据；循环区块展开明细、跟随区块定位签字区、文档变量取页码。
- **预览与打印**：注入本次数据调用浏览器预览与打印，支持容器嵌入、取消与超时控制。
- **HTML / PDF 导出**：生成独立 HTML 与 PDF Blob，字体收集嵌入，旋转元素光栅化，可选 Worker 预处理。
- **注册表驱动扩展**：自定义元素、解析器、命令、插件、面板与表单控件按注册表装配，设计器与输出实例分别隔离。

## 环境要求与安装

- **运行环境**：设计器、预览、打印和 PDF 导出依赖浏览器 DOM / Canvas，不支持 Node.js / SSR 服务端渲染。
- **依赖**：`print-studio` 发布包为纯 ESM；Vue、Pinia 等运行时依赖随包自动安装（Vue 使用 `^3.5.0`），非 Vue 宿主无需编写 Vue 组件或安装 Pinia 插件。
- **开发本仓库**：Node.js 22.12+（Vite 8 要求 `^20.19.0 || >=22.12.0`，Vitest 5 要求 `^22.12.0`），包管理器为 pnpm；CI 使用 Node 24 + pnpm 12。

在业务项目中安装：

```bash
pnpm add print-studio
```

若包源中没有此包（仓库源码不代表已发布 npm），先在本仓库执行 `pnpm install && pnpm build:lib`，再回到业务项目安装本地库产物，路径替换为实际绝对路径：

```bash
pnpm add "C:/path/to/print-studio/dist/lib"
```

发布库产物时使用根目录脚本；根目录是私有工作区，真正发布的是构建生成的 `dist/lib` 包：

```bash
pnpm publish:lib:dry-run # 构建并执行 npm 发布校验，不上传
pnpm pack:lib           # 构建并生成 print-studio-<version>.tgz
pnpm publish:lib        # 构建并发布 dist/lib
```

版本号来自根目录 `package.json`，每次发布前先更新该文件中的 `version`。上述发布脚本会强制使用 npm 官方 registry（`https://registry.npmjs.org/`）；安装、构建等其他场景仍使用本机现有 registry 配置。需要发布其他 dist-tag 时，可直接执行 `npm publish ./dist/lib --registry=https://registry.npmjs.org/ --tag next`。

样式无需手动导入：设计器界面样式随隔离 iframe 内联加载，`print-studio/style.css` 为兼容保留导出。

### 包导出

| 导入路径 | 内容 |
| --- | --- |
| `print-studio` | 工作区工厂 `createPrintStudio`、文档与输出类型、错误运行时 |
| `print-studio/vue` | `PrintDesigner` 组件、`usePrintStudio()`、`createEditorContext` 与插件/预设类型 |
| `print-studio/designer` | 命令式挂载 `mountPrintDesigner` 及挂载选项类型 |
| `print-studio/runtime` | 纯输出运行时 `createPrintRenderer` |
| `print-studio/core` | `createElement` / `createPage` / `deserializeDocument` / `defineElement`、元素注册表、模型类型与领域异常 |
| `print-studio/style.css` | 兼容保留的作用域样式导出，当前接入无需导入 |

## 快速上手

### Vue 项目

`usePrintStudio()` 在 setup 作用域创建工作区，传给 `PrintDesigner` 后，业务代码与画布操作同一份文档；页面卸载时自动清理实例：

```vue
<script setup lang="ts">
import { PrintDesigner, usePrintStudio } from 'print-studio/vue'

const studio = usePrintStudio({
  storage: false, // 关闭自动草稿，由 onSave 决定保存时机
  async onSave(document) {
    // 业务保存：等待持久化完成后再 resolve，失败抛错
    localStorage.setItem('print-demo', JSON.stringify(document))
  },
})

// 初始化模板：代码与界面编辑同一份数据
studio.document.rename('客户通知单')
const page = studio.page.active
const notice = page.elements.add({
  type: 'text',
  x: 20,
  y: 30,
  width: 170,
  height: 20,
})
page.elements.updateProps(notice, {
  fontSize: 16,
  text: '您好，{{ customer.name }}',
})

// 注入本次打印数据
const input = { customer: { name: '张女士' } }
</script>

<template>
  <main
    style="height: 100vh; display: grid; grid-template-rows: auto minmax(0, 1fr); gap: 8px"
  >
    <button @click="studio.print(input)">打印</button>
    <PrintDesigner :studio="studio" />
  </main>
</template>
```

要点：

- **容器需要明确高度**，设计器界面填满其容器。
- `studio.preview(input)` 打开打印预览；`studio.print(input)` 调用浏览器打印（返回不代表设备出纸成功）；`studio.toHTML(input)` / `studio.toPDF(input)` 生成 HTML 字符串 / PDF Blob 交给宿主下载或上传。
- 不传 `studio` 时，`PrintDesigner` 也可用 `initial-document`、`on-save`、`storage` 等 props 独立工作，并通过 `ready` / `dirty-change` / `error` 事件与 `context` / `getDocument()` / `loadDocument()` / `save()` 等成员交互。
- 也可在非组件代码中使用 `createPrintStudio()`（`print-studio` 主入口）创建同一工作区，能力与 `usePrintStudio()` 相同。

### 非 Vue 项目

`createPrintStudio()` 返回的工作区提供与 Vue 同构的命令式挂载：

```ts
import { createPrintStudio } from 'print-studio'

const studio = createPrintStudio({ storage: false })

// 挂载可视化设计器；resolve 即界面就绪，容器需要有明确高度
await studio.mount({ el: '#designer' })

// 编辑文档：界面操作与代码修改同一份数据
studio.document.rename('订单模板')
const page = studio.page.active
const cell = page.elements.add({
  type: 'text',
  x: 20,
  y: 30,
  width: 100,
  height: 12,
})
page.elements.updateProps(cell, { text: '订单号：{{ order.number }}' })

// 注入业务数据：预览、打印或生成文件
const input = { order: { number: 'SO-001' } }
const { html } = await studio.toHTML(input)
const { blob } = await studio.toPDF(input)
await studio.preview(input)
await studio.print(input)

// 卸载界面：文档保留，可再次 mount；页面退出时释放工作区
studio.unmount()
studio.dispose()
```

`mount()` 失败或就绪前卸载会 reject，调用方应捕获并 `dispose()` 工作区。界面配置（`ui` / `settings` / `plugins` / `zIndex`）与回调（`onDirtyChange` / `onError`）作为 `mount` 选项传入；工作区创建选项仍在 `createPrintStudio` 配置。

命令式 API 的完整说明（文档读写、页面元素操作、撤销历史、选区与状态订阅等）见官方文档[接入总览](https://print-studio-docs.github.io/guide/integration)。

### 已有模板直接输出

不挂设计器界面时，使用 `print-studio/runtime` 的纯输出运行时；注意参数顺序为模板在前、数据在后：

```ts
import { createPrintRenderer } from 'print-studio/runtime'
import type { PrintDocument } from 'print-studio'

const template: PrintDocument = /* 业务保存的模板 JSON */
const renderer = createPrintRenderer()

const input = { order: { number: 'SO-001' } }
const { html, warnings } = await renderer.toHTML(template, input)
const { blob } = await renderer.toPDF(template, input)
await renderer.print(template, input)

renderer.dispose()
```

业务侧持久化的模板 JSON 可先经 `print-studio/core` 的 `deserializeDocument()` 校验补全再使用。

## 项目架构

### 分层与依赖

`core` 为框架无关层，提供文档模型、数据绑定、文档展开分页、几何与渲染原语；`elements` / `parser` / `designer` 自上而下复用核心能力，`core` / `parser` 不引入设计器或 Vue 组件。元素差异全部通过注册表和能力契约表达，没有硬编码元素类型分支；国际化经由全局唯一的 vue-i18n 运行时共享。`plugins` 是独立于设计器内核的业务与集成插件目录，插件通过公开插件契约接入设计器；`designer/plugins` 保留设计器内置插件、插件运行时和扩展点实现。

| 使用形态 | 入口 | 说明 |
| --- | --- | --- |
| 独立 Web 应用 | `pnpm dev` | 本仓库自带的设计器应用，用于开发与演示 |
| 嵌入式设计器 | `PrintDesigner` / `studio.mount({ el })` / `mountPrintDesigner` | 完整可视化编辑，界面运行于隔离 iframe |
| 纯输出 | `createPrintRenderer` / `studio.toHTML()` / `studio.toPDF()` | 不挂 UI，模板 + 数据直接生成 HTML / PDF / 打印 |

设计器状态由 `src/designer/stores/editor-store.ts` 聚合领域子 store（文档、页面、元素、选区、历史、视图等）；交互通过命令与事件总线组织；异常统一汇入上下文错误运行时。扩展（插件、命令、自定义元素与解析器）按注册表装配，详细契约见官方文档「扩展」章节与 [.agents/extension-guide.md](.agents/extension-guide.md)。

### 目录结构

```text
.
├── .agents/                 开发约束细则：架构、编码、扩展与术语
├── build/                   构建插件：共享配置、iframe 框架、库清单与 CSS 作用域
├── docs/lib/                官方文档站源码（VitePress：指南、自动生成 API、示例演练场）
├── scripts/                 浏览器端验证脚本（verify-*.mjs，需按脚本说明运行）
├── src/
│   ├── index.ts             包主入口：createPrintStudio 与公共类型
│   ├── studio.ts            工作区实现：编辑运行时与 facade 装配
│   ├── studio-types.ts      DesignStudio 工作区 facade 类型契约
│   ├── vue.ts               Vue 入口：PrintDesigner、usePrintStudio、createEditorContext
│   ├── designer.ts          命令式挂载入口：mountPrintDesigner
│   ├── app/                 独立 Web 应用（main / bootstrap / app.vue）
│   ├── plugins/             可选业务与集成插件（当前包含 SaaS）
│   ├── core/                框架无关层：文档模型、数据绑定、展开分页、几何与渲染原语
│   ├── elements/            八种内置元素定义、预览与共用表格实现
│   ├── parser/              HTML / PDF 解析器、渲染运行时与 Worker
│   ├── designer/            设计器：上下文、facade、iframe 框架、store、命令、事件、内置插件、交互与界面
│   ├── runtime/             纯输出运行时与浏览器预览 / 打印输出
│   ├── components/          通用组件（s-form 表单、弹窗、按钮组、错误边界）
│   ├── composables/         通用组合式函数
│   ├── locales/             唯一 i18n 运行时与翻译资源（内置 zh-CN）
│   └── styles/              Tailwind 入口与 TDesign 主题
├── tests/                   Playwright E2E（设计器框架、教程与文档示例）
├── vite.config.ts           Web 应用构建配置
└── vite.lib.config.ts       库构建配置（ESM + 类型声明）
```

单元测试位于各模块就近的 `__tests__/` 目录。

### 业务与集成插件

`src/plugins/` 按插件名称组织可选能力，每个插件集中维护客户端、插件实现、类型、应用适配器和测试。当前的 `src/plugins/saas/` 提供远程工作区、模板库、导出与偏好存储；其 `app/` 子目录包含独立 Web 应用适配器和登录入口，应用专用文件不参与公共库声明生成。

业务插件通过 `PluginDefinition` 的 `manifest` 声明标识、版本与权限，通过 `setup(ctx)` 获取 `PluginContext` 并注册宿主能力，卸载时释放所持资源。`src/designer/plugins/` 负责设计器内置能力与插件运行机制，新增业务集成统一放入 `src/plugins/<name>/`。源码归类不改变包的公共入口，SaaS 仍从 `print-studio/saas` 导入。

## 开发与构建

### 启动开发环境

```bash
pnpm install --frozen-lockfile
pnpm dev
```

开发服务监听 `http://localhost:5188`（`host: true`，实际地址以 Vite 输出为准）。嵌入示例直接导入库产物，首次运行前需先执行 `pnpm build:lib`。

### 命令

| 命令 | 说明 |
| --- | --- |
| `pnpm dev` | 启动独立设计器开发服务（端口 `5188`） |
| `pnpm typecheck` | `vue-tsc --noEmit` 类型检查 |
| `pnpm build` | 类型检查 + Web 构建 + 库构建 + 文档站构建 |
| `pnpm build:web` | 类型检查并构建 Web 应用到 `dist/web/` |
| `pnpm build:lib` | 类型检查并构建库产物到 `dist/lib/` |
| `pnpm preview` | 预览 Web 构建结果 |
| `pnpm test` | 运行 Vitest 单元测试 |
| `pnpm lint` / `pnpm lint:oxlint` | ESLint / Oxlint 检查 |
| `pnpm format` / `pnpm format:check` | Prettier 写入 / 检查 |
| `pnpm docs:dev` | 本地启动文档站（先构建库与演练场） |
| `pnpm docs:build` | 构建文档站静态产物 |
| `pnpm docs:preview` | 预览文档站构建结果 |
| `pnpm docs:api` | 构建库产物并校验文档 API 类型 |
| `pnpm docs:playground` | 单独构建文档站演练场 bundle |
| `pnpm docs:test` | Playwright 运行文档示例 E2E（`tests/docs/`） |
| `pnpm publish:lib` | 构建库并将 `dist/lib/` 实际发布到 npm |
| `pnpm publish:docs` | 触发 GitHub Actions 部署文档站 |

### 构建产物与部署

- **Web 应用**：`pnpm build:web` 产出 `dist/web/`，资源为相对路径（`base: './'`），整体部署到任意静态 HTTP 服务即可。
- **组件库**：`pnpm build:lib` 产出 `dist/lib/`（ESM、类型声明、`package.json` 由构建自动生成，版本取自根包）。`pnpm publish:lib` 构建并实际发布；本地验证可用 `npm pack ./dist/lib` 生成压缩包安装。
- **文档站**：推送 master 自动部署到 https://print-studio-docs.github.io/ ，也可用 `pnpm publish:docs` 手动触发。

### 测试与验证

提交前必须通过 `pnpm build`。单元测试覆盖模型、几何、数据展开、表格、运行时、实例隔离与扩展契约：

```bash
pnpm test
pnpm test -- src/core/__tests__/document-expand.test.ts
```

浏览器端验证脚本与 E2E 位于 `scripts/` 与 `tests/`，其中 `pnpm docs:test` 运行文档示例的 Playwright 用例；其余脚本按文件头说明运行。涉及事件流的修改，可在 dev 控制台观察事件流：

```js
const off = window.__designer.events.on('*', console.log)
off()
```

### 开发约束

- 修改前先阅读 [AGENTS.md](AGENTS.md) 与 [.agents/](.agents/) 下的架构、编码、扩展与术语细则。
- 保持核心层依赖边界，新能力优先通过注册表与扩展点接入，不绕过事件、命令、插件系统直连。

## 官方文档

完整的功能说明、API 参考与进阶用法（数据绑定、内置元素、扩展开发、常见问题排查等）见官方文档站：

**https://print-studio-docs.github.io/**

- [快速上手](https://print-studio-docs.github.io/guide/getting-started)：从创建项目到预览、打印的完整流程
- [接入总览](https://print-studio-docs.github.io/guide/integration)：安装、初始化、挂载、输出与销毁
- [在线演练场](https://print-studio-docs.github.io/guide/playground)：浏览器内直接体验全部示例

文档站源码位于仓库 `docs/lib/`，`pnpm docs:dev` 可本地阅读。
