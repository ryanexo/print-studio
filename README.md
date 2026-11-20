# Print Studio

Print Studio 是一个 Web 打印模板设计与输出工具。通过可视化设计器创建模板、绑定业务数据，即可预览、打印或导出 HTML 和 PDF。它既可以作为独立应用使用，也可以嵌入业务系统，适用于标签、面单、订单和报表等场景。

[在线体验](https://print-studio-docs.github.io/playground/index.html) · [快速开始](https://print-studio-docs.github.io/guide/getting-started) · [完整文档](https://print-studio-docs.github.io/) · [官方QQ群1128218276](https://qm.qq.com/q/NZeGxPpT6C)

![Print Studio 可视化设计器](docs/lib/public/images/designer-first-example.png)

## 功能

- **可视化设计**：支持多页面、参考线、对齐吸附、撤销重做及模板库。
- **打印元素**：内置文本、矩形、圆形、线条、图片、条形码、二维码和表格。
- **数据驱动**：使用数据绑定和循环区块生成标签、单据及批量打印内容，支持自动分页。
- **预览与输出**：支持打印预览、浏览器打印以及 HTML、PDF 导出。
- **灵活接入**：可嵌入设计器，也可使用纯输出运行时；通过插件、元素和解析器注册机制扩展。

模板以 JSON 文档保存，业务系统负责提供模板和打印数据。浏览器端设计和输出无需部署服务端；仓库也包含用于模板管理和服务端输出的可选服务。

## 快速开始

需要 Node.js 22.12 或更高版本以及 pnpm。

```bash
pnpm install
pnpm dev
```

启动后访问终端显示的地址，即可使用独立设计器。也可以直接打开[在线演练场](https://print-studio-docs.github.io/playground/index.html)体验。

## 集成到业务系统

安装发布包：

```bash
pnpm add @printstack/print-studio
```

### 在应用中嵌入设计器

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

---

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

页面或组件卸载时调用 `printer.dispose()`，不要在提交打印任务后立即销毁实例。保存、加载模板及打印数据的完整接入方式见[快速开始](https://print-studio-docs.github.io/guide/getting-started)和[纯输出运行时](https://print-studio-docs.github.io/reference/renderer)。

发布包采用 ESM，模板渲染依赖浏览器环境；服务端输出需要无头浏览器等宿主。更多安装与兼容性说明见 [lib/README.md](lib/README.md)。

从 hiprint 迁移已有模板时，可使用[模板转换器](https://print-studio-docs.github.io/guide/template-converter)或调用 `@printstack/print-studio/hiprint` 的 `convertHiprintTemplate`。

## 开发

| 命令 | 说明 |
| --- | --- |
| `pnpm dev` | 启动独立设计器开发服务 |
| `pnpm build` | 类型检查并构建 Web、库、服务端渲染和文档站 |
| `pnpm build:web` / `pnpm build:lib` | 分别构建 Web 应用或发布库 |
| `pnpm typecheck` | 执行类型检查 |
| `pnpm test` | 运行单元测试 |
| `pnpm lint` | 执行 ESLint |
| `pnpm docs:dev` / `pnpm docs:build` | 启动或构建文档站 |

提交前必须通过 `pnpm build`。开发约束和扩展方式见 [AGENTS.md](AGENTS.md)。

### 前后端业务示例

仓库提供了一个可直接演示的生产报工后台示例，位于 [`example/`](example/)。它通过 Express API 维护订单、模板和模板组件，前端提供模板设计、保存、订单筛选、多选打印、分页预览和浏览器打印完整链路。

```bash
pnpm example:dev
```

启动后访问 `http://127.0.0.1:5189/example/`。详细 API 和演示步骤见 [`example/README.md`](example/README.md)。

## 项目结构

| 路径            | 说明                                         |
| --------------- | -------------------------------------------- |
| `src/`          | 核心模型、设计器、元素、解析器、运行时和插件 |
| `server/`       | 可选服务端及渲染入口                         |
| `build/`        | 构建插件与库发布清单生成                     |
| `lib/README.md` | npm 发布包使用说明                           |
| `docs/lib/`     | 文档站源码                                   |
| `tests/`        | 端到端、服务端及文档测试                     |

## 文档

- [循序渐进教程](https://print-studio-docs.github.io/tutorial/)：设计模板、绑定数据、预览和输出。
- [API 参考](https://print-studio-docs.github.io/reference/studio)：设计器、输出、元素及数据绑定。
- [插件与扩展](https://print-studio-docs.github.io/reference/plugins)：扩展元素、解析器、命令和面板。
- [业务案例](https://print-studio-docs.github.io/examples/product-label)：标签、面单、单据与批量导出示例。
