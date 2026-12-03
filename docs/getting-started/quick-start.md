# 快速开始

本页通过最小可运行示例，演示在三种典型形态下接入 Print Studio：任意框架 DOM 挂载设计器、Vue 3 组件嵌入设计器、以及基于已有模板的无界面纯输出。

## 前置条件

- 已按 [安装与环境配置](./installation) 安装 `@printstack/print-studio`（现代浏览器环境）。
- 挂载可视化设计器时，宿主容器元素必须具有**明确高度**（例如 `height: 80vh` 或固定像素高度）。

## 方式一：DOM 挂载设计器（任意前端框架）

适用于原生 TypeScript / React / Angular 等任意前端项目，无需手动引入样式文件。

1. 在页面中准备具有明确高度的挂载容器：

```html
<div id="print-designer" style="height: 80vh"></div>
```

2. 创建设计器实例并挂载，在页面或组件卸载时释放实例：

```ts
import { createDesigner } from '@printstack/print-studio'
import type { Designer } from '@printstack/print-studio'

export async function initDesigner(container: HTMLElement): Promise<Designer> {
  const studio = createDesigner({
    storage: false,
    onSave: async (document) => {
      localStorage.setItem('my-print-template', JSON.stringify(document))
    },
  })

  try {
    await studio.mount({ el: container })
    return studio
  } catch (error) {
    studio.dispose()
    throw error
  }
}

const container = document.getElementById('print-designer')
if (container instanceof HTMLElement) {
  const studio = await initDesigner(container)
  // 页面卸载或不再需要实例时释放资源：
  window.addEventListener('beforeunload', () => studio.dispose(), {
    once: true,
  })
}
```

**预期结果**：容器内自动展示内置加载页，加载完成后出现完整设计器界面（含菜单栏、工具栏、画布与右侧属性检查器），默认打开内置欢迎模板；点击「保存」即可触发 `onSave` 回调。

## 方式二：Vue 3 组件集成

Vue 3 项目推荐使用 `@printstack/print-studio/vue` 提供的 `useDesigner()` 与 `<PrintDesigner>`，`useDesigner()` 会在当前组件作用域卸载时自动调用 `dispose()`。

```vue
<script setup lang="ts">
import { PrintDesigner, useDesigner } from '@printstack/print-studio/vue'

const studio = useDesigner({
  storage: false,
  onSave: async (document) => {
    localStorage.setItem('my-print-template', JSON.stringify(document))
  },
})

async function handlePreview(): Promise<void> {
  const handle = await studio.preview({
    customer: { name: '张女士' },
  })
  console.log('预览告警：', handle.warnings)
}
</script>

<template>
  <div style="display: flex; flex-direction: column; height: 80vh">
    <div style="padding: 8px">
      <button type="button" @click="handlePreview">预览打印效果</button>
    </div>
    <div style="flex: 1; min-height: 0">
      <PrintDesigner :studio="studio" />
    </div>
  </div>
</template>
```

**预期结果**：组件渲染出可视化设计器，点击上方按钮即可使用同一份 `studio` 实例打开带业务数据的预览视图。

## 方式三：已有模板的纯输出（无设计器 UI）

模板 JSON 已保存至业务系统、运行页只需预览、打印或导出 PDF 时，使用 `@printstack/print-studio/printer` 的 `createPrinter()`，不加载任何编辑界面代码。

```ts
import { deserializeDocument } from '@printstack/print-studio/core'
import { createPrinter } from '@printstack/print-studio/printer'

export async function printOrderFromJson(
  rawTemplateJson: string,
  orderInput: Record<string, unknown>,
): Promise<void> {
  const printer = createPrinter()

  try {
    const raw: unknown = JSON.parse(rawTemplateJson)
    const { document, skippedTypes } = deserializeDocument(
      raw,
      printer.elements,
    )
    if (skippedTypes.length > 0) {
      console.warn('存在未注册的元素类型：', skippedTypes)
    }

    const { warnings } = await printer.print(document, orderInput, {
      timeoutMs: 30000,
    })
    if (warnings.length > 0) {
      console.warn('打印渲染告警：', warnings)
    }
  } finally {
    printer.dispose()
  }
}
```

**预期结果**：模板经反序列化与默认值补全后直接注入 `orderInput` 渲染，并调起浏览器打印对话框；任务结束后在 `finally` 中安全释放运行时资源。

## 模板保存、加载与业务输出速查

在持有 `studio` 实例的业务页面中，常用操作如下：

```ts
import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })

try {
  // 1. 加载已有 JSON 模板
  const savedJson = localStorage.getItem('my-print-template')
  if (savedJson) {
    studio.document.loadJson(savedJson)
  }

  // 2. 导出当前模板 JSON 字符串供保存
  const currentJson = studio.export.json()
  console.log('模板长度：', currentJson.length)

  // 3. 注入业务数据执行预览、打印或导出
  const input = { orderNo: 'SO-2026-001', customer: '张女士' }
  const { html, warnings } = await studio.toHTML(input)
  const { blob } = await studio.toPDF(input)
  console.log('HTML 长度：', html.length, 'PDF 大小：', blob.size, warnings)
} finally {
  studio.dispose()
}
```

## 在线演示

以下 Demo 演示将设计器嵌入页面，并联动外部按钮完成模板保存、恢复与输出：

<CodeDemo id="workspace" title="嵌入设计器与保存恢复演示" :height="680" />

## 下一步

- 理解文档模型、坐标系与只读快照约定：[核心概念与架构](./concepts)
- 7 步纯代码走通建模板到导出全流程：[完整接入流程](./workflow)
- 深入模板设计与数据绑定：[模板与设计](/studio/)
