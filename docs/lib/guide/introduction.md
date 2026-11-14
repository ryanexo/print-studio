# 简介

Print Studio 用于制作可编辑的打印模板，注入业务数据后生成 HTML、PDF，或调用浏览器预览与打印。支持挂载可视化设计器编辑模板，也支持完全通过代码创建模板并输出，不依赖设计器界面。

组件接入基于 Vue 3，其他浏览器环境通过命令式 API 挂载。

## 三种使用形态

| 形态 | 入口 | 适用场景 |
| --- | --- | --- |
| 可视化编辑 | `usePrintStudio()` + `<PrintDesigner>` 或 `createPrintStudio()` + `studio.mount({ el })` | 让用户在设计器里编辑模板 |
| 代码编辑 + 输出 | `createPrintStudio()`（不挂载视图） | 业务代码创建 / 修改模板，直接输出 |
| 纯输出 | `createPrintRenderer()` | 已有模板 JSON，只注入数据输出 |

三种形态共用同一条渲染管线；形态之间只是「谁来创建模板、要不要视图」的差别。

## 按任务选择入口

| 任务 | 推荐入口 | 下一步 |
| --- | --- | --- |
| 从零系统学习 | 循序渐进教程 | [教程总览](../tutorial/) |
| 一条主线完成建模板 → 打印 → 导出 | 完整工作流 | [工作流教程](../workflow/) |
| 在 Vue 页面中嵌入设计器 | `usePrintStudio()` + `<PrintDesigner>` | [快速开始](./getting-started) |
| 非 Vue 宿主挂载设计器 | `createPrintStudio()` + `studio.mount({ el })` | [createPrintStudio()](../reference/studio) |
| 用代码创建或修改模板，不挂设计器 | `createPrintStudio()` | [元素操作 API](../reference/element) |
| 已有模板，仅需注入数据输出 | `createPrintRenderer()` | [createPrintRenderer()](../reference/renderer) |
| 查询方法 / 参数 / 类型 | API 参考 | [API 总览](../reference/studio) |
| 在线查看运行效果 | 在线 Playground | [打开编辑器](../playground/index.html?mode=editor) |

## 四个核心对象

| 对象 | 说明 | 常见操作 |
| --- | --- | --- |
| `studio` | 编辑工作区的业务操作入口（facade） | `studio.document.loadJson(json)` |
| 打印文档 `PrintDocument` | 可保存为 JSON 的模板模型，含页面、元素与绑定配置 | `studio.document.data` 读取快照 |
| 打印数据 `input` | 本次输出的客户、订单、明细等数据 | `studio.preview({ customer: { name: '张女士' } })` |
| `PrintDesigner` | 连接工作区的 Vue 可视化界面 | `<PrintDesigner :studio="studio" />` |

「打印模板」是整个可复用文档；「页面模板」是页面共用的页眉、页脚、背景（`studio.template` 管理）。打印数据不会写回模板；HTML / PDF 是输出结果，不能当作可编辑 JSON 加载。

## 基本约定

- 位置、尺寸、边距单位 **mm**；字号 **pt**；旋转**度**；页面左上角为坐标原点，y 向下。
- `data` 是快照：修改快照不会编辑文档，更新必须走句柄或集合方法。
- 查询缺失对象返回 `undefined`；句柄在对象删除后其 `data` 也可能为 `undefined`；加载另一份文档后重新查询句柄。
- 模板渲染依赖浏览器环境，不支持 Node.js 服务端渲染（SSR）。
