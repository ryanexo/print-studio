# Print Studio

Print Studio 是一个开源打印模板设计与输出库。通过可视化设计器创建模板、绑定业务数据，即可预览、打印或导出 HTML 和 PDF。它既可以作为独立应用使用，也可以嵌入业务系统，适用于标签、面单、订单和报表等场景。

[在线体验](https://print-studio-docs.github.io/playground/index.html) · [快速开始](https://print-studio-docs.github.io/guide/getting-started) · [完整文档](https://print-studio-docs.github.io/) · [官方QQ群1128218276](https://qm.qq.com/q/NZeGxPpT6C)

![Print Studio 可视化设计器](docs/public/images/designer-first-example.png)

## 功能

- **可视化设计**：支持多页面、参考线、对齐吸附、撤销重做及模板库。
- **打印元素**：内置文本、矩形、圆形、线条、图片、条形码、二维码、表格和钢笔路径。
- **数据驱动**：使用数据绑定和循环区块生成标签、单据及批量打印内容，支持自动分页。
- **预览与输出**：支持打印预览、浏览器打印以及 HTML、PDF 导出。
- **库优先**：核心文档模型、元素注册、HTML/PDF 解析器、预览与打印运行时均由发布库提供；Web 应用只是可选的设计器宿主。
- **灵活接入**：可嵌入设计器，也可使用纯输出运行时；通过插件、元素、解析器和共享资源包扩展。

模板以 JSON 文档保存，业务系统负责提供模板和打印数据。浏览器端设计和输出无需部署服务端。

## 快速开始

开发环境建议使用 Node.js 24（与 CI 一致）和 `pnpm@12.6.0`。

```bash
pnpm install
pnpm dev
```

启动后访问终端显示的地址，即可使用独立设计器。开发服务使用 Print Studio 的构建产物；修改该库源码后，运行 `pnpm print-studio:build` 更新产物。也可以直接打开[在线演练场](https://print-studio-docs.github.io/playground/index.html)体验。

完整业务接入示例见 [生产打印示例](apps/example/README.md)，包括订单、报表、模板设计以及网页和客户端打印。

桌面客户端支持本地设计、系统打印队列及网页配对接入；网页通过 `@printstack/bridge` 获取连接状态、配对和打印能力。启动、配对与限制见[桌面客户端 README](apps/desktop/README.md)，网页集成见[网页接入](apps/desktop/README.md#网页接入)。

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

### 不挂载设计器，直接输出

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

发布包的 `dist/es` 和 `dist/cjs` 分别提供 ESM 和 CommonJS，模板渲染依赖浏览器环境；服务端输出需要无头浏览器等宿主。更多安装与兼容性说明见 [packages/print-studio/README.md](packages/print-studio/README.md)。

从 hiprint 迁移已有模板时，可使用[模板转换器](https://print-studio-docs.github.io/guide/template-converter)或调用 `@printstack/print-studio` 的 `convertHiprintTemplate`。

## 命令

默认构建 desktop、docs、bridge、protocol、web 和 print-studio。工作区内部仍使用各包本地的 `dist/` 解析公开入口。

构建配置使用私有工作区包 `@printstack/vite-plugins`，各发布包将其声明为开发依赖。安装已发布的包时不需要该插件包；从源码构建时需要先安装整个工作区的开发依赖。

| 命令 | 说明 |
| --- | --- |
| `pnpm dev` | 启动独立设计器开发服务 |
| `pnpm desktop` / `pnpm desktop:dev` / `pnpm desktop:start` | 构建并启动桌面客户端，或启动已构建的客户端 |
| `pnpm docs:dev` / `pnpm docs:preview` | 构建发布库后启动文档站；或预览已构建文档 |
| `pnpm build` | 构建上述项目；产物输出到各自目录内 |
| `pnpm web:build` / `pnpm print-studio:build` | 单独构建独立设计器（`apps/designer-web/dist/`）或 Print Studio（`packages/print-studio/dist/`） |
| `pnpm desktop:build` / `pnpm desktop:dist` / `pnpm desktop:smoke` | 生成当前平台发行包（`apps/desktop/release/`）或执行冒烟检查 |
| `pnpm docs:build` | 构建文档站（`docs/dist/`） |
| `pnpm docs:playground` / `pnpm docs:designer` | 单独构建 `docs/dist/playground/` 或 `docs/dist/designer/` |
| `pnpm test` | 运行单元测试 |
| `pnpm --filter @printstack/vite-plugins test` | 运行 Vite 插件单元测试 |
| `pnpm e2e` | 在 `pnpm build` 后顺序运行各项目的 Playwright 测试 |
| `pnpm --filter @printstack/print-studio e2e` | 运行设计器 Playwright 测试，需先构建设计器 |
| `pnpm --filter @printstack/desktop e2e` | 运行桌面客户端 Playwright 测试，需先构建桌面应用 |
| `pnpm docs:test` | 运行文档站 e2e 测试 |
| `pnpm typecheck` | 检查项目、文档示例及测试脚本的类型 |
| `pnpm lint` | 执行 oxlint 与 ESLint |
| `pnpm format` / `pnpm format:check` | Prettier 格式化或检查 |
| `pnpm release:check` | 检查发布包测试、类型、构建及独立安装后的模块与样式 |
| `pnpm packages:verify` | 构建并验证三个包的 tarball（需要可访问依赖 registry） |
| `pnpm protocol:build` / `pnpm protocol:pack` | 构建 `@printstack/protocol` 至包内 `dist/`，或打包 `.tgz` 到包根目录 |
| `pnpm protocol:publish:dry-run` / `pnpm protocol:publish` | 预检或独立发布 `@printstack/protocol` |
| `pnpm bridge:pack` / `pnpm bridge:publish:dry-run` / `pnpm bridge:publish` | 在包根目录打包、预检或发布 `@printstack/bridge` |
| `pnpm print-studio:pack` / `pnpm print-studio:publish` / `pnpm print-studio:publish:dry-run` | 将 Print Studio 发行产物打包为包根目录下的 `.tgz`，或正式发布／预检 |

## 项目结构

| 路径                     | 说明                                           |
| ------------------------ | ---------------------------------------------- |
| `apps/designer-web/`     | 通过库公开入口部署独立设计器                   |
| `packages/protocol/`     | WebSocket 协议、连接和 RPC                     |
| `packages/bridge/`       | 网页打印 SDK、共享契约、宿主注册和 Studio 插件 |
| `apps/desktop/`          | 桌面设计、打印与本机网页接入                   |
| `packages/print-studio/` | SDK 源码、构建与 npm 发布说明                  |
| `packages/vite-plugins/` | 工作区共享的 Vite 插件和构建配置               |
| `docs/`                  | 文档站、Playground 和在线设计器                |
| `tests/`                 | 工作区单元测试及文档测试                       |

## 文档

- [循序渐进教程](https://print-studio-docs.github.io/tutorial/)：设计模板、绑定数据、预览和输出。
- [API 参考](https://print-studio-docs.github.io/reference/studio)：设计器、输出、元素及数据绑定。
- [插件与扩展](https://print-studio-docs.github.io/reference/plugins)：扩展元素、解析器、命令和面板。
- [打印桥接](https://print-studio-docs.github.io/reference/bridge)：网页打印 SDK 的安装、接入、参数与扩展。
- [打印协议](https://print-studio-docs.github.io/reference/protocol)：连接、RPC 与扩展契约。
- [业务案例](https://print-studio-docs.github.io/examples/product-label)：标签、面单、单据与批量导出示例。
