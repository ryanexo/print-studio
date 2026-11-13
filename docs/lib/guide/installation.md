# 安装与项目集成

## 环境要求

- 浏览器环境运行（Chrome / Edge / Firefox / Safari 现代版本）；**不支持 Node SSR**。
- 纯 ESM 包；Node 22.12+ / pnpm（本仓库开发环境）。
- Vue 宿主使用兼容的 Vue 3.5+（Vue 已是库的运行时依赖）。

## 安装

```bash
pnpm add print-studio
```

若包源中没有此包（仓库源码不代表已发布 npm），在本仓库执行 `pnpm install && pnpm build:lib`，再回业务项目安装本地产物：

```bash
pnpm add "C:/path/to/print-studio/dist/lib"
```

两种方式任选其一。**样式无需手动导入**：设计器视图渲染在库自管的隔离 iframe 中；导出的 `print-studio/style.css` 仅作旧接入兼容保留。

## 包入口

| 入口 | 主要导出 | 用途 |
| --- | --- | --- |
| `print-studio` | `createPrintStudio`、`createErrorRuntime`、`definePlugin`、`createSandboxedPlugin`、`createPluginLocale`、`trans`、SaaS 之外的全部类型 | 工作区与基础设施（默认入口） |
| `print-studio/core` | `createElement`、`createPage`、`createTemplate`、`deserializeDocument`、`defineElement`、`elementRegistry`、`PAGE_PRESETS`、`DOCUMENT_VERSION`、`DesignerException` | 框架无关的文档模型与元素注册 |
| `print-studio/designer` | `mountPrintDesigner`、`createRemoteTemplateProvider` | 低阶挂载句柄 / 远程模板库 |
| `print-studio/runtime` | `createPrintRenderer` | 纯输出运行时 |
| `print-studio/vue` | `PrintDesigner`、`usePrintStudio`、`installDesigner`、`createEditorContext` | Vue 组件集成 |
| `print-studio/saas` | `createSaasClient`、`createSaasPlugin`、`createSaasTemplateProvider`、`SaasHttpError` | SaaS 后端集成 |

运行时依赖（自动安装）：`vue@^3.5`、`pinia@^4.1`、`tdesign-vue-next`、`vue-i18n`、`@vueuse/core`、`jspdf`。

## 接入流程总览

```text
创建工作区 createPrintStudio() / usePrintStudio()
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
import { PrintDesigner, usePrintStudio } from 'print-studio/vue'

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
import { createPrintStudio } from 'print-studio'

const studio = createPrintStudio({ storage: false })
await studio.mount({ el: '#designer' }) // 容器需有明确高度
```

**纯输出（无编辑能力）：**

```ts
import { createPrintRenderer } from 'print-studio/runtime'

const renderer = createPrintRenderer()
const { html } = await renderer.toHTML(template, input)
```

## 本地开发本仓库

```bash
pnpm install
pnpm dev          # 设计器主应用（端口 5188）
pnpm build:lib    # 构建 dist/lib
pnpm docs:dev     # 文档站（含 Playground）
```
