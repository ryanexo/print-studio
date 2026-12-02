# 简介

Print Studio 用于制作可编辑的打印模板，注入业务数据后生成 HTML、PDF，或调用浏览器预览与打印。提供可视化设计器与纯代码 API 两条路径：既可以让用户在设计器里编辑模板，也可以完全通过代码创建模板并输出。

## 设计目标与核心价值

围绕「模板与数据分离」组织全部能力：模板 JSON 由设计器或代码维护，业务数据在打印时注入。

- **业务解耦**：格式调整只改模板，不改动业务代码；数据结构变化只影响绑定路径。
- **一套模型、多种输出**：设计器与输出共用同一份文档模型，预览、浏览器打印、HTML 与 PDF 走同一条渲染管线。
- **嵌入即用**：宿主页面零样式接入。

能力清单、典型场景与能力边界见 [核心能力与使用场景](./capabilities)。

## 环境与兼容性

- **运行环境**：现代浏览器（Chrome / Edge / Firefox / Safari）；不支持 Node SSR。
- **模块格式**：npm 入口提供 ESM 和 CommonJS；下载 npm 包后还可以使用 `dist/browser/` 中的浏览器 ESM 或 IIFE 产物。

不使用 npm 构建工具时，可下载并解压 `@printstack/print-studio`，直接部署 `dist/browser/` 目录。使用 `print-studio.es.js` 通过浏览器 ESM 接入，或使用 `print-studio.iife.js` 通过 `window.PrintStudio` 接入；设计器样式使用同目录下的 `print-studio.css`，渲染 Worker 位于 `assets/` 子目录。完整示例见[快速开始](./getting-started#直接使用浏览器产物)。

安装与兼容细节见[快速上手](./getting-started)。

## 与常见替代方案的差异

| 方案 | 典型限制 | Print Studio 的做法 |
| --- | --- | --- |
| 服务端渲染打印 | 依赖后端环境与部署链路，预览受制于接口往返 | 全流程在浏览器内完成，无服务端依赖，调整模板即时预览 |
| 手写 HTML / CSS 模板 | 无可视化设计器，坐标、分页与数据注入各自实现 | 统一 mm 坐标体系、文档展开与自动分页，模板与数据分离 |
| 自研打印组件 | 需自行维护渲染、分页、导出与扩展机制 | 输出管线、注册表扩展与插件系统开箱即用，模板 JSON 自主可控 |

Print Studio 不负责模板与业务数据的持久化：模板 JSON 存储由 `onSave` / `storage` 选项对接，打印数据由每次输出时的 `input` 传入。

## 三种使用形态

| 形态 | 入口 | 适用场景 |
| --- | --- | --- |
| 可视化编辑 | `useDesigner()` + `<PrintDesigner>` 或 `createDesigner()` + `studio.mount({ el })` | 让用户在设计器里编辑模板 |
| 代码编辑 + 输出 | `createDesigner()`（不挂载视图） | 业务代码创建 / 修改模板，直接输出 |
| 纯输出 | `createPrinter()` | 已有模板 JSON，只注入数据输出 |

形态之间只是「谁来创建模板、要不要视图」的差别。

## 创建方式

前两种形态都需要先创建 Designer 实例。按宿主环境选择创建方式：

| 创建方式 | 来源 | 适用场景 |
| --- | --- | --- |
| `createDesigner(options?)` | `@printstack/print-studio` | 纯代码创建实例，拥有全部编辑与输出能力；需要界面时再调用 `studio.mount({ el })` 挂载 |
| `attachDesigner(container, options?)` | `@printstack/print-studio` | 非 Vue 宿主一次性挂载设计器：同步返回 `{ ready, studio, unmount }` 句柄，`ready` resolve 即界面与插件就绪；未传 `studio` 时自建实例，`unmount()` 时一并销毁 |
| `useDesigner()` + `<PrintDesigner>` | `@printstack/print-studio/vue` | Vue 组件树集成：组合式函数创建实例并随 Vue 作用域销毁自动清理，组件负责渲染视图与生命周期 |

三种方式得到同一套实例 API，差异只在生命周期归属：`createDesigner()` 由持有方自行 `dispose()`；`attachDesigner()` 的生命周期跟随句柄；`useDesigner()` 跟随 Vue 作用域。详见 [Vue 集成](../reference/vue-designer)与 [createDesigner()](../reference/studio)。

## 按任务查找

| 任务 | 推荐入口 |
| --- | --- |
| 接入业务系统的全套流程 | [快速上手](./getting-started) |
| 从零系统学习库集成 | [循序渐进教程](../tutorial/) |
| 只用代码完成「建模板 → 打印 → 导出」全流程 | [完整接入流程](./workflow) |
| 将其他设计器的模板转换为本系统格式 | [模板格式与迁移](./template-format) |
| 查询实例的方法、参数和返回值 | [createDesigner() 参考](../reference/studio) |
| 查询元素的属性（文本 / 表格 / 条形码等） | [内置元素](../reference/element-text) |
| 注入业务数据、格式化、循环明细 | [数据绑定](../reference/data-binding) |
| 预览窗口、打印行为与导出选项 | [预览 / 打印 / 导出](../reference/output) |
| 已有模板 JSON 直接输出，不加载编辑界面 | [createPrinter](../reference/renderer) |
| 商品标签、快递面单等案例 | [业务案例](../examples/product-label) |
| 在线修改并运行示例代码 | [在线 Playground](../playground/index.html){target="_blank"} |
| 排查安装、空白页、保存与数据问题 | [常见问题](./troubleshooting) |

## 四个核心对象

| 对象 | 说明 | 常见操作 |
| --- | --- | --- |
| `studio` | Designer 实例的业务操作入口 | `studio.document.loadJson(json)` |
| 打印文档 `PrintDocument` | 可保存为 JSON 的模板模型，含页面、元素与绑定配置 | `studio.document.data` 读取快照 |
| 打印数据 `input` | 本次输出的客户、订单、明细等数据 | `studio.preview({ customer: { name: '张女士' } })` |
| `PrintDesigner` | 连接实例的 Vue 可视化设计器组件 | `<PrintDesigner :studio="studio" />` |

「打印模板」是整个可复用文档；「页面模板」是页面共用的页眉、页脚、背景（`studio.template` 管理）。打印数据不会写回模板；HTML / PDF 是输出结果，不能当作可编辑 JSON 加载。

## 基本约定

- 位置、尺寸、边距单位 **mm**；字号 **pt**；旋转**度**；页面左上角为坐标原点，y 向下。
- `data` 是快照：修改快照不会编辑文档，更新必须走句柄或集合方法。
- 查询缺失对象返回 `undefined`；句柄在对象删除后其 `data` 也可能为 `undefined`；加载另一份文档后重新查询句柄。
- 模板渲染依赖浏览器环境，不支持 Node.js 服务端渲染（SSR）。
