# 安装与项目集成

## 环境要求

- **浏览器运行环境**：Chrome / Edge / Firefox / Safari 现代版本；模板渲染依赖 DOM / Canvas，**不支持 Node SSR**。
- **模块格式**：纯 ESM 包，不提供 CommonJS 接入。
- **Vue 宿主**：使用兼容的 Vue 3.5+（Vue 已是库的运行时依赖，随包自动安装）。

## 安装

::: code-group

```bash [npm]
npm install @printstack/print-studio
```

```bash [pnpm]
pnpm add @printstack/print-studio
```

```bash [yarn]
yarn add @printstack/print-studio
```

:::

**样式无需手动导入**：设计器视图渲染在库自管的隔离 iframe 中，样式随 iframe 内联加载。

::: tip 运行时依赖 `vue@^3.5`、`pinia@^4.1`、`vue-i18n`、`tdesign-vue-next`、`tdesign-icons-vue-next`、`@vueuse/core`、`jspdf` 随安装自动引入；无需为设计器单独安装 Pinia 插件。:::

## 包入口

| 入口 | 主要导出 | 用途 |
| --- | --- | --- |
| `@printstack/print-studio` | `createPrintStudio`、`createErrorRuntime`、`definePlugin`、`createSandboxedPlugin`、`createPluginLocale`、`trans`、SaaS 客户端与插件（`createSaasClient`、`createSaasPlugin` 等）及全部公共类型 | 实例与基础设施（默认入口） |
| `@printstack/print-studio/core` | `createElement`、`createPage`、`createTemplate`、`deserializeDocument`、`defineElement`、`elementRegistry`、`PAGE_PRESETS`、`DOCUMENT_VERSION`、`DesignerException` | 框架无关的文档模型与元素注册 |
| `@printstack/print-studio/designer` | `mountPrintDesigner`、`createRemoteTemplateProvider` | 低阶挂载句柄 / 远程模板库 |
| `@printstack/print-studio/runtime` | `createPrintRenderer` | 纯输出运行时 |
| `@printstack/print-studio/vue` | `PrintDesigner`、`usePrintStudio`、`installDesigner`、`createEditorContext` | Vue 组件集成 |
| `@printstack/print-studio/saas` | `createSaasClient`、`createSaasPlugin`、`createSaasTemplateProvider`、`SaasHttpError` | SaaS 后端集成（同名导出也在默认入口中提供） |

## 接入流程总览

```text
创建实例 createPrintStudio() / usePrintStudio()
        │
        ├─ 需要可视化编辑 → studio.mount({ el }) 或 <PrintDesigner :studio="studio" />
        │
        ├─ 代码编辑模板 → studio.page / elements / template / dataSource …
        │
        └─ 已有模板 JSON → createPrintRenderer() 直接输出
        │
        ▼
输出：preview() / print() / toHTML() / toPDF() / export.json()
```

## 最小接入骨架

**Vue 项目：**

```vue
<script setup lang="ts">
import { PrintDesigner, usePrintStudio } from '@printstack/print-studio/vue'

const studio = usePrintStudio({ storage: false })
</script>

<template>
  <div style="height: 80vh">
    <PrintDesigner :studio="studio" />
  </div>
</template>
```

**非 Vue 宿主：**

```ts
import { createPrintStudio } from '@printstack/print-studio'

const studio = createPrintStudio({ storage: false })
await studio.mount({ el: '#designer' }) // 容器需有明确高度
```

**纯输出（无编辑能力）：**

```ts
import { createPrintRenderer } from '@printstack/print-studio/runtime'

const renderer = createPrintRenderer()
const { html } = await renderer.toHTML(template, input)
```
