# Print Studio

`@printstack/print-studio` 是一个**不限制前端框架**的浏览器打印工具包。原生 HTML / JavaScript、React、Vue、Angular 等项目都可以挂载可视化设计器，也可以不接入设计器，直接用已有模板预览、打印或导出 HTML / PDF。

模板以 JSON 保存，业务数据在输出时传入，适用于商品标签、快递面单和出入库单等场景。**宿主项目不需要使用 Vue**；Vue 组件只是可选的集成方式。

[官方文档](https://print-studio-docs.github.io) · [在线设计器](https://print-studio-docs.github.io/designer/index.html) · [在线演练场](https://print-studio-docs.github.io/playground/index.html) · [官方QQ群1128218276](https://qm.qq.com/q/NZeGxPpT6C)

---

## 安装

```sh
npm install @printstack/print-studio
```

本包提供 ESM 和 CommonJS 入口，适用于现代浏览器。用 npm 安装后，通过 Vite 等构建工具解析包名；设计器挂载和模板渲染请在客户端执行，不在 SSR 阶段调用。

---

## 直接使用浏览器产物

不使用 npm 构建工具时，下载并解压 `@printstack/print-studio`，部署 `dist/browser/` 目录。该目录包含浏览器 ESM 入口 `print-studio.es.js`、IIFE 入口 `print-studio.iife.js`、可选样式 `print-studio.css` 和 `assets/` 下的渲染 Worker。部署时需保留这些文件的相对路径。

```html
<link rel="stylesheet" href="./dist/browser/print-studio.css" />
<div id="print-designer" style="height: 80vh"></div>

<script type="module">
  import { createDesigner } from './dist/browser/print-studio.es.js'

  const studio = createDesigner()
  await studio.mount({ el: '#print-designer' })
</script>
```

IIFE 入口通过 `window.PrintStudio` 暴露同一套 API：

```html
<script src="./dist/browser/print-studio.iife.js"></script>
<script>
  const studio = PrintStudio.createDesigner()
  studio.mount({ el: '#print-designer' })
</script>
```

## 快速开始

### 挂载设计器

#### DOM 挂载（以 React 为例）

```jsx
import { useEffect, useRef } from 'react'
import { createDesigner } from '@printstack/print-studio'

export function PrintDesigner() {
  const container = useRef(null)

  useEffect(() => {
    const el = container.current
    if (!el) {
      return
    }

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

#### Vue

```vue
<script setup lang="ts">
import { PrintDesigner, useDesigner } from '@printstack/print-studio/vue'

const studio = useDesigner()
</script>

<template>
  <div style="height: 80vh">
    <PrintDesigner :studio="studio" />
  </div>
</template>
```

### 语言与界面偏好

语言全局共享：从 `@printstack/print-studio` 导入 `registerLocaleMessages` 注册自定义语言包，并通过 `await setLocale(locale)` 切换。界面偏好默认不持久化；设置 `persistPreferences: true` 后使用 `localStorage`，也可同时传入 `preferenceStorage` 更换存储。语言持久化通过 `configureAppI18n({ storage })` 单独配置，并显式调用 `restoreLocale()` 恢复。文档草稿需单独配置 `storage`。

加载页由库显示和关闭；宿主无需导入 Vue 或加载页样式。独立部署可使用 `studio.mount({ el, mode: 'standalone', setup })`，在 `setup({ use })` 中装配可选插件。

Vue 宿主可从 `@printstack/print-studio/ui` 导入 `SForm`、`ButtonGroup`、表单注册接口及 `useKeyboardShortcuts`，并引入预编译的 `@printstack/print-studio/design-system.css` 复用设计器样式；此入口不要求宿主配置 Tailwind CSS。如宿主自行定义组件密度，可在 Tailwind CSS 4 入口引入 TDesign 基础样式与 `@printstack/print-studio/theme.css`，复用语义色和 TDesign 主题样式。表单文案使用 Print Studio 的语言设置。

浅色主题色板位于 `src/styles/theme-colors.css`；`--light-bg-*` 控制中性背景和控件层级，`--light-primary` 及 `--light-primary-*` 控制品牌色和导航选中态。默认填充分段控件使用 `--light-bg-control` 作为轨道色，`--light-bg-surface` 作为选中块颜色。

设计器深色色板位于 `src/styles/dark-theme.css`；修改该文件并重新构建即可更新设计器、加载页和打印预览的深色界面。导航选中背景、悬停、按下和文字分别使用 `--dark-selected-background`、`--dark-selected-hover`、`--dark-selected-active` 和 `--dark-selected-text`；未选中导航的文字和悬停颜色使用 `--dark-text-secondary`、`--dark-bg-surface-hover` 和 `--dark-navigation-hover-text`。选中标签和菜单悬停使用 `--dark-primary-solid`，标签边框使用 `--dark-primary`。填充分段选项共用选中背景和文字色，控件轨道使用 `--dark-bg-control`。状态背景可使用 `--color-success-surface`、`--color-warning-surface` 和 `--color-danger-surface`，均由共享色板派生。历史午夜蓝色板保存在 `src/styles/themes/midnight-blue/dark-theme.css`，可复制到 `src/styles/dark-theme.css` 后重新构建以恢复。共享的 `theme.css` 也使用当前色板，桌面客户端通过该入口复用；主题不改变打印页面内容。

设计器的 BEM 类名和 TDesign 组件类名默认使用 `ps` 前缀。可在创建时传入 `createDesigner({ classPrefix: 'ps2' })`，或在挂载视图时传入 `studio.mount({ el, classPrefix: 'ps2' })` 覆盖该视图的前缀；Vue 组件也支持 `class-prefix` prop。前缀以小写字母开头，仅允许小写字母、数字和由连字符分隔的非空段；修改配置需重新挂载视图。

---

### 连接桌面客户端

```ts
import { createPrintClient } from '@printstack/bridge'
import { createPrintPlugin } from '@printstack/bridge/studio'

const client = createPrintClient()
await studio.plugins.use(createPrintPlugin({ client }))
const job = await studio.print(input, { target: 'desktop' })
```

桌面端首次连接时确认网页来源。页面卸载时调用 `client.dispose()`。更多说明见[桌面打印连接](https://print-studio-docs.github.io/reference/client)。

### 不挂载设计器：打印与导出 PDF

有现成模板时，任何前端项目都可以直接使用 `/printer` 入口。以下两个函数接收 `PrintDocument` 模板对象；`orderNo` 是示例数据键，应按模板中的数据绑定替换。

```js
import { createPrinter } from '@printstack/print-studio/printer'

const printer = createPrinter()

// 在「打印」按钮的点击回调中调用。
export async function printOrder(template, orderNo) {
  await printer.print(template, { orderNo })
}

export async function exportOrderPdf(template, orderNo) {
  const { blob } = await printer.toPDF(template, { orderNo })
  return blob
}
```

同一入口还提供 `preview()` 和 `toHTML()`。在页面或组件卸载时调用 `printer.dispose()`，不要在提交打印任务后立即销毁实例。`print()` 完成只表示打印任务已提交，不代表用户确认或设备已出纸。

### 读取和保存模板 JSON

拿到设计器实例 `studio` 后，可以加载从业务系统读出的 `templateJson`；需要让设计器的「保存」按钮写回业务系统时，可在创建实例时传入 `onSave` 回调。

```js
studio.document.loadJson(templateJson)

// 取得完整的模板 JSON，可交给宿主应用保存。
const updatedTemplateJson = studio.export.json()
```

不挂载设计器时，可通过 `@printstack/print-studio/core` 的 `resolveDocumentTemplate(document, page, pageNumber?)` 读取页面实际应用的页面模板，包含继承和奇偶页变体。

### 迁移 hiprint 模板

```js
import { convertHiprintTemplate } from '@printstack/print-studio'

const { document, warnings } = convertHiprintTemplate(hiprintJson)
studio.document.load(document)
```

支持 hiprint 的 `getJson()` 和 `getJsonTid()` 输出。导入前检查 `warnings`；自定义类型和分页的转换限制见[迁移指南](https://print-studio-docs.github.io/guide/template-format#hiprint-模板转换)。

## 文档

- [工作区 API](https://print-studio-docs.github.io/reference/studio) · [Vue 集成](https://print-studio-docs.github.io/reference/vue-designer) · [模板保存与加载](https://print-studio-docs.github.io/guide/getting-started)
- [纯输出 API](https://print-studio-docs.github.io/reference/renderer) · [数据绑定](https://print-studio-docs.github.io/reference/data-binding) · [批量打印与导出](https://print-studio-docs.github.io/tutorial/batch)
- [插件与扩展](https://print-studio-docs.github.io/reference/plugins) · [业务示例](https://print-studio-docs.github.io/examples/product-label) · [常见问题](https://print-studio-docs.github.io/guide/troubleshooting)
