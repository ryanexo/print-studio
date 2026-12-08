# Print Studio

Print Studio 是一个开源的 Web 打印模板设计与输出工具。通过可视化设计器创建模板、绑定业务数据，即可预览、打印或导出 HTML 和 PDF，适用于商品标签、快递面单、订单和报表等场景。

[在线设计器](https://print-studio-docs.github.io/designer/index.html) · [在线 Playground](https://print-studio-docs.github.io/playground/index.html) · [快速开始](https://print-studio-docs.github.io/getting-started/quick-start) · [文档](https://print-studio-docs.github.io/) · [桌面客户端下载](https://github.com/ryanexo/print-studio/releases) · [QQ群 1128218276](https://qm.qq.com/q/NZeGxPpT6C)

> **从示例学起：[生产打印工作台](apps/example/README.md)**
>
> 通过 Vue 3 + Express 示例，学习如何把订单查询、报表、模板设计和打印串成完整业务流程。示例说明包含源码目录和本地启动步骤，支持浏览器打印和桌面客户端打印。

![Print Studio 可视化设计器](docs/public/images/designer-first-example.png)

## 特性

- **可视化设计**：多页面编辑、参考线、对齐吸附、撤销重做和模板库。
- **丰富的打印元素**：内置文本、形状、图片、条形码、二维码、表格和钢笔路径。
- **数据驱动**：通过数据绑定、循环区块和自动分页生成标签、单据与报表。
- **多种输出方式**：支持预览、浏览器打印及 HTML、PDF 导出；也可连接桌面客户端提交系统打印队列。
- **灵活集成与扩展**：设计器可嵌入不同前端框架，也可单独使用打印运行时；支持插件、自定义元素、解析器和资源包。
- **模板迁移**：支持将 hiprint 模板转换为 Print Studio 文档。

模板以 JSON 保存，业务系统在输出时提供数据。浏览器端设计和输出无需部署服务端。

## 快速开始

安装核心包：

```bash
pnpm add @printstack/print-studio
```

在页面中准备一个有明确高度的容器，然后挂载设计器：

```html
<div id="print-designer" style="height: 80vh"></div>
```

```js
import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner()
await studio.mount({ el: '#print-designer' })

// 不再使用时调用 studio.dispose()
```

设计器和模板渲染需要浏览器环境。可在[文档首页](https://print-studio-docs.github.io/#online-demo)直接体验设计器；完整的加载、保存、预览与打印示例见[快速开始](https://print-studio-docs.github.io/getting-started/quick-start)。

## 项目组成

| 项目 | 用途 |
| --- | --- |
| [Print Studio](packages/print-studio/README.md) | 可视化设计器、模板模型与打印输出 SDK |
| [桌面客户端](apps/desktop/README.md) | 本地模板设计、系统打印队列与网页配对接入 |
| [Bridge](packages/bridge/README.md) | 网页连接桌面客户端的 SDK 和设计器插件 |
| [Print Protocol](packages/protocol/README.md) | 连接、RPC 与传输协议 |
| [独立设计器](apps/designer-web/) | 基于 SDK 的 Web 设计器应用 |

## 本地开发

推荐使用 Node.js 24 和 `pnpm@12.6.0`。在仓库根目录执行：

```bash
pnpm install
pnpm dev
```

访问终端显示的地址即可使用独立设计器。开发服务使用 Print Studio 的构建产物；修改库源码后，运行 `pnpm print-studio:build` 更新产物。桌面客户端的启动方式见[客户端说明](apps/desktop/README.md)。

开发生产打印示例时，先运行 `pnpm example-server:dev`，待后端启动后在另一个终端运行 `pnpm example-web:dev`。详见[示例启动说明](apps/example/README.md#启动项目)。

排查独立设计器的 `ResizeObserver` 循环诊断时，在开发服务地址后加 `?debugResizeObserver=1`，然后在浏览器控制台查看 `[ResizeObserver trace]`，其中包含最近的尺寸通知、目标元素和观察器创建栈。

Print Studio 在构建产物或启动端到端测试服务器前检查测试文件的 TypeScript 类型。只检查测试类型可运行 `pnpm --filter @printstack/print-studio typecheck:tests`。

## 文档与资源

- [指南](https://print-studio-docs.github.io/getting-started/)：安装、业务系统接入、输出与扩展。
- [教程](https://print-studio-docs.github.io/designer-guide/)：在设计器中配置数据源、循环区块、跟随块与表格附页。
- [打印与输出](https://print-studio-docs.github.io/output/preview-and-print)：浏览器输出、PDF 导出与桌面桥接。
- [API 参考](https://print-studio-docs.github.io/api/)：设计器、打印器、元素、桥接和协议接口。
- [示例](https://print-studio-docs.github.io/examples/)：标签、面单、单据和报表示例。
- [模板格式与迁移](https://print-studio-docs.github.io/integration/hiprint-migration)：模板格式及 hiprint 转换。

## 许可证

[Apache License 2.0](LICENSE)
