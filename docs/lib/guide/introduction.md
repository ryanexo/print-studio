# 介绍

Print Studio 用于制作可编辑的打印模板，再注入业务数据生成 HTML、PDF，或调用浏览器预览和打印。你可以通过 Vue 设计器编辑，也可以完全通过代码创建页面和元素。

本指南假设你了解 JavaScript / TypeScript；组件接入需要 Vue 3 的组件与组合式 API 基础，其他浏览器宿主可使用命令式挂载。环境要求、安装方式与包入口见[接入总览](./integration)。

## 先选择你要完成的任务

| 你的任务 | 推荐入口 | 下一步 |
| --- | --- | --- |
| 在 Vue 页面中放一个设计器，页面关闭时释放工作区 | `usePrintStudio()` + `PrintDesigner` | [快速上手](./getting-started) |
| 在非 Vue 代码中挂载设计器并自行控制生命周期 | `createPrintStudio()` + `studio.mount({ el })` | [挂载设计器](./integration-mount) |
| 业务服务持有工作区、跨组件或路由保留编辑状态 | `createPrintStudio()`，按需传给 `PrintDesigner` | [createPrintStudio()](./create-print-studio) |
| 用代码创建或修改打印模板，不挂设计器 | `createPrintStudio()` | [文档操作](./document) |
| 已有模板，只需注入数据输出 | `createPrintRenderer()` | [纯输出渲染](./renderer) |
| 想先看看效果再动手 | 在线 Playground | [示例练习](./playground) |

## createPrintStudio 和 usePrintStudio 的区别

两者都返回 `DesignStudio`，具有相同的 `document/page/history/export/preview/print` 等业务 API。区别在于**工作区从哪里来，以及由谁释放**。

| 比较项 | `createPrintStudio(options)` | `usePrintStudio(options)` |
| --- | --- | --- |
| 导入 | `print-studio` | `print-studio/vue` |
| 定位 | 创建独立编辑工作区的工厂 | 获取工作区的 Vue 组合式函数 |
| 上下文选择 | 每次新建独立运行时 | 显式 `context` → 祖先注入 → 新建运行时 |
| 多次调用 | 不同工作区 | 复用相同上下文时共享文档，否则分别新建 |
| 自动释放 | 无；在 `setup` 中调用也需手动安排 | 当前 Vue 作用域销毁时释放本次 facade |
| 释放运行时 | `dispose()` 一并释放所创建的运行时 | 仅在本次调用创建运行时时一并释放 |
| 初始化选项 | 用于创建工作区 | 仅新建运行时时应用；复用时只应用 `defaultElementType` |

因此两者都有保留价值。普通 Vue 页面从 `usePrintStudio()` 开始；工作区需要由业务模块控制存活时间时使用 `createPrintStudio()`。它们不是两套文档编辑 API。

::: tip 父页面和兄弟组件不会自动共享父组件中调用 `usePrintStudio()` 后，应将返回值显式传给 `<PrintDesigner :studio="studio" />`。Vue 注入只能从祖先流向后代；父页面不能获取子设计器的注入。`usePrintStudio()` 本身也不会提供上下文给兄弟组件。:::

各自完整说明：[createPrintStudio](./create-print-studio)、[usePrintStudio](./use-print-studio)。

## 理解四个对象

| 对象 | 含义 | 常见操作 |
| --- | --- | --- |
| `studio` | 一个编辑工作区的业务操作入口（facade） | `studio.document.loadJson(json)` |
| 打印文档 `PrintDocument` | 可保存为 JSON 的模板模型，含页面、元素和绑定等配置 | `studio.document.data` 读取快照 |
| 打印数据 `input` | 本次输出的客户、订单、明细等数据 | `studio.preview({ customer: { name: '张女士' } })` |
| `PrintDesigner` | 连接工作区的 Vue 可视化界面 | `<PrintDesigner :studio="studio" />` |

「打印模板」是整个可复用文档；「页面模板」是页面共用的页眉、页脚、背景等，使用 `studio.template` 管理。打印数据不会写回原始模板。HTML / PDF 是输出结果，不能当作可编辑 JSON 加载。模型结构见[文档模型类型](./types)。

## 约定

- 位置、尺寸和边距使用 mm，字体大小使用 pt，旋转使用度；页面左上角为坐标原点。
- `data` 是快照，修改快照不会编辑文档，应使用句柄或集合方法提交修改。
- 查询缺失对象返回 `undefined`；持有的句柄在删除后，其 `data` 也可能为 `undefined`；加载另一份文档后重新查询句柄。

## 接入路线

按接入顺序阅读：[接入总览](./integration) → [初始化工作区](./integration-studio) → [挂载设计器](./integration-mount) → [预览与打印](./integration-print) → [导出文件](./integration-export)。深入的编辑能力从[文档操作](./document)与[页面与元素](./design-api)继续；遇到具体问题可查[常见问题](./troubleshooting)。
