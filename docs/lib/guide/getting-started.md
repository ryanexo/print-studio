# 安装与快速开始

## 构建与安装库包

本仓库根包是私有开发包，实际可发布包由 `vite.lib.config.ts` 生成到 `dist/lib/`。在仓库中执行：

```bash
pnpm install --frozen-lockfile
pnpm build:lib
npm pack ./dist/lib
```

将生成的 `print-studio-0.1.0.tgz`（版本以根 `package.json` 为准）安装到宿主项目：

```bash
pnpm add ./print-studio-0.1.0.tgz vue@^3.5.0
```

已发布到业务使用的 npm registry 后，可直接安装相应版本的 `print-studio`。库提供 ESM、类型声明、CSS 及 Worker 资源，使用 Vite 等支持这些资源的构建工具接入，保留完整库产物。

## 从零生成 HTML

在浏览器应用中调用：

```ts
import type { PrintDocument } from 'print-studio'
import { createPrintStudio } from 'print-studio'
import { createElement, createPage, DOCUMENT_VERSION } from 'print-studio/core'

const studio = createPrintStudio()
const page = createPage(210, 297, '订单')
const title = createElement(
  'text',
  { x: 15, y: 20, width: 120, height: 12 },
  studio.elements,
)
title.props.text = '订单号：{{ order.number }}'
page.elements.push(title)

const template: PrintDocument = {
  version: DOCUMENT_VERSION,
  name: '订单模板',
  pages: [page],
}

try {
  const result = await studio.toHTML(template, {
    order: { number: 'SO-2026-001' },
  })
  console.log(result.html, result.warnings, result.execution)
} finally {
  studio.dispose()
}
```

`createPrintStudio()` 为每个实例装配内置元素与 HTML / PDF 解析器。`createElement` 的第三个参数使用该实例的 `elements`，确保创建与渲染使用同一注册表；`core` 导出的全局注册表本身不会自动装配内置元素。

## 生成 PDF

在同一运行时的生命周期内，使用 `toPDF`：

```ts
const result = await studio.toPDF(template, {
  order: { number: 'SO-2026-001' },
})
const url = URL.createObjectURL(result.blob)
const link = document.createElement('a')
link.href = url
link.download = '订单.pdf'
link.click()
setTimeout(() => URL.revokeObjectURL(url), 1000)
```

该片段延续前例中的文档与实例，应在 `studio.dispose()` 前执行。PDF 返回 `Blob`，可下载或上传；调用浏览器打印请使用 `studio.print()`。

## 下一步

查看[完整订单设计示例](./recipe)，从空文档完成页眉页脚、动态明细、签收区域和标签排版。按功能查阅[设计操作 API](./design-api)、[内置元素属性](./elements)与[布局组合](./layout)；查看[打印运行时](./runtime)了解取消、预览、超时与资源释放；查看 [Vue 设计器](./designer)接入模板编辑与保存。
